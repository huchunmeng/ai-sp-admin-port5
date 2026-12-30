// 部署后冒烟测试：用真实浏览器打开五端，收集控制台错误 / 失败请求，并各截一张图
// 用法：node deploy/smoke-test.mjs [baseUrl] [输出目录]

import { chromium } from 'playwright'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')

const BASE = (process.argv[2] || process.env.BASE_URL || 'http://localhost:8080').replace(/\/$/, '')
const OUT = process.argv[3] || path.join(ROOT, 'deploy', 'screenshots')
fs.mkdirSync(OUT, { recursive: true })

const TARGETS = [
  { name: 'admin', label: '管理端', mobile: false },
  { name: 'training', label: '训练端', mobile: false },
  { name: 'exam', label: '考试端', mobile: false },
  { name: 'app-training', label: '手机训练端', mobile: true },
  { name: 'ops', label: '运营平台', mobile: false },
]

const IGNORE = [
  /favicon/i,
  /ERR_ABORTED/,
  /net::ERR_CONNECTION_RESET/,
  /Download the Vue Devtools/i,
]

const candidateChannels = ['msedge', 'chrome']
let browser
for (const channel of candidateChannels) {
  try {
    browser = await chromium.launch({ channel })
    break
  } catch { /* 换下一个渠道 */ }
}
if (!browser) browser = await chromium.launch()

let failed = 0
for (const t of TARGETS) {
  const context = await browser.newContext(t.mobile
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
    : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
  const page = await context.newPage()
  const errors = []
  page.on('console', m => { if (m.type() === 'error') errors.push(`[console] ${m.text()}`) })
  page.on('pageerror', e => errors.push(`[pageerror] ${e.message}`))
  page.on('response', r => {
    if (r.status() >= 400 && !IGNORE.some(re => re.test(r.url()))) errors.push(`[http ${r.status()}] ${r.url()}`)
  })
  page.on('requestfailed', r => {
    const msg = `[request] ${r.url()} ${r.failure()?.errorText || ''}`
    if (!IGNORE.some(re => re.test(msg))) errors.push(msg)
  })

  const url = `${BASE}/${t.name}/`
  let status = '-'
  try {
    let resp
    try {
      resp = await page.goto(url, { waitUntil: 'networkidle', timeout: 45000 })
    } catch {
      // 公网隧道下 networkidle 可能一直不收敛（长连接/慢资源），退化到 load
      resp = await page.goto(url, { waitUntil: 'load', timeout: 45000 })
    }
    status = resp ? resp.status() : '-'
    await page.waitForTimeout(2500)
  } catch (e) {
    errors.push(`[goto] ${e.message}`)
  }

  const shot = path.join(OUT, `${t.name}.png`)
  await page.screenshot({ path: shot, fullPage: false }).catch(() => {})
  const title = await page.title().catch(() => '')
  const textLen = (await page.evaluate(() => document.body.innerText.length).catch(() => 0))

  const ok = errors.length === 0 && textLen > 50
  if (!ok) failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${t.label.padEnd(6)} ${url}  http=${status}  title="${title}"  文本=${textLen}字符  截图=${path.relative(ROOT, shot)}`)
  for (const e of errors.slice(0, 8)) console.log(`      ${e}`)
  await context.close()
}

await browser.close()
console.log(failed === 0 ? '\n全部通过' : `\n有 ${failed} 个端存在问题`)
process.exit(failed === 0 ? 0 : 1)

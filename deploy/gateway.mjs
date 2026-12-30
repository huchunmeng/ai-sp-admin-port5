// 统一入口网关 —— 把五端 SPA + 生产 API 收敛到同一个源（一个域名）
// 用途：公网演示 / 单域名部署时使用；各端 dist 仍按 base '/' 构建，无需改动构建配置。
//
//   /            入口页（五端导航）
//   /admin/      管理端      → apps/admin/dist
//   /training/   训练端      → apps/training/dist
//   /exam/       考试端      → apps/exam/dist
//   /app-training/ 手机训练端 → apps/app-training/dist
//   /ops/        运营平台    → apps/ops/dist
//   /assets /fontawesome /config  → 各端 dist 中的哈希资源（按 app 顺序回退）
//   /api /data /images /videos    → 反代到 prod-server(3200)
//
// 启动：node deploy/gateway.mjs   （PORT 默认 8080，API_PORT 默认 3200）

import express from 'express'
import { createServer } from 'http'
import http from 'http'
import net from 'net'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')

const PORT = parseInt(process.env.PORT, 10) || 8080
const API_PORT = parseInt(process.env.API_PORT, 10) || 3200
const SP_PORT = parseInt(process.env.SP_PORT, 10) || 5100
const EXAM_PORT = parseInt(process.env.EXAM_PORT, 10) || 5110

const APPS = [
  { key: 'admin', prefix: '/admin', label: '管理端', desc: '病例库 / 考站配置 / 评分表 / AI 生成' },
  { key: 'training', prefix: '/training', label: '训练端', desc: '学生端病历问诊训练 · SP 对话' },
  { key: 'exam', prefix: '/exam', label: '考试端', desc: '考站终端 / 评分 / 成绩分析' },
  { key: 'app-training', prefix: '/app-training', label: '手机训练端', desc: '移动端训练界面' },
  { key: 'ops', prefix: '/ops', label: '运营平台', desc: '机构 / 内容运营' },
].map(a => ({ ...a, dist: path.join(ROOT, 'deploy', 'dist', a.key) }))

const app = express()
app.disable('x-powered-by')

// ── 五端静态资源 ──
for (const spa of APPS) {
  app.use(spa.prefix, express.static(spa.dist, { index: ['index.html'], maxAge: '1h' }))
  // hash 路由，任何未命中的子路径都回落到入口 HTML
  app.get([spa.prefix, `${spa.prefix}/*`], (req, res, next) => {
    res.sendFile(path.join(spa.dist, 'index.html'), err => err && next())
  })
}

// ── 各端共享的根级资源（哈希文件名唯一，按顺序回退）──
const PROXY_PREFIXES = ['/api', '/data', '/images', '/videos']
for (const dir of ['assets', 'fontawesome', 'config']) {
  app.use(`/${dir}`, (req, res, next) => {
    let i = 0
    const tryNext = () => {
      if (i >= APPS.length) return next()
      const spa = APPS[i++]
      express.static(path.join(spa.dist, dir), { maxAge: '1h' })(req, res, tryNext)
    }
    tryNext()
  })
}

// ── 其它根级文件（logo、字体等），同样按端顺序回退 ──
app.use((req, res, next) => {
  if (req.path === '/') return next()
  if (PROXY_PREFIXES.some(p => req.path === p || req.path.startsWith(p + '/'))) return next()
  let i = 0
  const tryNext = () => {
    if (i >= APPS.length) return next()
    const spa = APPS[i++]
    express.static(spa.dist, { maxAge: '1h' })(req, res, tryNext)
  }
  tryNext()
})

// ── API / 数据文件反代 ──
// 与各端 vite dev 的 proxy 配置保持一致：
//   /api/sp /api/score-sheet /api/training /api/training-records → sp-api(5100)
//   /api/exam                                                  → exam-api(5110)
//   其余 /api 与 /data /images /videos                          → prod-server(3200)
// （prod-server 自带的 /api/sp 代理会丢掉前缀，故 /api/sp 在此直连 sp-api）
const ROUTE_TABLE = [
  { port: SP_PORT, prefixes: ['/api/sp', '/api/score-sheet', '/api/training', '/api/training-records'] },
  { port: EXAM_PORT, prefixes: ['/api/exam'] },
]
function targetPortOf(urlPath) {
  for (const rule of ROUTE_TABLE) {
    for (const p of rule.prefixes) {
      if (urlPath === p || urlPath.startsWith(p + '/') || urlPath.startsWith(p + '?')) return rule.port
    }
  }
  return API_PORT
}
const apiTargetPort = targetPortOf
app.use((req, res, next) => {
  if (!PROXY_PREFIXES.some(p => req.path === p || req.path.startsWith(p + '/'))) return next()
  const port = apiTargetPort(req.path)
  const proxyReq = http.request({
    host: '127.0.0.1',
    port,
    method: req.method,
    path: req.originalUrl,
    headers: { ...req.headers, host: `localhost:${port}` },
  }, proxyRes => {
    res.writeHead(proxyRes.statusCode || 502, proxyRes.headers)
    proxyRes.pipe(res)
  })
  proxyReq.on('error', err => {
    if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ ok: false, error: 'API upstream unavailable', detail: err.code || err.message }))
  })
  req.pipe(proxyReq)
})

// ── 入口页 ──
app.get('/', (_req, res) => {
  const cards = APPS.map(a => `
    <a class="card" href="${a.prefix}/">
      <span class="name">${a.label}</span>
      <span class="path">${a.prefix}/</span>
      <span class="desc">${a.desc}</span>
    </a>`).join('')
  res.type('html').send(`<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>AI-SP 标准化病人平台 · 在线演示</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;
       font-family:-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;
       background:radial-gradient(1200px 600px at 50% -10%,#123a5e 0%,#08131f 55%,#050b12 100%);color:#e8f1f8;padding:48px 24px}
  h1{font-size:26px;font-weight:600;margin:0 0 8px;letter-spacing:.5px}
  .sub{color:#8fa8bd;font-size:13px;margin-bottom:36px}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px;width:min(1080px,100%)}
  .card{display:flex;flex-direction:column;gap:6px;padding:20px;border-radius:14px;text-decoration:none;color:inherit;
        background:rgba(255,255,255,.05);border:1px solid rgba(120,180,235,.18);transition:.18s}
  .card:hover{background:rgba(90,170,255,.12);border-color:rgba(120,180,235,.45);transform:translateY(-2px)}
  .name{font-size:17px;font-weight:600;color:#dceeff}
  .path{font-size:12px;color:#5fb2ff;font-family:ui-monospace,Consolas,monospace}
  .desc{font-size:12.5px;color:#93a9bd;line-height:1.5}
  .foot{margin-top:32px;font-size:12px;color:#5f7688}
</style></head>
<body>
  <h1>AI-SP 标准化病人平台</h1>
  <div class="sub">在线演示环境 · 五端统一入口</div>
  <div class="grid">${cards}</div>
  <div class="foot">AI 对话为真实模型调用，用于演示；请勿录入真实患者隐私信息。</div>
</body></html>`)
})

app.get('/healthz', (_req, res) => res.json({ ok: true, apps: APPS.map(a => a.prefix) }))

// ── 启动（含 WebSocket 透传 /api）──
const server = createServer(app)
server.on('upgrade', (req, socket, head) => {
  if (!req.url.startsWith('/api')) return socket.destroy()
  const port = apiTargetPort(req.url.split('?')[0])
  const upstream = net.connect(port, '127.0.0.1', () => {
    const headers = Object.entries(req.headers)
      .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join('\r\n')
    upstream.write(`GET ${req.url} HTTP/1.1\r\n${headers}\r\n\r\n`)
    if (head && head.length) upstream.write(head)
    socket.pipe(upstream)
    upstream.pipe(socket)
  })
  upstream.on('error', () => socket.destroy())
  socket.on('error', () => upstream.destroy())
})

server.listen(PORT, () => {
  console.log(`[gateway] http://localhost:${PORT}`)
  for (const spa of APPS) console.log(`  ${spa.prefix}/ → ${path.relative(ROOT, spa.dist)}`)
  console.log(`  /api /data /images /videos → localhost:${API_PORT}`)
})

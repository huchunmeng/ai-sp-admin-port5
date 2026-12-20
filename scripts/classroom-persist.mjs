// Vite 插件：课堂教学（随堂测评）共享数据读写
// 管理端（5002）创建/控制课堂，训练端（5001）读取任务并提交作答。
// 两个 origin 的 localStorage 不互通，本地演示用同一个 JSON 文件做数据桥。

import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { createClassroomSeed } from '../packages/shared/data/classroom.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const DATA_FILE = resolve(__dirname, '../packages/shared/data/classroom.json')

let memoryState = null

async function readState() {
  try {
    const raw = await readFile(DATA_FILE, 'utf-8')
    const data = JSON.parse(raw)
    if (data && Array.isArray(data.activities)) {
      memoryState = data
      return memoryState
    }
  } catch { /* file missing or malformed：重建演示数据 */ }
  // 读取以文件为准（管理端 / 训练端是两个进程，不能各自缓存内存态）。
  if (memoryState) return memoryState
  memoryState = createClassroomSeed()
  await writeState(memoryState)
  return memoryState
}

async function writeState(data) {
  const state = data && typeof data === 'object' ? data : { version: 2, activities: [] }
  memoryState = state
  try {
    await writeFile(DATA_FILE, JSON.stringify(state, null, 2), 'utf-8')
  } catch (e) {
    // 某些受限环境目录不可写：开发服务运行期间仍可在内存中保持当前演示进度
    console.warn('[classroom-persist] 写入 classroom.json 失败，使用内存态：', e.code || e.message)
  }
}

export default function classroomPersist() {
  return {
    name: 'classroom-persist',
    configureServer(server) {
      server.middlewares.use('/api/classroom', async (req, res, next) => {
        if (req.method === 'GET') {
          try {
            const data = await readState()
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
            res.end(JSON.stringify(data))
          } catch (e) {
            res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' })
            res.end(JSON.stringify({ ok: false, error: e.message }))
          }
          return
        }
        if (req.method === 'POST') {
          const chunks = []
          req.on('data', c => chunks.push(c))
          req.on('end', async () => {
            try {
              const body = JSON.parse(Buffer.concat(chunks).toString('utf-8'))
              if (!body || !Array.isArray(body.activities)) {
                throw new Error('课堂数据格式不正确（需要 activities 数组）')
              }
              await writeState(body)
              res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
              res.end(JSON.stringify({ ok: true }))
            } catch (e) {
              res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' })
              res.end(JSON.stringify({ ok: false, error: e.message }))
            }
          })
          return
        }
        next()
      })
    }
  }
}

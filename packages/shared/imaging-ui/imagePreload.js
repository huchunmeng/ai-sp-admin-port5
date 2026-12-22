// 影像阅片器全局图片预加载 + 持久缓存
// ------------------------------------------------------------
// 目的：
//   · 进入托管站（无需进入训练 / 投屏教学页面）就开始按顺序预加载 CCTA 影像
//   · 图片缓存到 IndexedDB，刷新页面后从本机恢复，不再全部重新下载
//   · ImageViewer 翻帧时若已有 blob: 缓存直接使用，主窗口切换接近即时
//
// 内存里只保存压缩后的 Blob objectURL（CCTA-002 约43MB），不 new Image 解码全部帧。
import { reactive } from 'vue'
import { getImagingSample } from '../data/imaging/index.js'

// 2026-12-22 CCTA-002 更换为 20260614000366_NoName_v3 素材后，旧缓存里的
// straight-*/vr-* 同名 URL 字节已经变化，必须升版本，避免继续显示旧病例影像。
const DB_NAME = 'ai-sp-imaging-cache-v2'
const STORE_NAME = 'frames'
const IMAGE_RE = /\.(jpe?g|png|webp|bin\.gz)(?:\?.*)?$/i
/** 给 Vue computed 用：版本变化时触发重算 */
const version = reactive({ n: 0 })
const blobUrls = new Map()
const pending = new Map()

let dbPromise = null

function openDb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  if (!dbPromise) {
    dbPromise = new Promise(resolve => {
      try {
        const req = indexedDB.open(DB_NAME, 1)
        req.onupgradeneeded = () => {
          const db = req.result
          if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME)
        }
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => resolve(null)
      } catch { resolve(null) }
    })
  }
  return dbPromise
}

async function readBlob(url) {
  const db = await openDb()
  if (!db) return null
  return new Promise(resolve => {
    try {
      const req = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(url)
      req.onsuccess = () => resolve(req.result instanceof Blob ? req.result : null)
      req.onerror = () => resolve(null)
    } catch { resolve(null) }
  })
}

async function writeBlob(url, blob) {
  const db = await openDb()
  if (!db) return
  await new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).put(blob, url)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
      tx.onabort = () => resolve()
    } catch { resolve() }
  })
}

/** 同步读取已缓存图片的 blob: URL；未缓存返回空串。依赖 version.n 触发 Vue 更新。 */
export function cachedImageUrlOf(url) {
  if (!url) return ''
  // 读取一下 count 以建立响应式依赖，blobUrls 到新 blob 时会触发 version.n 变化。
  void version.n
  void blobUrls.size
  return blobUrls.get(url) || ''
}

/**
 * 确保某一张图片已进入本机缓存。优先 IndexedDB，其次网络 fetch，再写入 IndexedDB。
 * 同一 URL 只会有一次在途请求（ImageViewer 的相邻帧预取与全局顺序预加载共用）。
 */
export function preloadFrameUrl(url) {
  if (!url || !IMAGE_RE.test(url)) return Promise.resolve('')
  if (blobUrls.has(url)) return Promise.resolve(blobUrls.get(url))
  if (pending.has(url)) return pending.get(url)

  const task = (async () => {
    let blob = null
    try { blob = await readBlob(url) } catch { /* indexedDB 不可用 */ }
    if (!blob) {
      try {
        const resp = await fetch(url, { cache: 'force-cache', priority: 'low' })
        if (!resp.ok) return ''
        blob = await resp.blob()
        await writeBlob(url, blob)
      } catch { return '' }
    }
    if (blobUrls.has(url)) return blobUrls.get(url)
    const objectUrl = URL.createObjectURL(blob)
    blobUrls.set(url, objectUrl)
    version.n++
    return objectUrl
  })()

  pending.set(url, task)
  task.then(
    () => { if (pending.get(url) === task) pending.delete(url) },
    () => { if (pending.get(url) === task) pending.delete(url) }
  )
  return task
}

/** 按样本声明的顺序（序列1第1→N帧，再序列2…）预加载该病例全部图片。 */
export async function warmImagingSample(sample) {
  if (!sample || !Array.isArray(sample.series)) return
  const urls = []
  for (const series of sample.series) {
    urls.push(...seriesFrameUrls(series))
  }
  for (const url of [...new Set(urls)]) await preloadFrameUrl(url)
}

/** 该序列真正的阅片资源：16-bit 原始像素（.bin.gz）优先，否则用 JPEG 快览。 */
export function seriesFrameUrls(series) {
  if (series && series.raw && series.raw.pattern && series.frames) {
    return Array.from({ length: series.frames }, (_, i) => series.raw.pattern.replace('%03d', String(i + 1).padStart(3, '0')))
  }
  return Array.isArray(series && series.images) ? series.images : []
}

/**
 * 站点入口自动预热：CCTA-002（当前课堂主病例）优先，再预热同批 001/003。
 * 不阻塞界面；全部走本机 IndexedDB 缓存命中后不会重复下载。
 */
export function warmHostedCctaImages() {
  const ids = ['CCTA-002', 'CCTA-001', 'CCTA-003']
  return (async () => {
    for (const id of ids) {
      const sample = getImagingSample(id)
      if (sample) await warmImagingSample(sample)
    }
  })()
}

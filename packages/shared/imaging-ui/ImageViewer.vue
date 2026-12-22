<template>
  <div class="rwb-pacs">
    <!-- ══ 工具条：按真实阅片工具的结构组织（序列 / 窗宽窗位 / 翻层 / 布局 / 测量）══ -->
    <div class="rwb-tool">
      <div class="rwb-tool-group">
        <button class="rwb-tool-btn" :class="{ active: windowing }" :disabled="!canWindow"
                :title="canWindow ? '开启后按住左键拖动调窗；任意模式下也可直接右键拖动。水平=窗宽，垂直=窗位' : windowUnavailableTitle"
                @click="toggleWindowing"><i class="fa-solid fa-sliders"></i> 窗宽窗位</button>
        <button v-for="w in windowPresets" :key="w.WW + '-' + w.WL" class="rwb-tool-btn"
                :class="{ active: isActiveWindow(w) }" :disabled="!canWindow"
                :title="canWindow ? `W ${w.WW} · L ${w.WL}` : windowUnavailableTitle"
                @click="applyWindow(w)">{{ w.name }}</button>
      </div>
      <div class="rwb-tool-sep"></div>
      <div class="rwb-tool-group">
        <span class="rwb-tool-label">层面</span>
        <button class="rwb-tool-btn" :disabled="!frameCount" @click="step(activeIndex, -9999)" title="首帧">
          <i class="fa-solid fa-backward-fast"></i>
        </button>
        <button class="rwb-tool-btn" :disabled="!frameCount" @click="step(activeIndex, -1)" title="上一张">
          <i class="fa-solid fa-chevron-left"></i>
        </button>
        <button class="rwb-tool-btn" :disabled="!frameCount" @click="step(activeIndex, 1)" title="下一张">
          <i class="fa-solid fa-chevron-right"></i>
        </button>
        <button class="rwb-tool-btn" :disabled="!frameCount" @click="step(activeIndex, 9999)" title="末帧">
          <i class="fa-solid fa-forward-fast"></i>
        </button>
      </div>
      <div class="rwb-tool-sep"></div>
      <div class="rwb-tool-group">
        <button class="rwb-tool-btn" :class="{ active: measuring }" :disabled="!canMeasure"
                :title="measureTitle"
                @click="toggleMeasure">
          <i class="fa-solid fa-ruler"></i> 测量
        </button>
        <button class="rwb-tool-btn" :class="{ active: zooming }" :disabled="!canZoom"
                :title="canZoom ? '开启后：滚轮缩放（以画面中心为锚点）、按住拖动平移' : '本序列暂无可缩放的影像'"
                @click="toggleZoom">
          <i class="fa-solid fa-magnifying-glass-plus"></i> 缩放
        </button>
        <button class="rwb-tool-btn" @click="resetView" title="回到首帧并恢复默认窗">
          <i class="fa-solid fa-rotate-left"></i> 复位
        </button>
      </div>
      <span class="rwb-tool-hint">右键拖动调窗宽窗位 · 滚轮 / ↑↓ 翻层面</span>
    </div>

    <div class="rwb-body">
      <!-- ══ 左：序列栏 ══ -->
      <aside class="rwb-rail">
        <div class="rwb-rail-head">序列 <span class="rwb-rail-n">{{ views.length }}</span></div>
        <button v-for="(v, vi) in views" :key="v.key" class="rwb-rail-item"
                :class="{ active: vi === activeIndex }" @click="selectView(vi)">
          <span class="rwb-rail-thumb">
            <img v-if="thumbOf(v)" :src="thumbOf(v)" alt="" loading="lazy" decoding="async" draggable="false">
            <i v-else class="fa-solid fa-image"></i>
          </span>
          <span class="rwb-rail-meta">
            <span class="rwb-rail-name">{{ v.name }}</span>
            <span class="rwb-rail-sub">{{ v.en || '' }} · {{ framesOf(v.key) }} 帧</span>
          </span>
        </button>
      </aside>

      <!-- ══ 右：影像区 ══ -->
      <div class="rwb-viewport">
        <div v-if="activeView" class="rwb-canvas" :class="{ 'is-zoom': zooming, 'is-measure': measuring, 'is-window': windowing || !!windowDrag }"
             tabindex="0" :title="canvasTitle"
             @wheel.prevent="onCanvasWheel($event)"
             @keydown.up.prevent="step(activeIndex, -1)"
             @keydown.down.prevent="step(activeIndex, 1)"
             @mousedown="onCanvasDown"
             @mousemove="onCanvasMove"
             @mouseup="onCanvasUp"
             @mouseleave="onCanvasUp"
             @contextmenu.prevent
             @click="onCanvasClick(activeIndex, $event)">
          <!-- 缩放/平移只作用在这一层；四角信息与工具栏不跟着缩 -->
          <div v-if="hasRaw || currentImage" class="rwb-stage" :style="{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }">
            <!-- 真实 DICOM 序列：16-bit 原始像素，窗宽窗位在 canvas 里实时算 -->
            <canvas v-if="hasRaw" ref="canvasEl" class="rwb-pixel"
                    :width="rawMeta.width" :height="rawMeta.height"></canvas>
            <!-- JPEG 序列：没有像素间距也能量（按像素），所以这里拿自然尺寸做坐标换算。
                 ⚠️ 必须禁用原生拖拽：<img> 上按住拖动会触发浏览器的"拖图片"，
                 看着就像在平移影像，测量也因此起不来（canvas 无此问题） -->
            <img v-else ref="imgEl" class="rwb-pixel" :src="currentImage" :alt="activeView.name"
                 draggable="false" decoding="async" fetchpriority="high" @dragstart.prevent @load="onImgLoad">

            <!-- 测量标注：有 PixelSpacing 出毫米，没有则出像素；随影像一起缩放 -->
            <svg v-if="(hasRaw || currentImage) && measures.length" class="rwb-measure"
                 :viewBox="'0 0 ' + viewSize.width + ' ' + viewSize.height">
              <g v-for="(m, i) in measures" :key="i">
                <line :x1="m.x1" :y1="m.y1" :x2="m.x2" :y2="m.y2" />
                <text :x="(m.x1 + m.x2) / 2 + 8" :y="(m.y1 + m.y2) / 2 - 8">{{ m.len }} {{ m.unit }}</text>
              </g>
            </svg>
          </div>
          <template v-else>
            <div class="rwb-demo" :style="demoStyle(activeView.key, activeIndex)">
              <span class="rwb-demo-scan"></span>
              <span class="rwb-demo-mark"></span>
            </div>
          </template>

          <!-- O5 降级：不能解码 16-bit 时明确告知，而不是把压缩字节当像素画成噪点 -->
          <div v-if="rawUnsupported" class="rwb-rawfallback">
            <i class="fa-solid fa-triangle-exclamation"></i>
            <span>当前浏览器不支持 16 位影像解码，本序列仅可浏览；窗宽窗位与测量不可用</span>
          </div>

          <!-- 四角叠加：真实阅片的信息布局 -->
          <div class="rwb-ov rwb-ov-tl">
            <div class="rwb-ov-strong">{{ sample.deidentify && sample.deidentify.name || '—' }}</div>
            <div>{{ sexAge }}</div>
            <div>{{ (sample.deidentify && sample.deidentify.dept) || '' }}</div>
          </div>
          <div class="rwb-ov rwb-ov-tr">
            <div class="rwb-ov-strong">{{ sample.bodyPart || '' }} {{ sample.modality || '' }}</div>
            <div>{{ activeView.name }}</div>
            <div>{{ studentTitle }}</div>
          </div>
          <div class="rwb-ov rwb-ov-bl">
            <div>W: {{ currentWindow.WW }} L: {{ currentWindow.WL }}</div>
            <div>{{ activeView.en || '' }}</div>
          </div>
          <div class="rwb-ov rwb-ov-br">
            <div>层 {{ layerOf(activeIndex) }} / {{ frameCount }}</div>
            <div>缩放 {{ Math.round(zoom * 100) }}%</div>
          </div>
          <span v-if="!currentImage && !hasRaw" class="rwb-demo-tag">演示占位</span>
        </div>

        <!-- ══ 底部：层面滑动条 ══ -->
        <div class="rwb-slice">
          <span v-if="measures.length" class="rwb-mres">
            <i class="fa-solid fa-ruler"></i> <b>{{ measures[0].len }}</b> {{ measures[0].unit }}
            <button class="rwb-mres-x" title="清除测量" @click="measures = []">
              <i class="fa-solid fa-xmark"></i>
            </button>
          </span>
          <span v-else-if="measuring" class="rwb-mres-mute">按住拖动即可量长度</span>
          <span class="rwb-slice-no">{{ layerOf(activeIndex) }}</span>
          <input class="rwb-slice-range" type="range" min="1" :max="Math.max(1, frameCount)"
                 :value="layerOf(activeIndex)" :disabled="frameCount <= 1"
                 @input="jumpTo(activeIndex, $event.target.value)">
          <span class="rwb-slice-no">{{ frameCount }}</span>
        </div>
      </div>
    </div>

    <div v-if="!hasRealImage" class="rwb-note">影像待接入</div>
  </div>
</template>

<script setup>
import { computed, reactive, ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { seriesListOf, studentTitleOf } from '@ai-sp/shared/imaging'
import { cachedImageUrlOf, preloadFrameUrl, seriesFrameUrls } from './imagePreload.js'

const props = defineProps({
  /** 题库样本（`series` 为有序数组，数量随病例变） */
  sample: { type: Object, required: true }
})

/** 当前激活序列 */
const activeView = computed(() => views.value[activeIndex.value] || null)
/** 当前序列的帧数（滑动条与右下角层号用） */
const frameCount = computed(() => (activeView.value ? framesOf(activeView.value.key) : 0))
/** 当前帧的图片地址 */
const currentImage = computed(() => {
  const raw = activeView.value ? imgOf(activeView.value.key, activeIndex.value) : ''
  return cachedImageUrlOf(raw) || raw
})
/** 序列栏缩略图：优先用小尺寸缩略图（CCTA 已预生成），没有时退回首帧原图。 */
function thumbOf(v) {
  if (v.thumbnail) return v.thumbnail
  return (v.images || [])[0] || ''
}
/** 学员侧标题（纯编号，不带征象） */
const studentTitle = computed(() => studentTitleOf(props.sample))

/** 性别/年龄一行显示 */
const sexAge = computed(() => {
  const d = props.sample.deidentify || {}
  return [d.sex, d.ageRange].filter(Boolean).join(' · ') || '—'
})

/** 窗宽窗位预设：优先用序列自带的窗，再补常用解剖窗（真实 PACS 的窗口预设） */
const windowOverride = reactive({})
const BUILTIN_WINDOWS = [
  { name: '肺窗', WW: 1500, WL: -600 },
  { name: '纵隔窗', WW: 400, WL: 40 },
  { name: '骨窗', WW: 2000, WL: 300 },
  { name: '脑窗', WW: 80, WL: 40 }
]
const windowPresets = computed(() => {
  const own = (activeView.value && activeView.value.window) || null
  if (own) {
    const extra = props.sample.modality === 'MR'
      // MR 没有"骨窗/肺窗"这套解剖窗，给窄窗/宽窗两个对比档
      ? [{ name: '窄窗（高对比）', WW: Math.round(own.WW * 0.55), WL: own.WL },
         { name: '宽窗（低对比）', WW: Math.round(own.WW * 1.8), WL: own.WL }]
      : BUILTIN_WINDOWS.filter(w => w.WW !== own.WW || w.WL !== own.WL)
    // CT 原始像素序列另给一档更窄（高对比）/更宽（低对比），方便快速对比。
    const contrast = props.sample.modality === 'MR' ? [] : [
      { name: '窄窗（高对比）', WW: Math.round(own.WW * 0.65), WL: own.WL },
      { name: '宽窗（低对比）', WW: Math.round(own.WW * 1.5), WL: own.WL }
    ].filter(w => !extra.some(x => x.WW === w.WW && x.WL === w.WL) && (w.WW !== own.WW || w.WL !== own.WL))
    return [{ name: activeView.value.name || '序列窗', WW: own.WW, WL: own.WL }, ...extra, ...contrast]
  }
  return BUILTIN_WINDOWS
})
const currentWindow = computed(() => {
  const key = activeView.value ? activeView.value.key : ''
  return windowOverride[key] || (activeView.value && activeView.value.window) || { WW: '—', WL: '—' }
})
const isActiveWindow = w => currentWindow.value.WW === w.WW && currentWindow.value.WL === w.WL
function applyWindow(w) {
  if (activeView.value) windowOverride[activeView.value.key] = { WW: w.WW, WL: w.WL }
}
/** 该序列是否带原始 16-bit 像素（带则走 canvas 真窗宽窗位） */
/** 浏览器不支持 16-bit 解码时的降级标记（O5：在线考试无法约束浏览器） */
const rawUnsupported = ref(false)
const hasRaw = computed(() => !!(activeView.value && activeView.value.raw))
const canWindow = computed(() => hasRaw.value && !rawUnsupported.value)
const windowUnavailableTitle = computed(() => rawUnsupported.value
  ? '当前浏览器不支持 16 位影像解码，无法真实调窗'
  : '该序列是已渲染的 8-bit 图像，没有原始灰度值，不能真实调窗；请切到钙化积分平扫或冠脉CTA 0.6 mm 轴位')
/** canvas 尺寸用当前序列的原始像素尺寸 */
const rawMeta = computed(() => {
  const r = (activeView.value && activeView.value.raw) || {}
  return { width: r.width || 512, height: r.height || 512 }
})
/** JPEG 序列（无 raw）的原始尺寸：测量坐标换算要用它，不能拿 rawMeta 顶 */
const imgEl = ref(null)
const imgNatural = ref({ width: 0, height: 0 })
function onImgLoad(e) {
  const t = e && e.target
  if (t && t.naturalWidth) imgNatural.value = { width: t.naturalWidth, height: t.naturalHeight }
}
/** 当前显示画面的原始尺寸（坐标换算与 SVG viewBox 共用） */
const viewSize = computed(() => (hasRaw.value ? rawMeta.value : (imgNatural.value.width ? imgNatural.value : rawMeta.value)))
/** 有像素间距 → 毫米；没有 → 像素（**不再禁用测量**，只是单位不同） */
const measureUnit = computed(() => ((hasRaw.value && activeView.value && activeView.value.raw && activeView.value.raw.pixelSpacing && activeView.value.raw.pixelSpacing[0]) ? 'mm' : 'px'))
const measureTitle = computed(() => {
  if (rawUnsupported.value) return '当前浏览器不支持 16 位影像解码，无法测量'
  if (measureUnit.value === 'mm') return '在图上按住拖动即可量长度（按层内像素间距换算毫米）'
  return '在图上按住拖动即可量长度（本序列无像素间距，按像素计）'
})
/** 有像素间距才能把像素长度换算成毫米 */
const canMeasure = computed(() => {
  if (rawUnsupported.value) return false
  return !!(hasRaw.value || currentImage.value)
})

const canvasEl = ref(null)
const measuring = ref(false)
const measures = ref([])
const dragFrom = ref(null)
/** 原始像素缓存：`key:slice` → Int16Array */
const rawCache = new Map()
const rawPending = new Map()
/** 已解出来的当前帧像素（供测量换算用，避免重复拉） */
let currentPixels = null

function rawUrlOf(vi) {
  const v = views.value[vi]
  const r = v && v.raw
  if (!r) return ''
  return r.pattern.replace('%03d', String(layerOf(vi)).padStart(3, '0'))
}

/**
 * gzip 解压三级降级（O5）：
 *   ① 浏览器原生 `DecompressionStream`（Chrome 80+ / Safari 16.4+ / Firefox 113+）
 *   ② 原生不可用时按需加载 `pako`（不进主包，只在这类浏览器上多下一次请求）
 *   ③ 都不可用返回 null —— 调用方转成"仅可浏览"的只读降级，**绝不把压缩字节当像素画**
 */
let pakoMod = null
async function inflateGzip(u8) {
  if (typeof DecompressionStream === 'function') {
    try {
      const stream = new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))
      return new Uint8Array(await new Response(stream).arrayBuffer())
    } catch (e) { /* 落到 pako */ }
  }
  try {
    if (!pakoMod) pakoMod = await import('pako')
    const pako = pakoMod.default || pakoMod
    return pako.inflate(u8)
  } catch (e) {
    return null
  }
}

/** gzip 字节 → Int16Array 像素；无法解码时返回 null。encoding='delta-y' 时还原逐行差分。 */
async function decodeRaw(buf, rawCfg = null) {
  const u8 = new Uint8Array(buf)
  const isGzip = u8.length > 2 && u8[0] === 0x1f && u8[1] === 0x8b
  const out = isGzip ? await inflateGzip(u8) : u8   // 服务端若已解压则直接按像素读
  if (!out) return null
  const px = new Int16Array(out.buffer, out.byteOffset, Math.floor(out.byteLength / 2))
  const r = rawCfg || {}
  if (r.encoding === 'delta-y') {
    const w = Number(r.width) || 0, h = Number(r.height) || 0
    if (!w || !h || px.length < w * h) return null
    for (let y = 1; y < h; y++) {
      const row = y * w
      for (let x = 0; x < w; x++) px[row + x] = px[row + x] + px[row - w + x]
    }
  }
  return px
}

/** 取一帧原始像素：先查缓存，否则下载 .bin.gz 并解压 */
async function fetchPixels(vi) {
  const v = views.value[vi]
  if (!v || !v.raw) return null
  const ck = `${v.key}:${layerOf(vi)}`
  if (rawCache.has(ck)) return rawCache.get(ck)
  if (rawPending.has(ck)) return rawPending.get(ck)
  const task = (async () => {
    const url = rawUrlOf(vi)
    let src = cachedImageUrlOf(url)
    if (!src) src = await preloadFrameUrl(url)
    const resp = await fetch(src || url)
    if (!resp.ok) return null
    const px = await decodeRaw(await resp.arrayBuffer(), v.raw)
    if (!px) { rawUnsupported.value = true; return null }
    rawCache.set(ck, px)
    return px
  })()
  rawPending.set(ck, task)
  task.then(
    () => { if (rawPending.get(ck) === task) rawPending.delete(ck) },
    () => { if (rawPending.get(ck) === task) rawPending.delete(ck) }
  )
  return task
}

/** 按当前窗宽窗位把 16-bit 像素画到 canvas */
function drawCanvas(px) {
  const el = canvasEl.value
  if (!el || !px) return
  const { width: w, height: h } = rawMeta.value
  if (px.length < w * h) return
  const ww = Number(currentWindow.value.WW) || 1
  const wl = Number(currentWindow.value.WL) || 0
  const lo = wl - ww / 2
  const ctx = el.getContext('2d')
  const imgData = ctx.createImageData(w, h)
  const d = imgData.data
  for (let i = 0, p = 0; i < w * h; i++, p += 4) {
    let t = (px[i] - lo) / ww
    t = t < 0 ? 0 : t > 1 ? 1 : t
    const g = (t * 255) | 0
    d[p] = g; d[p + 1] = g; d[p + 2] = g; d[p + 3] = 255
  }
  ctx.putImageData(imgData, 0, 0)
  currentPixels = px
}

let rawDrawSeq = 0
async function refreshRaw() {
  if (!hasRaw.value) { rawDrawSeq++; rawUnsupported.value = false; currentPixels = null; return }
  const seq = ++rawDrawSeq
  const vi = activeIndex.value
  const key = activeView.value.key
  const atLayer = layerOf(vi)
  const px = await fetchPixels(vi)
  // 连续翻层 / 调窗时可能同时有多帧在途：只允许最新章节落到 canvas。
  if (seq !== rawDrawSeq || !hasRaw.value || !activeView.value || activeView.value.key !== key || layerOf(activeIndex.value) !== atLayer) return
  if (px) drawCanvas(px)
}

/** 测量：按住拖动 → 记录起止点与长度（有像素间距算毫米，没有算像素） */
function canvasPoint(e) {
  // canvas（16-bit 原始像素）与 img（JPEG 序列）都要支持；两者都按"渲染尺寸 → 原始尺寸"换算
  const el = hasRaw.value ? canvasEl.value : imgEl.value
  if (!el) return null
  const r = el.getBoundingClientRect()
  const vs = viewSize.value
  if (!r.width || !r.height || !vs.width || !vs.height) return null
  return {
    x: (e.clientX - r.left) / r.width * vs.width,
    y: (e.clientY - r.top) / r.height * vs.height
  }
}
function mmOf(a, b) {
  const raw = hasRaw.value ? activeView.value.raw : null
  const ps = (raw && raw.pixelSpacing) || [1, 1]   // 无间距时按 1 px 计
  const dx = (b.x - a.x) * ps[1]
  const dy = (b.y - a.y) * ps[0]
  return Math.round(Math.sqrt(dx * dx + dy * dy) * 10) / 10
}
function measureStart(e) {
  if (!measuring.value || !canMeasure.value) return
  const p = canvasPoint(e)
  if (p) dragFrom.value = p
}
function measureMove(e) {
  if (!measuring.value || !dragFrom.value) return
  const p = canvasPoint(e)
  if (!p) return
  // ⚠️ dragFrom 里存的是 {x, y}，SVG 要 x1/y1 —— 直接展开会让 x1/y1 变 undefined，
  // 线永远从左上角(0,0)起，看着就是「起点位置不对」
  measures.value = [{
    x1: dragFrom.value.x, y1: dragFrom.value.y,
    x2: p.x, y2: p.y,
    len: mmOf(dragFrom.value, p),
    unit: measureUnit.value
  }]
}
function measureEnd() {
  if (dragFrom.value && measures.value.length) {
    // 保留最后一条测量结果，但清掉拖动中的临时态
    const last = measures.value[measures.value.length - 1]
    if (last.len > 0.1) measures.value = [last]
  }
  dragFrom.value = null
}

function resetView() {
  Object.keys(windowOverride).forEach(k => delete windowOverride[k])
  rawUnsupported.value = false
  layer[activeView.value && activeView.value.key] = 1
  measures.value = []
  resetZoom()
}
/** 视图列表——**不假设三视图**，按样本声明的序列渲染 */
const views = computed(() => seriesListOf(props.sample))
const totalFrames = computed(() => views.value.reduce((a, v) => a + (v.frames || 0), 0))
/** 本病例是否已接真实影像（没接才显示"影像待接入"） */
const hasRealImage = computed(() => views.value.some(v => (v.images || []).length > 0))

const activeIndex = ref(0)

/** 每视图的当前层面（1 起）；轴位/冠状位/矢状位等并列展示时各自独立翻页 */
const layer = reactive({})

function framesOf(key) {
  const v = views.value.find(x => x.key === key)
  return (v && v.frames) || 0
}

/** 该视图当前层面的真实图片地址（无真实图返回空，回退演示占位） */
function imgOf(key, vi) {
  const v = views.value.find(x => x.key === key)
  const imgs = (v && v.images) || []
  if (!imgs.length) return ''
  const idx = Math.min(Math.max(0, layerOf(vi) - 1), imgs.length - 1)
  return imgs[idx]
}

function ensureLayers() {
  views.value.forEach(v => { if (layer[v.key] == null) layer[v.key] = 1 })
}

ensureLayers()

/**
 * 当前界面一次只显示激活序列；层面函数传入的是 views 的下标（activeIndex），
 * 所以这里必须始终保留完整序列列表，不能用“仅激活序列”的临时数组——
 * 否则超过 3 个序列时，第 2 个起 activeIndex 在可见列表中越界，切过去只显示第 1 层且无法翻层。
 */
const visibleViews = computed(() => views.value)

function selectView(vi) {
  if (vi !== activeIndex.value) {
    resetZoom()
    zooming.value = false
    windowDrag.value = null
    if (!views.value[vi] || !views.value[vi].raw) windowing.value = false
  }
  activeIndex.value = vi
}

/** 层号取值（visibleViews 的下标 ≠ views 的下标，用 key 取） */
function layerOf(vi) {
  const v = visibleViews.value[vi]
  return v ? (layer[v.key] || 1) : 1
}

function progressOf(vi) {
  const v = visibleViews.value[vi]
  if (!v) return '0%'
  const max = Math.max(1, framesOf(v.key))
  return `${(layerOf(vi) / max) * 100}%`
}

function step(vi, delta) {
  const v = visibleViews.value[vi]
  if (!v) return
  const max = Math.max(1, framesOf(v.key))
  layer[v.key] = Math.min(max, Math.max(1, (layer[v.key] || 1) + delta))
}

function jumpTo(vi, value) {
  const v = visibleViews.value[vi]
  if (!v) return
  const max = Math.max(1, framesOf(v.key))
  const n = Math.round(Number(value) || 1)
  layer[v.key] = Math.min(max, Math.max(1, n))
}

/** 滚轮翻层面：向下滚 = 下一张（PACS 习惯） */
function onWheel(vi, e) {
  step(vi, e.deltaY > 0 ? 1 : -1)
}

/** 点画布左半 = 上一张、右半 = 下一张（没有滚轮时的等价操作）；
 *  缩放/测量模式下不翻层，拖动过也不算点击 */
function onCanvasClick(vi, e) {
  if (zooming.value || measuring.value || windowing.value || windowDrag.value || dragMoved.value) { dragMoved.value = false; return }
  const rect = e.currentTarget.getBoundingClientRect()
  step(vi, e.clientX - rect.left < rect.width / 2 ? -1 : 1)
}

/* ══ 缩放 / 平移 ══ */
const zoom = ref(1)
const pan = reactive({ x: 0, y: 0 })
const zooming = ref(false)
/** 调窗工具：开启后左键拖动调当前序列的窗宽窗位；右键在任意模式下也可直接调。 */
const windowing = ref(false)
const windowDrag = ref(null)
const panFrom = ref(null)
/** 拖动过就不算"点击"，避免平移完顺手翻了一层 */
const dragMoved = ref(false)
const canZoom = computed(() => !!(hasRaw.value || currentImage.value))

const canvasTitle = computed(() => {
  if (zooming.value) return '滚轮缩放（以画面中心为锚点）· 按住拖动平移'
  if (measuring.value) return '按住拖动即可量长度'
  if (windowing.value) return '按住左键拖动调窗宽窗位（水平=窗宽，垂直=窗位；按住 Shift 微调）'
  const base = frameCount.value > 1 ? '滚轮翻层面 / ↑↓ 键；点左半屏上一张、右半屏下一张' : '单帧图像'
  return canWindow.value ? `右键拖动调窗宽窗位 · ${base}` : base
})

const clampZoom = z => Math.min(8, Math.max(0.25, Math.round(z * 100) / 100))
function resetZoom() { zoom.value = 1; pan.x = 0; pan.y = 0 }

/** 测量、缩放、调窗是互斥工具（一次只用一种鼠标行为） */
function toggleZoom() {
  zooming.value = !zooming.value
  resetZoom()
  windowDrag.value = null
  if (zooming.value) { measuring.value = false; windowing.value = false; measures.value = [] }
}
function toggleMeasure() {
  measuring.value = !measuring.value
  windowDrag.value = null
  if (measuring.value) { zooming.value = false; windowing.value = false; resetZoom() }
}
function toggleWindowing() {
  if (!canWindow.value) { windowing.value = false; return }
  windowing.value = !windowing.value
  windowDrag.value = null
  if (windowing.value) { measuring.value = false; zooming.value = false; resetZoom() }
}

/** 标准 PACS 调窗：水平拖 = 调窗宽（越宽对比越低），垂直拖 = 调窗位（越上越亮）。 */
function startWindowDrag(e) {
  if (!canWindow.value || !activeView.value) return
  e.preventDefault()
  const cur = currentWindow.value
  const own = activeView.value.window || {}
  windowDrag.value = {
    key: activeView.value.key,
    x: e.clientX, y: e.clientY,
    ww: Number(cur.WW) || Number(own.WW) || 400,
    wl: Number(cur.WL) || Number(own.WL) || 0
  }
}
function moveWindowDrag(e) {
  const d = windowDrag.value
  if (!d) return
  const dx = e.clientX - d.x, dy = e.clientY - d.y
  if (Math.abs(dx) + Math.abs(dy) > 2) dragMoved.value = true
  const fine = e.shiftKey ? 0.25 : 1
  const ww = Math.min(20000, Math.max(1, Math.round(d.ww + dx * 4 * fine)))
  const wl = Math.min(20000, Math.max(-20000, Math.round(d.wl - dy * 2 * fine)))
  windowOverride[d.key] = { WW: ww, WL: wl }
}

/** 滚轮：缩放模式下缩放，否则翻层 */
function onCanvasWheel(e) {
  if (zooming.value) {
    const next = clampZoom(zoom.value * (e.deltaY < 0 ? 1.12 : 1 / 1.12))
    const k = next / zoom.value
    pan.x *= k; pan.y *= k   // 以画面中心为锚点：中心不动
    zoom.value = next
    return
  }
  onWheel(activeIndex.value, e)
}

function onCanvasDown(e) {
  dragMoved.value = false
  if (e.button === 2) {
    // 右键拖动不依赖工具开关，阅片时随时可用；同时阻止浏览器右键菜单。
    startWindowDrag(e)
    return
  }
  if (e.button !== 0) return
  if (windowing.value && canWindow.value) {
    startWindowDrag(e)
    return
  }
  if (measuring.value) {
    e.preventDefault()   // 阻止原生图片拖拽/选中，否则 JPEG 序列上会变成"拖图片"
    measureStart(e)
    return
  }
  if (zooming.value) panFrom.value = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y }
}
function onCanvasMove(e) {
  if (windowDrag.value) { moveWindowDrag(e); return }
  if (panFrom.value) {
    const dx = e.clientX - panFrom.value.x
    const dy = e.clientY - panFrom.value.y
    if (Math.abs(dx) + Math.abs(dy) > 3) dragMoved.value = true
    pan.x = panFrom.value.px + dx
    pan.y = panFrom.value.py + dy
    return
  }
  if (measuring.value) measureMove(e)
}
function onCanvasUp() {
  if (windowDrag.value) { windowDrag.value = null; return }
  panFrom.value = null
  if (measuring.value) measureEnd()
}

/**
 * 演示占位图的视觉：随层面号变化——一条上下移动的扫描线 + 一个大小随层面收放的光斑。
 * 这样"翻页有没有生效"一眼可判；接真实序列后整块替换为图像。
 */
function demoStyle(key, vi) {
  const v = visibleViews.value[vi]
  if (!v) return {}
  const max = Math.max(1, framesOf(v.key))
  const t = layerOf(vi) / max
  return {
    '--scan-top': `${(1 - t) * 100}%`,
    '--mark-size': `${18 + Math.sin(t * Math.PI) * 26}%`,
    '--mark-top': `${20 + (1 - t) * 30}%`,
    '--mark-left': `${28 + t * 16}%`
  }
}

/** 换病例时层面归位 */
watch(() => props.sample.id, () => {
  Object.keys(layer).forEach(k => delete layer[k])
  activeIndex.value = 0
  rawCache.clear()
  measures.value = []
  resetZoom()
  zooming.value = false
  windowing.value = false
  windowDrag.value = null
  ensureLayers()
  startBackgroundPreload()
})

/**
 * 换序列 / 换层 / 改窗 → 用新窗重画原始像素。
 * ⚠️ 必须放在**所有 ref/reactive 声明之后**：watch 的源数组在 setup 阶段就会求值，
 * 放到前面会踩 `const activeIndex` 的暂时性死区（TDZ），整条序列直接白屏。
 */
let preloadRunToken = 0
/** 主窗口逐帧切换用：提前缓存前后相邻帧，避免每次翻层/滚轮都等网络。 */
function prefetchAdjacentFrames() {
  const v = activeView.value
  const urls = v ? seriesFrameUrls(v) : []
  if (!urls.length) return
  const cur = Math.max(0, (layer[v.key] || 1) - 1)
  for (const offset of [1, 2, -1, -2]) {
    const idx = cur + offset
    if (idx >= 0 && idx < urls.length) preloadFrameUrl(urls[idx])
  }
}
/**
 * 进入病例后按顺序在后台缓存整份影像：先当前序列的每一帧（1→N），再按序列栏顺序加载其余序列。
 * 缓存放在共享的 imagePreload.js（IndexedDB 持久化），所以站点入口预热与阅片器共用同一份。
 * 用户切换序列时立刻把新当前序列提到队首。
 */
function startBackgroundPreload() {
  const token = ++preloadRunToken
  const active = activeView.value
  const urls = []
  if (active) urls.push(...seriesFrameUrls(active))
  for (const v of views.value) {
    if (v !== active) urls.push(...seriesFrameUrls(v))
  }
  void (async () => {
    for (const url of [...new Set(urls)]) {
      if (token !== preloadRunToken) return
      await preloadFrameUrl(url)
    }
  })()
}
watch([activeIndex, () => layer[activeView.value && activeView.value.key], currentWindow], () => {
  measures.value = []
  refreshRaw()
  prefetchAdjacentFrames()
}, { immediate: true, flush: 'post' })
watch(activeIndex, () => startBackgroundPreload())
onMounted(() => startBackgroundPreload())
onBeforeUnmount(() => {
  preloadRunToken++
})
</script>

<style scoped>
/* ══ PACS 式阅片工具（2026-09-20 批注 3：「按 PACS 的要求做成真实的阅片工具结构」）══ */
.rwb-pacs { display: flex; flex-direction: column; background: #0b0d10; }
/* 工具条 */
.rwb-tool {
  display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  padding: 7px 12px; background: #14181d; border-bottom: 1px solid #232931;
}
.rwb-tool-group { display: flex; align-items: center; gap: 4px; }
.rwb-tool-label { font-size: 11px; color: #6b7280; margin-right: 3px; }
.rwb-tool-sep { width: 1px; height: 18px; background: #2a313a; }
.rwb-tool-btn {
  display: inline-flex; align-items: center; gap: 4px; font-family: inherit; font-size: 11.5px;
  color: #c7ccd4; background: #1c2229; border: 1px solid #2a313a; border-radius: 5px;
  padding: 4px 9px; cursor: pointer; transition: all .12s;
}
.rwb-tool-btn:hover:not(:disabled) { background: #232b34; color: #fff; border-color: #3a444f; }
.rwb-tool-btn.active { background: var(--primary); border-color: var(--primary); color: #fff; }
.rwb-tool-btn:disabled { opacity: .40; cursor: not-allowed; }
.rwb-tool-hint { margin-left: auto; font-size: 11px; color: #5b636e; }

/* 主体：序列栏 + 影像区 */
.rwb-body { display: flex; min-height: 0; }

.rwb-rail {
  flex-shrink: 0; width: 176px; background: #10141a; border-right: 1px solid #232931;
  overflow-y: auto; max-height: 460px;
}
.rwb-rail-head {
  display: flex; align-items: center; gap: 6px; padding: 8px 10px;
  font-size: 11px; color: #6b7280; border-bottom: 1px solid #1c2229;
}
.rwb-rail-n {
  font-size: 10px; color: #9ca3af; background: #1c2229; border-radius: 7px; padding: 1px 6px;
}
.rwb-rail-item {
  display: flex; align-items: center; gap: 9px; width: 100%; text-align: left; font-family: inherit;
  padding: 8px 10px; background: none; border: none; border-left: 2px solid transparent;
  cursor: pointer; transition: background .12s;
}
.rwb-rail-item:hover { background: #161c23; }
.rwb-rail-item.active { background: #1b2530; border-left-color: var(--primary); }
.rwb-rail-thumb {
  flex-shrink: 0; width: 40px; height: 40px; border-radius: 4px; overflow: hidden;
  background: #05070a; display: flex; align-items: center; justify-content: center; color: #3a444f;
}
    /* 96px 缩略图保持原始长宽比并完整显示，不能 cover 裁掉两侧/上下边缘 */
    .rwb-rail-thumb img { width: 100%; height: 100%; object-fit: contain; }
.rwb-rail-meta { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.rwb-rail-name { font-size: 12.5px; font-weight: 600; color: #e5e7eb; }
.rwb-rail-item.active .rwb-rail-name { color: #fff; }
.rwb-rail-sub { font-size: 10.5px; color: #6b7280; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.rwb-viewport { flex: 1; min-width: 0; display: flex; flex-direction: column; }

.rwb-canvas {
  position: relative; flex: 1; min-height: 300px; background: #000; overflow: hidden;
  display: flex; align-items: center; justify-content: center; outline: none; cursor: crosshair;
}
.rwb-canvas.is-zoom { cursor: grab; }
.rwb-canvas.is-zoom:active { cursor: grabbing; }
.rwb-canvas.is-window { cursor: crosshair; }
/* O5：16-bit 解码不可用时的只读降级提示 */
.rwb-rawfallback {
  position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
  z-index: 3; max-width: 300px; text-align: center;
  display: flex; flex-direction: column; align-items: center; gap: 8px;
  padding: 14px 18px; border-radius: 8px;
  background: rgba(15, 23, 42, 0.86); color: #fcd34d;
  font-size: 12px; line-height: 1.6;
}
.rwb-rawfallback i { font-size: 18px; }
/* 缩放 / 平移层：以画面中心为锚点，四角信息与工具栏不受影响 */
.rwb-stage { position: relative; transform-origin: center center; will-change: transform; max-width: 100%; }
.rwb-pixel { max-width: 100%; max-height: 460px; object-fit: contain; display: block;
  /* 双重保险：禁用原生图片拖拽与选中（见 <img> 上的 draggable/dragstart） */
  -webkit-user-drag: none; user-select: none; }

/* 四角叠加信息（真实阅片的固定位置） */
.rwb-ov {
  position: absolute; font-size: 11px; line-height: 1.55; color: #d1d5db;
  text-shadow: 0 1px 2px rgba(0, 0, 0, .9); pointer-events: none; max-width: 42%;
}
.rwb-ov-strong { font-weight: 700; color: #fff; }
.rwb-ov-tl { top: 8px; left: 10px; }
.rwb-ov-tr { top: 8px; right: 10px; text-align: right; }
.rwb-ov-bl { bottom: 8px; left: 10px; }
.rwb-ov-br { bottom: 8px; right: 10px; text-align: right; }

/* ══ 测量标注 ══ */
.rwb-measure { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.rwb-measure line { stroke: #22d3ee; stroke-width: 2; vector-effect: non-scaling-stroke; }
.rwb-measure text { fill: #22d3ee; font-size: 16px; font-weight: 700; paint-order: stroke; stroke: #000; stroke-width: 3px; }

/* 演示占位（无真实影像时） */
.rwb-demo { position: absolute; inset: 0; overflow: hidden; background: radial-gradient(circle at 50% 45%, #1b2733, #05070a 70%); }
.rwb-demo-scan {
  position: absolute; left: 0; right: 0; height: 2px; background: linear-gradient(90deg, transparent, #38bdf8, transparent);
  animation: rwb-scan 3.4s linear infinite;
}
.rwb-demo-mark {
  position: absolute; top: 42%; left: 56%; width: 26px; height: 26px; border-radius: 50%;
  border: 2px solid #38bdf8; box-shadow: 0 0 12px #38bdf8;
}
@keyframes rwb-scan { 0% { top: 8%; } 100% { top: 92%; } }
.rwb-demo-tag {
  position: absolute; bottom: 46px; left: 50%; transform: translateX(-50%);
  font-size: 10.5px; color: #6b7280; background: rgba(0, 0, 0, .55); padding: 2px 8px; border-radius: 8px;
}

/* 层面滑动条 */
.rwb-slice {
  display: flex; align-items: center; gap: 10px; padding: 7px 14px;
  background: #14181d; border-top: 1px solid #232931;
}
.rwb-mres {
  display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: #22d3ee;
  background: #0e2f36; border: 1px solid #155e6b; border-radius: 6px; padding: 2px 6px 2px 9px;
}
.rwb-mres b { font-size: 13px; }
.rwb-mres-x {
  background: none; border: none; color: #67e8f9; cursor: pointer; padding: 0 2px; font-size: 11px;
}
.rwb-mres-x:hover { color: #fff; }
.rwb-mres-mute { font-size: 11px; color: #4b5563; }
.rwb-slice-no { font-size: 11px; color: #9ca3af; min-width: 34px; text-align: center; font-variant-numeric: tabular-nums; }
.rwb-slice-range { flex: 1; accent-color: var(--primary); cursor: pointer; }
.rwb-slice-range:disabled { opacity: .4; cursor: default; }

.rwb-note {
  padding: 6px 14px; font-size: 11px; color: #9ca3af;
  background: #14181d; border-top: 1px solid #232931; text-align: center;
}
</style>

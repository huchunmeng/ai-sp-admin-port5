<template>
  <div class="rwb-pacs" :class="{ 'is-fullscreen': isFullscreen }">
    <!-- ══ 顶部横条：窗位预设 / 翻层 / 复位 / 全屏（导航类，测量标注进右侧工具盒）══ -->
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
        <button class="rwb-tool-btn" @click="resetView" title="回到首帧并恢复默认窗、清除测量">
          <i class="fa-solid fa-rotate-left"></i> 复位
        </button>
        <button class="rwb-tool-btn" :class="{ active: isFullscreen }" @click="toggleFullscreen"
                :title="isFullscreen ? '退出全屏（Esc）' : '全屏放大阅片'">
          <i :class="isFullscreen ? 'fa-solid fa-compress' : 'fa-solid fa-expand'"></i>
          {{ isFullscreen ? '退出' : '全屏' }}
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
          <span class="rwb-thumb">
            <img v-if="thumbOf(v)" :src="thumbOf(v)" alt="" loading="lazy" decoding="async" draggable="false">
            <i v-else class="fa-solid fa-image"></i>
          </span>
          <span class="rwb-meta">
            <span class="rwb-name">{{ v.name }}</span>
            <span class="rwb-sub">{{ v.en || '' }} · {{ framesOf(v.key) }} 帧</span>
          </span>
        </button>
      </aside>

      <!-- ══ 中：影像区 ══ -->
      <div class="rwb-viewport">
        <div v-if="activeView" class="rwb-canvas" :class="canvasClass"
             tabindex="0" :title="canvasTitle"
             @wheel.prevent="onCanvasWheel($event)"
             @keydown.up.prevent="step(activeIndex, -1)"
             @keydown.down.prevent="step(activeIndex, 1)"
             @mousedown="onCanvasDown"
             @mousemove="onCanvasMove"
             @mouseup="onCanvasUp"
             @mouseleave="onCanvasUp"
             @dblclick="onCanvasDblClick"
             @contextmenu.prevent
             @click="onCanvasClick(activeIndex, $event)">
          <!-- 缩放/平移只作用在这一层；四角信息与工具栏不跟着缩 -->
          <div v-if="hasRaw || currentImage" class="rwb-stage" :style="{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }">
            <canvas v-if="hasRaw" ref="canvasEl" class="rwb-pixel"
                    :width="rawMeta.width" :height="rawMeta.height"></canvas>
            <img v-else ref="imgEl" class="rwb-pixel" :src="currentImage" :alt="activeView.name"
                 draggable="false" decoding="async" fetchpriority="high" @dragstart.prevent @load="onImgLoad">

            <!-- 测量 / 标注覆盖层（SVG，随影像一起缩放） -->
            <svg v-if="(hasRaw || currentImage) && (annotations.length || draftAnn)" class="rwb-measure"
                 :viewBox="'0 0 ' + viewSize.width + ' ' + viewSize.height">
              <!-- 正在绘制的临时图元（预览，半透明） -->
              <g v-if="draftAnn" class="rwb-draft" :opacity="0.7">
                <template v-if="draftAnn.type === 'length'">
                  <line :x1="draftAnn.points[0].x" :y1="draftAnn.points[0].y" :x2="draftAnn.points[1].x" :y2="draftAnn.points[1].y" />
                  <text :x="draftAnn.points[0].x + 8" :y="draftAnn.points[0].y - 8">{{ draftAnn.result && draftAnn.result.text }}</text>
                </template>
                <template v-else-if="draftAnn.type === 'rectRoi'">
                  <rect :x="Math.min(draftAnn.points[0].x, draftAnn.points[1].x)" :y="Math.min(draftAnn.points[0].y, draftAnn.points[1].y)"
                        :width="Math.abs(draftAnn.points[1].x - draftAnn.points[0].x)" :height="Math.abs(draftAnn.points[1].y - draftAnn.points[0].y)" />
                </template>
                <template v-else-if="draftAnn.type === 'ellipseRoi'">
                  <ellipse :cx="(draftAnn.points[0].x + draftAnn.points[1].x) / 2" :cy="(draftAnn.points[0].y + draftAnn.points[1].y) / 2"
                           :rx="Math.abs(draftAnn.points[1].x - draftAnn.points[0].x) / 2" :ry="Math.abs(draftAnn.points[1].y - draftAnn.points[0].y) / 2" />
                </template>
                <template v-else-if="draftAnn.type === 'arrow'">
                  <line :x1="draftAnn.points[0].x" :y1="draftAnn.points[0].y" :x2="draftAnn.points[1].x" :y2="draftAnn.points[1].y" />
                  <polygon :points="arrowHead(draftAnn.points[0], draftAnn.points[1])" />
                </template>
                <template v-else-if="draftAnn.type === 'polyline'">
                  <polyline :points="polylinePts(draftAnn)" />
                </template>
                <template v-else-if="draftAnn.type === 'angle'">
                  <line v-if="draftAnn.points.length >= 2" :x1="draftAnn.points[0].x" :y1="draftAnn.points[0].y" :x2="draftAnn.points[1].x" :y2="draftAnn.points[1].y" />
                  <line v-if="draftAnn.points.length >= 2" :x1="draftAnn.points[0].x" :y1="draftAnn.points[0].y" :x2="draftAnn.points[draftAnn.points.length - 1].x" :y2="draftAnn.points[draftAnn.points.length - 1].y" />
                </template>
              </g>
              <g v-for="(a, i) in annotations" :key="i">
                <!-- 长度 -->
                <template v-if="a.type === 'length'">
                  <line :x1="a.points[0].x" :y1="a.points[0].y" :x2="a.points[1].x" :y2="a.points[1].y" />
                  <text :x="(a.points[0].x + a.points[1].x) / 2 + 8" :y="(a.points[0].y + a.points[1].y) / 2 - 8">{{ a.result.text }}</text>
                </template>
                <!-- 折线 -->
                <template v-else-if="a.type === 'polyline'">
                  <polyline :points="polylinePts(a)" />
                  <text :x="a.points[a.points.length - 1].x + 8" :y="a.points[a.points.length - 1].y - 8">{{ a.result.text }}</text>
                </template>
                <!-- 角度 -->
                <template v-else-if="a.type === 'angle'">
                  <line :x1="a.points[0].x" :y1="a.points[0].y" :x2="a.points[1].x" :y2="a.points[1].y" />
                  <line :x1="a.points[0].x" :y1="a.points[0].y" :x2="a.points[2].x" :y2="a.points[2].y" />
                  <text :x="a.points[0].x + 10" :y="a.points[0].y - 10">{{ a.result.text }}</text>
                </template>
                <!-- 矩形 ROI -->
                <template v-else-if="a.type === 'rectRoi'">
                  <rect :x="a.rect.x" :y="a.rect.y" :width="a.rect.w" :height="a.rect.h" />
                  <text :x="a.rect.x" :y="a.rect.y - 8">{{ a.result.text }}</text>
                </template>
                <!-- 椭圆 ROI -->
                <template v-else-if="a.type === 'ellipseRoi'">
                  <ellipse :cx="a.ellipse.cx" :cy="a.ellipse.cy" :rx="a.ellipse.rx" :ry="a.ellipse.ry" />
                  <text :x="a.ellipse.cx - a.ellipse.rx" :y="a.ellipse.cy - a.ellipse.ry - 8">{{ a.result.text }}</text>
                </template>
                <!-- 探针（CT 值） -->
                <template v-else-if="a.type === 'probe'">
                  <circle :cx="a.points[0].x" :cy="a.points[0].y" r="4" class="rwb-probe-dot" />
                  <text :x="a.points[0].x + 8" :y="a.points[0].y - 6">{{ a.result.text }}</text>
                </template>
                <!-- 箭头标注（末端三角箭头） -->
                <template v-else-if="a.type === 'arrow'">
                  <line :x1="a.points[0].x" :y1="a.points[0].y" :x2="a.points[1].x" :y2="a.points[1].y" />
                  <polygon :points="arrowHead(a.points[0], a.points[1])" />
                </template>
                <!-- 文字标注 -->
                <template v-else-if="a.type === 'text'">
                  <text :x="a.points[0].x" :y="a.points[0].y">{{ a.result.text }}</text>
                </template>
              </g>
            </svg>
          </div>
          <template v-else>
            <div class="rwb-demo" :style="demoStyle(activeView.key, activeIndex)">
              <span class="rwb-demo-scan"></span>
              <span class="rwb-demo-mark"></span>
            </div>
          </template>

          <div v-if="rawUnsupported" class="rwb-rawfallback">
            <i class="fa-solid fa-triangle-exclamation"></i>
            <span>当前浏览器不支持 16 位影像解码，本序列仅可浏览；窗宽窗位与测量不可用</span>
          </div>

          <!-- 放大镜：跟随光标局部放大（仅放大镜工具激活时显示） -->
          <div v-if="activeTool === 'magnify' && magnify.visible" class="rwb-magnify"
               :style="{ left: magnify.x + 'px', top: magnify.y + 'px' }">
            <canvas ref="magnifyEl" width="180" height="180"></canvas>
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

        <!-- 底部：测量结果条 + 层面滑动条 -->
        <div class="rwb-slice">
          <div class="rwb-mres-list" v-if="annotations.length">
            <span v-for="(a, i) in annotations" :key="i" class="rwb-mres" :class="{ active: i === selectedAnn }">
              <i :class="annIcon(a.type)"></i> {{ a.result.text }}
              <button class="rwb-mres-x" title="删除该条" @click="removeAnnotation(i)"><i class="fa-solid fa-xmark"></i></button>
            </span>
            <button class="rwb-mres-clear" title="清除全部标注" @click="clearAnnotations"><i class="fa-solid fa-eraser"></i> 清空</button>
          </div>
          <span v-else-if="activeTool && toolDefs[activeTool].hint" class="rwb-mres-mute">{{ toolDefs[activeTool].hint }}</span>
          <span class="rwb-slice-no">{{ layerOf(activeIndex) }}</span>
          <input class="rwb-slice-range" type="range" min="1" :max="Math.max(1, frameCount)"
                 :value="layerOf(activeIndex)" :disabled="frameCount <= 1"
                 @input="jumpTo(activeIndex, $event.target.value)">
          <span class="rwb-slice-no">{{ frameCount }}</span>
        </div>
      </div>

      <!-- ══ 右：竖排工具盒（ToolBox，贴近真实桌面 PACS）══ -->
      <aside class="rwb-toolbox">
        <template v-for="(g, gi) in toolGroups" :key="gi">
          <button v-for="t in g.tools" :key="t.key" class="rwb-tb"
                  :class="{ active: activeTool === t.key, disabled: !toolEnabled(t.key) }"
                  :disabled="!toolEnabled(t.key)" :title="toolTip(t)" @click="selectTool(t.key)">
            <i :class="t.icon"></i><span class="rwb-tb-label">{{ t.label }}</span>
          </button>
          <div v-if="gi < toolGroups.length - 1" class="rwb-tb-sep"></div>
        </template>
      </aside>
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

/* ── 工具定义：导航 / 测量 / 标注 ── */
const toolDefs = {
  window:  { label: '调窗',   icon: 'fa-solid fa-sliders',     group: 'nav',  hint: '按住左键拖动调窗宽窗位' },
  zoom:    { label: '缩放',   icon: 'fa-solid fa-magnifying-glass-plus', group: 'nav', hint: '滚轮缩放，按住拖动平移' },
  magnify: { label: '放大镜', icon: 'fa-solid fa-magnifying-glass', group: 'nav', hint: '跟随光标的局部放大窗' },
  length:  { label: '长度',   icon: 'fa-solid fa-ruler',       group: 'measure', hint: '按住拖动量长度' },
  angle:   { label: '角度',   icon: 'fa-solid fa-angle-right', group: 'measure', hint: '先点顶点，再点两边端点' },
  probe:   { label: '探针',   icon: 'fa-solid fa-crosshairs',  group: 'measure', hint: '点击点位读取 CT 值(HU)' },
  rectRoi: { label: '矩ROI',  icon: 'fa-solid fa-vector-square', group: 'measure', hint: '框选矩形区域，显示面积与平均 HU' },
  ellipseRoi: { label: '椭ROI', icon: 'fa-solid fa-circle',     group: 'measure', hint: '框选椭圆区域，显示面积与平均 HU' },
  polyline:{ label: '折线',   icon: 'fa-solid fa-draw-polygon', group: 'measure', hint: '依次点击拐点，双击结束' },
  arrow:   { label: '箭头',   icon: 'fa-solid fa-location-arrow', group: 'annotate', hint: '点击两点画箭头' },
  text:    { label: '文字',   icon: 'fa-solid fa-pen',         group: 'annotate', hint: '点击位置写入标注文字' }
}
const toolGroups = [
  { tools: [
    { key: 'zoom', label: '缩放', icon: 'fa-solid fa-magnifying-glass-plus' },
    { key: 'magnify', label: '放大镜', icon: 'fa-solid fa-magnifying-glass' }
  ]},
  { tools: [
    { key: 'length', label: '长度', icon: 'fa-solid fa-ruler' },
    { key: 'angle', label: '角度', icon: 'fa-solid fa-angle-right' },
    { key: 'probe', label: '探针', icon: 'fa-solid fa-crosshairs' },
    { key: 'rectRoi', label: '矩ROI', icon: 'fa-solid fa-vector-square' },
    { key: 'ellipseRoi', label: '椭ROI', icon: 'fa-solid fa-circle' },
    { key: 'polyline', label: '折线', icon: 'fa-solid fa-draw-polygon' }
  ]},
  { tools: [
    { key: 'arrow', label: '箭头', icon: 'fa-solid fa-location-arrow' },
    { key: 'text', label: '文字', icon: 'fa-solid fa-pen' }
  ]}
]

/** 当前激活序列 */
const activeView = computed(() => views.value[activeIndex.value] || null)
/** 当前序列的帧数（滑动条与右下角层号用） */
const frameCount = computed(() => (activeView.value ? framesOf(activeView.value.key) : 0))
/** 当前帧的图片地址 */
const currentImage = computed(() => {
  const raw = activeView.value ? imgOf(activeView.value.key, activeIndex.value) : ''
  return cachedImageUrlOf(raw) || raw
})
/** 序列栏缩略图：优先用小尺寸缩略图，没有时退回首帧原图。 */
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

/* ── 窗宽窗位预设 ── */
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
      ? [{ name: '窄窗（高对比）', WW: Math.round(own.WW * 0.55), WL: own.WL },
         { name: '宽窗（低对比）', WW: Math.round(own.WW * 1.8), WL: own.WL }]
      : BUILTIN_WINDOWS.filter(w => w.WW !== own.WW || w.WL !== own.WL)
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

/** 浏览器不支持 16-bit 解码时的降级标记 */
const rawUnsupported = ref(false)
const hasRaw = computed(() => !!(activeView.value && activeView.value.raw))
const canWindow = computed(() => hasRaw.value && !rawUnsupported.value)
const windowUnavailableTitle = computed(() => rawUnsupported.value
  ? '当前浏览器不支持 16 位影像解码，无法真实调窗'
  : '该序列是已渲染的 8-bit 图像，没有原始灰度值，不能真实调窗')
/** canvas 尺寸用当前序列的原始像素尺寸 */
const rawMeta = computed(() => {
  const r = (activeView.value && activeView.value.raw) || {}
  return { width: r.width || 512, height: r.height || 512 }
})
/** JPEG 序列（无 raw）的原始尺寸：测量坐标换算要用它 */
const imgEl = ref(null)
const imgNatural = ref({ width: 0, height: 0 })
function onImgLoad(e) {
  const t = e && e.target
  if (t && t.naturalWidth) imgNatural.value = { width: t.naturalWidth, height: t.naturalHeight }
}
/** 当前显示画面的原始尺寸（坐标换算与 SVG viewBox 共用） */
const viewSize = computed(() => (hasRaw.value ? rawMeta.value : (imgNatural.value.width ? imgNatural.value : rawMeta.value)))
/** 序列是否为 CT（HU 标注）；MR 等序列探针/ROI 只标灰度值，不挂 HU 单位 */
const isCt = computed(() => String((activeView.value && activeView.value.modality) || props.sample.modality || '').toUpperCase() === 'CT')
/** 有像素间距 → 毫米；没有 → 像素 */
const measureUnit = computed(() => ((hasRaw.value && activeView.value && activeView.value.raw && activeView.value.raw.pixelSpacing && activeView.value.raw.pixelSpacing[0]) ? 'mm' : 'px'))
/** 探针/ROI 数值单位：CT 用 HU，其余用原始值 */
function valueUnit() { return isCt.value ? 'HU' : '' }
const canMeasure = computed(() => {
  if (rawUnsupported.value) return false
  return !!(hasRaw.value || currentImage.value)
})

const canvasEl = ref(null)
/** 原始像素缓存：`key:slice` → Int16Array */
const rawCache = new Map()
const rawPending = new Map()
/** 已解出来的当前帧像素（供探针/ROI 统计用） */
let currentPixels = null

function rawUrlOf(vi) {
  const v = views.value[vi]
  const r = v && v.raw
  if (!r) return ''
  return r.pattern.replace('%03d', String(layerOf(vi)).padStart(3, '0'))
}

/** gzip 解压三级降级（O5） */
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
  const out = isGzip ? await inflateGzip(u8) : u8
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
    rawPending.delete(ck)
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
  if (seq !== rawDrawSeq || !hasRaw.value || !activeView.value || activeView.value.key !== key || layerOf(activeIndex.value) !== atLayer) return
  if (px) drawCanvas(px)
}

/* ══ 视图列表 / 层面 ══ */
const views = computed(() => seriesListOf(props.sample))
/** 本病例是否已接真实影像 */
const hasRealImage = computed(() => views.value.some(v => (v.images || []).length > 0))

const activeIndex = ref(0)
/** 每视图的当前层面（1 起） */
const layer = reactive({})

function framesOf(key) {
  const v = views.value.find(x => x.key === key)
  return (v && v.frames) || 0
}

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

const visibleViews = computed(() => views.value)

function selectView(vi) {
  if (vi !== activeIndex.value) {
    resetZoom()
    zooming.value = false
    windowDrag.value = null
    magnify.visible = false
    if (!views.value[vi] || !views.value[vi].raw) windowing.value = false
  }
  activeIndex.value = vi
}

function layerOf(vi) {
  const v = visibleViews.value[vi]
  return v ? (layer[v.key] || 1) : 1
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

/** 点画布左半 = 上一张、右半 = 下一张；工具激活时不翻层 */
function onCanvasClick(vi, e) {
  if (activeTool.value !== 'zoom' || dragMoved.value) { dragMoved.value = false; return }
  if (zooming.value || windowing.value || windowDrag.value) return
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
/** 拖动过就不算"点击" */
const dragMoved = ref(false)
const canZoom = computed(() => !!(hasRaw.value || currentImage.value))

/** 画布鼠标指针样式 */
const canvasClass = computed(() => ({
  'is-zoom': activeTool.value === 'zoom',
  'is-window': activeTool.value === 'window',
  'is-magnify': activeTool.value === 'magnify'
}))

/** 放大镜状态：跟随光标位置与放大窗 */
const magnify = reactive({ visible: false, x: 0, y: 0 })
const magnifyEl = ref(null)
const MAGNIFY_SIZE = 180
const MAGNIFY_SCALE = 3

/** 放大镜内容：把当前影像以 3 倍重绘到小窗 */
function drawMagnifier(px, el) {
  if (!el) return
  const ctx = el.getContext('2d')
  ctx.clearRect(0, 0, MAGNIFY_SIZE, MAGNIFY_SIZE)
  const vs = viewSize.value
  if (!vs.width) return
  const half = MAGNIFY_SIZE / MAGNIFY_SCALE / 2
  const sx = Math.max(0, Math.min(vs.width - 1, px.x - half))
  const sy = Math.max(0, Math.min(vs.height - 1, px.y - half))
  if (hasRaw.value) {
    const src = canvasEl.value
    if (src) {
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(src, sx, sy, half * 2, half * 2, 0, 0, MAGNIFY_SIZE, MAGNIFY_SIZE)
    }
  } else {
    const src = imgEl.value
    if (src) {
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(src, sx, sy, half * 2, half * 2, 0, 0, MAGNIFY_SIZE, MAGNIFY_SIZE)
    }
  }
}

function moveMagnifier(e) {
  if (activeTool.value !== 'magnify') return
  const p = canvasPoint(e)
  if (!p) { magnify.visible = false; return }
  const rect = e.currentTarget.getBoundingClientRect()
  magnify.x = Math.min(rect.width - MAGNIFY_SIZE - 8, Math.max(8, e.clientX - rect.left - MAGNIFY_SIZE / 2))
  magnify.y = Math.min(rect.height - MAGNIFY_SIZE - 8, Math.max(8, e.clientY - rect.top - MAGNIFY_SIZE / 2))
  magnify.visible = true
  drawMagnifier(p, magnifyEl.value)
}

const canvasTitle = computed(() => {
  if (zooming.value) return '滚轮缩放（以画面中心为锚点）· 按住拖动平移'
  if (activeTool && toolDefs[activeTool]) return toolDefs[activeTool].hint
  const base = frameCount.value > 1 ? '滚轮翻层面 / ↑↓ 键；点左半屏上一张、右半屏下一张' : '单帧图像'
  return canWindow.value ? `右键拖动调窗宽窗位 · ${base}` : base
})

const clampZoom = z => Math.min(8, Math.max(0.25, Math.round(z * 100) / 100))
function resetZoom() { zoom.value = 1; pan.x = 0; pan.y = 0 }

/* ══ 工具选择（互斥） ══ */
const activeTool = ref('zoom')
/** 各工具是否可用：探针 / ROI 统计需原始像素；其余测量标注在有图即可用 */
function toolEnabled(key) {
  if (rawUnsupported.value) return false
  if (key === 'probe' || key === 'rectRoi' || key === 'ellipseRoi') return hasRaw.value
  if (key === 'zoom' || key === 'magnify') return canZoom.value
  return canMeasure.value
}
function toolTip(t) {
  if (!toolEnabled(t.key)) {
    if (t.key === 'probe' || t.key === 'rectRoi' || t.key === 'ellipseRoi') return '该序列无原始像素，不能读取 CT 值 / ROI 统计'
    return '本序列暂不可用'
  }
  return t.hint
}
function selectTool(key) {
  if (!toolEnabled(key)) return
  // 再次点击当前导航工具 → 取消激活回到浏览
  if (activeTool.value === key) {
    if (toolDefs[key].group === 'nav') { activeTool.value = 'zoom'; zooming.value = false }
    return
  }
  activeTool.value = key
  windowDrag.value = null
  panFrom.value = null
  magnify.visible = false
  draft = null
  syncDraft()
  // 导航工具状态同步
  zooming.value = key === 'zoom'
  windowing.value = key === 'window'
  if (toolDefs[key].group !== 'nav') resetZoom()
}

/* ══ 标注 / 测量数据模型 ══ */
/** annotations: [{ type, points:[{x,y}], rect/ellipse, result:{text, value, unit}, seriesKey }] */
const annotations = ref([])
const selectedAnn = ref(-1)
/** 正在绘制的临时图元（draft 用普通变量，绘图时同步到 draftAnn 供模板预览） */
let draft = null
const draftAnn = ref(null)

function annIcon(type) {
  return (toolDefs[type] && toolDefs[type].icon) || 'fa-solid fa-ruler'
}
function polylinePts(a) {
  return a.points.map(p => `${p.x},${p.y}`).join(' ')
}

/** 坐标换算：渲染尺寸 → 原始像素尺寸 */
function canvasPoint(e) {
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
function spacing() {
  const raw = hasRaw.value ? activeView.value.raw : null
  return (raw && raw.pixelSpacing) || [1, 1]
}
function mmOf(a, b) {
  const ps = spacing()
  const dx = (b.x - a.x) * ps[1]
  const dy = (b.y - a.y) * ps[0]
  return Math.round(Math.sqrt(dx * dx + dy * dy) * 10) / 10
}
function lengthText(a, b) {
  const mm = mmOf(a, b)
  return measureUnit.value === 'mm' ? `${mm} mm` : `${Math.round(Math.hypot(b.x - a.x, b.y - a.y))} px`
}

/** 取当前帧某点 HU（探针） */
function huAt(p) {
  if (!currentPixels) return null
  const { width: w } = rawMeta.value
  const x = Math.max(0, Math.min(w - 1, Math.round(p.x)))
  const y = Math.max(0, Math.min(rawMeta.value.height - 1, Math.round(p.y)))
  const idx = y * w + x
  return idx < currentPixels.length ? currentPixels[idx] : null
}

/** ROI 统计：遍历区域内像素，输出面积 / 均值 / 最值 / 标准差 */
function roiStats(inside) {
  if (!currentPixels) return null
  const { width: w, height: h } = rawMeta.value
  const ps = spacing()
  let sum = 0, sumSq = 0, n = 0, min = Infinity, max = -Infinity
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!inside(x, y)) continue
      const v = currentPixels[y * w + x]
      sum += v; sumSq += v * v; n++
      if (v < min) min = v
      if (v > max) max = v
    }
  }
  if (!n) return null
  const mean = Math.round(sum / n)
  const variance = Math.max(0, sumSq / n - (mean * mean))
  const sd = Math.round(Math.sqrt(variance))
  const areaMm = Math.round(n * ps[0] * ps[1] * 10) / 10
  return { area: areaMm, mean, min, max, sd, n, areaUnit: measureUnit.value === 'mm' ? 'mm²' : 'px²' }
}

function pushAnnotation(ann) {
  ann.seriesKey = activeView.value.key
  annotations.value.push(ann)
  selectedAnn.value = annotations.value.length - 1
}
function syncDraft() { draftAnn.value = draft ? { ...draft, points: draft.points.map(p => ({ ...p })) } : null }
/** 箭头末端三角：由起笔点到落笔点方向算翼尖坐标 */
function arrowHead(from, to) {
  const ang = Math.atan2(to.y - from.y, to.x - from.x)
  const size = 10
  const p1 = `${to.x},${to.y}`
  const p2 = `${to.x - size * Math.cos(ang - 0.45)},${to.y - size * Math.sin(ang - 0.45)}`
  const p3 = `${to.x - size * Math.cos(ang + 0.45)},${to.y - size * Math.sin(ang + 0.45)}`
  return `${p1} ${p2} ${p3}`
}
function removeAnnotation(i) {
  annotations.value.splice(i, 1)
  selectedAnn.value = -1
}
function clearAnnotations() {
  annotations.value = []
  selectedAnn.value = -1
  draft = null
  syncDraft()
}

/** 角度：三点向量夹角（顶点在 points[0]） */
function angleOf(a, b, c) {
  const v1 = [b.x - a.x, b.y - a.y]
  const v2 = [c.x - a.x, c.y - a.y]
  const d1 = Math.hypot(v1[0], v1[1]), d2 = Math.hypot(v2[0], v2[1])
  if (!d1 || !d2) return 0
  const cos = Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / (d1 * d2)))
  return Math.round(Math.acos(cos) * 180 / Math.PI)
}

/* ══ 鼠标交互：按当前工具分发 ══ */
function onCanvasDown(e) {
  dragMoved.value = false
  if (e.button === 2) { startWindowDrag(e); return }
  if (e.button !== 0) return

  // 调窗（右键已在上面；左键选了调窗工具）
  if (activeTool.value === 'window' && canWindow.value) { startWindowDrag(e); return }

  const p = canvasPoint(e)
  if (!p) return

  switch (activeTool.value) {
    case 'zoom':
      panFrom.value = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y }
      break
    case 'length':
      draft = { type: 'length', points: [p, p] }
      syncDraft()
      break
    case 'angle': {
      // 三点：首次点顶点，第二次点边1端点，第三次点边2端点成图
      if (!draft || draft.type !== 'angle') { draft = { type: 'angle', points: [p] } }
      else if (draft.points.length === 1) { draft.points.push(p) }
      else {
        draft.points.push(p)
        const deg = angleOf(draft.points[0], draft.points[1], draft.points[2])
        draft.result = { text: `${deg}°` }
        pushAnnotation(draft)
        draft = null
      }
      syncDraft()
      break
    }
    case 'probe': {
      const hu = huAt(p)
      const u = valueUnit()
      pushAnnotation({ type: 'probe', points: [p], result: { text: hu == null ? '—' : (u ? `${hu} ${u}` : `${hu}`), value: hu } })
      break
    }
    case 'rectRoi':
      draft = { type: 'rectRoi', points: [p, p] }
      syncDraft()
      break
    case 'ellipseRoi':
      draft = { type: 'ellipseRoi', points: [p, p] }
      syncDraft()
      break
    case 'polyline':
      if (!draft || draft.type !== 'polyline') draft = { type: 'polyline', points: [p] }
      draft.points.push(p)
      syncDraft()
      break
    case 'arrow': {
      // 点击两点：首点起笔，次点落笔成图
      if (!draft || draft.type !== 'arrow') { draft = { type: 'arrow', points: [p, p] } }
      else {
        draft.points[1] = p
        const seg = Math.hypot(draft.points[1].x - draft.points[0].x, draft.points[1].y - draft.points[0].y)
        if (seg > 2) pushAnnotation(draft)
        draft = null
      }
      syncDraft()
      break
    }
    case 'text': {
      const text = window.prompt('输入标注文字：', '') || '标注'
      if (text) pushAnnotation({ type: 'text', points: [p], result: { text } })
      break
    }
  }
}

function onCanvasMove(e) {
  if (activeTool.value === 'magnify') { moveMagnifier(e); return }
  if (windowDrag.value) { moveWindowDrag(e); return }
  if (panFrom.value) {
    const dx = e.clientX - panFrom.value.x
    const dy = e.clientY - panFrom.value.y
    if (Math.abs(dx) + Math.abs(dy) > 3) dragMoved.value = true
    pan.x = panFrom.value.px + dx
    pan.y = panFrom.value.py + dy
    return
  }
  if (!draft) return
  const p = canvasPoint(e)
  if (!p) return

  if (draft.type === 'length') {
    draft.points[1] = p
    draft.result = { text: lengthText(draft.points[0], p) }
  } else if (draft.type === 'rectRoi' || draft.type === 'ellipseRoi') {
    draft.points[1] = p
  } else if (draft.type === 'arrow') {
    draft.points[1] = p
  }
  syncDraft()
}

function onCanvasUp() {
  if (windowDrag.value) { windowDrag.value = null; return }
  panFrom.value = null
  if (!draft) return

  const d = draft
  if (d.type === 'length') {
    if (mmOf(d.points[0], d.points[1]) > 0.1) pushAnnotation(d)
    draft = null
  } else if (d.type === 'rectRoi' || d.type === 'ellipseRoi') {
    const a = d.points[0], b = d.points[1]
    const x1 = Math.min(a.x, b.x), y1 = Math.min(a.y, b.y)
    const x2 = Math.max(a.x, b.x), y2 = Math.max(a.y, b.y)
    const inside = d.type === 'rectRoi'
      ? (x, y) => x >= x1 && x <= x2 && y >= y1 && y <= y2
      : (x, y) => {
          const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, rx = (x2 - x1) / 2, ry = (y2 - y1) / 2
          if (rx <= 0 || ry <= 0) return false
          return ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1
        }
    const stats = roiStats(inside)
    const u = valueUnit()
    if (d.type === 'rectRoi') {
      d.rect = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }
    } else {
      d.ellipse = { cx: (x1 + x2) / 2, cy: (y1 + y2) / 2, rx: (x2 - x1) / 2, ry: (y2 - y1) / 2 }
    }
    d.result = stats
      ? { text: `${stats.area} ${stats.areaUnit} · 均值 ${stats.mean}${u ? ' ' + u : ''}`, stats }
      : { text: 'ROI 无有效像素' }
    pushAnnotation(d)
    draft = null
  }
  // 角度、折线不进此分支，草稿保留到下一次点击 / 双击结束
  syncDraft()
}

/** 双击结束折线 */
function onCanvasDblClick() {
  if (draft && draft.type === 'polyline' && draft.points.length > 1) {
    const pts = draft.points
    let total = 0
    for (let i = 1; i < pts.length; i++) total += mmOf(pts[i - 1], pts[i])
    const text = measureUnit.value === 'mm' ? `${Math.round(total * 10) / 10} mm` : `${Math.round(total)} px`
    draft.result = { text }
    pushAnnotation(draft)
    draft = null
  }
  syncDraft()
}

/* ══ 调窗拖动 ══ */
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
    pan.x *= k; pan.y *= k
    zoom.value = next
    return
  }
  onWheel(activeIndex.value, e)
}

function resetView() {
  Object.keys(windowOverride).forEach(k => delete windowOverride[k])
  rawUnsupported.value = false
  layer[activeView.value && activeView.value.key] = 1
  clearAnnotations()
  resetZoom()
}

/* ══ 全屏 ══ */
const isFullscreen = ref(false)
function toggleFullscreen() {
  isFullscreen.value = !isFullscreen.value
  magnify.visible = false
}
function toggleWindowing() {
  if (!canWindow.value) return
  windowing.value = !windowing.value
  if (windowing.value) { activeTool.value = 'window'; zooming.value = false }
  else { activeTool.value = 'zoom'; zooming.value = true }
}
function onKeydownEsc(e) {
  if (e.key === 'Escape' && isFullscreen.value) isFullscreen.value = false
}

/** 演示占位图视觉 */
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
watch(() => props.sample && props.sample.id, () => {
  Object.keys(layer).forEach(k => delete layer[k])
  activeIndex.value = 0
  rawCache.clear()
  clearAnnotations()
  resetZoom()
  zooming.value = false
  windowing.value = false
  windowDrag.value = null
  magnify.visible = false
  activeTool.value = 'zoom'
  ensureLayers()
  startBackgroundPreload()
})

let preloadRunToken = 0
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
  clearAnnotations()
  magnify.visible = false
  refreshRaw()
  prefetchAdjacentFrames()
}, { immediate: true, flush: 'post' })
watch(activeIndex, () => startBackgroundPreload())

onMounted(() => {
  startBackgroundPreload()
  window.addEventListener('keydown', onKeydownEsc)
})
onBeforeUnmount(() => {
  preloadRunToken++
  window.removeEventListener('keydown', onKeydownEsc)
})
</script>

<style scoped>
/* ══ PACS 式阅片工具 ══ */
.rwb-pacs { display: flex; flex-direction: column; background: #0b0d10; }
.rwb-pacs.is-fullscreen { position: fixed; inset: 0; z-index: 9999; background: #0b0d10; }

/* 顶部工具条 */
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

/* 主体：序列栏 | 影像区 | 工具盒 */
.rwb-body { display: flex; min-height: 0; }

.rwb-rail {
  flex-shrink: 0; width: 176px; background: #10141a; border-right: 1px solid #232931;
  overflow-y: auto; max-height: 460px;
}
.rwb-rail-head {
  display: flex; align-items: center; gap: 6px; padding: 8px 10px;
  font-size: 11px; color: #6b7280; border-bottom: 1px solid #1c2229;
}
.rwb-rail-n { font-size: 10px; color: #9ca3af; background: #1c2229; border-radius: 7px; padding: 1px 6px; }
.rwb-rail-item {
  display: flex; align-items: center; gap: 9px; width: 100%; text-align: left; font-family: inherit;
  padding: 8px 10px; background: none; border: none; border-left: 2px solid transparent; cursor: pointer; transition: background .12s;
}
.rwb-rail-item:hover { background: #161c23; }
.rwb-rail-item.active { background: #1b2530; border-left-color: var(--primary); }
.rwb-thumb {
  flex-shrink: 0; width: 40px; height: 40px; border-radius: 4px; overflow: hidden;
  background: #05070a; display: flex; align-items: center; justify-content: center; color: #3a444f;
}
.rwb-thumb img { width: 100%; height: 100%; object-fit: contain; }
.rwb-meta { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.rwb-name { font-size: 12.5px; font-weight: 600; color: #e5e7eb; }
.rwb-rail-item.active .rwb-name { color: #fff; }
.rwb-sub { font-size: 10.5px; color: #6b7280; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.rwb-viewport { flex: 1; min-width: 0; display: flex; flex-direction: column; }

.rwb-canvas {
  position: relative; flex: 1; min-height: 300px; background: #000; overflow: hidden;
  display: flex; align-items: center; justify-content: center; outline: none; cursor: crosshair;
}
.rwb-canvas.is-zoom { cursor: grab; }
.rwb-canvas.is-zoom:active { cursor: grabbing; }
.rwb-canvas.is-window { cursor: crosshair; }
.rwb-canvas.is-magnify { cursor: none; }
.rwb-rawfallback {
  position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
  z-index: 3; max-width: 300px; text-align: center;
  display: flex; flex-direction: column; align-items: center; gap: 8px;
  padding: 14px 18px; border-radius: 8px;
  background: rgba(15, 23, 42, 0.86); color: #fcd34d; font-size: 12px; line-height: 1.6;
}
.rwb-rawfallback i { font-size: 18px; }
.rwb-stage { position: relative; transform-origin: center center; will-change: transform; max-width: 100%; }
.rwb-pixel { max-width: 100%; max-height: 460px; object-fit: contain; display: block; -webkit-user-drag: none; user-select: none; }

/* 四角叠加信息 */
.rwb-ov {
  position: absolute; font-size: 11px; line-height: 1.55; color: #d1d5db;
  text-shadow: 0 1px 2px rgba(0, 0, 0, .9); pointer-events: none; max-width: 42%;
}
.rwb-ov-strong { font-weight: 700; color: #fff; }
.rwb-ov-tl { top: 8px; left: 10px; }
.rwb-ov-tr { top: 8px; right: 10px; text-align: right; }
.rwb-ov-bl { bottom: 8px; left: 10px; }
.rwb-ov-br { bottom: 8px; right: 10px; text-align: right; }

/* 测量标注层 */
.rwb-measure { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.rwb-measure line, .rwb-measure polyline, .rwb-measure rect, .rwb-measure ellipse {
  stroke: #22d3ee; stroke-width: 2; fill: none; vector-effect: non-scaling-stroke;
}
.rwb-measure ellipse, .rwb-measure rect { stroke-dasharray: 5 3; }
.rwb-measure text { fill: #22d3ee; font-size: 16px; font-weight: 700; paint-order: stroke; stroke: #000; stroke-width: 3px; }
.rwb-probe-dot { fill: #22d3ee; }

/* 放大镜浮窗 */
.rwb-magnify {
  position: absolute; width: 180px; height: 180px; z-index: 6;
  border: 2px solid #22d3ee; border-radius: 8px; overflow: hidden;
  background: #000; box-shadow: 0 6px 24px rgba(0, 0, 0, .6); pointer-events: none;
}
.rwb-magnify canvas { width: 100%; height: 100%; }

/* 右侧竖排工具盒 */
.rwb-toolbox {
  flex-shrink: 0; width: 54px; background: #10141a; border-left: 1px solid #232931;
  display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 8px 0;
}
.rwb-tb {
  width: 40px; height: 40px; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 2px; font-family: inherit; font-size: 10px; color: #c7ccd4; background: #1c2229;
  border: 1px solid #2a313a; border-radius: 6px; cursor: pointer; line-height: 1; transition: all .12s;
}
.rwb-tb i { font-size: 15px; }
.rwb-tb:hover:not(.disabled) { background: #232b34; color: #fff; }
.rwb-tb.active { background: var(--primary); border-color: var(--primary); color: #fff; }
.rwb-tb.disabled { opacity: .38; cursor: not-allowed; }
.rwb-tb-label { font-size: 9px; }
.rwb-tb-sep { width: 26px; height: 1px; background: #2a313a; margin: 5px 0; }

/* 演示占位 */
.rwb-demo { position: absolute; inset: 0; overflow: hidden; background: radial-gradient(circle at 50% 45%, #1b2733, #05070a 70%); }
.rwb-demo-scan { position: absolute; left: 0; right: 0; height: 2px; background: linear-gradient(90deg, transparent, #38bdf8, transparent); animation: rwb-scan 3.4s linear infinite; }
.rwb-demo-mark { position: absolute; top: 42%; left: 56%; width: 26px; height: 26px; border-radius: 50%; border: 2px solid #38bdf8; box-shadow: 0 0 12px #38bdf8; }
@keyframes rwb-scan { 0% { top: 8%; } 100% { top: 92%; } }
.rwb-demo-tag { position: absolute; bottom: 46px; left: 50%; transform: translateX(-50%); font-size: 10.5px; color: #6b7280; background: rgba(0,0,0,.55); padding: 2px 8px; border-radius: 8px; }

/* 底部结果条 + 层面条 */
.rwb-slice {
  display: flex; align-items: center; gap: 10px; padding: 7px 14px;
  background: #14181d; border-top: 1px solid #232931;
}
.rwb-mres-list { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.rwb-mres {
  display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: #22d3ee;
  background: #0e2f36; border: 1px solid #155e6b; border-radius: 6px; padding: 2px 6px 2px 9px;
}
.rwb-mres.active { background: #155e6b; }
.rwb-mres b { font-size: 13px; }
.rwb-mres-x { background: none; border: none; color: #67e8f9; cursor: pointer; padding: 0 2px; font-size: 11px; }
.rwb-mres-x:hover { color: #fff; }
.rwb-mres-clear {
  display: inline-flex; align-items: center; gap: 4px; font-family: inherit; font-size: 11px; color: #c7ccd4;
  background: #1c2229; border: 1px solid #2a313a; border-radius: 6px; padding: 3px 8px; cursor: pointer;
}
.rwb-mres-mute { font-size: 11px; color: #4b5563; }
.rwb-slice-no { font-size: 11px; color: #9ca3af; min-width: 34px; text-align: center; font-variant-numeric: tabular-nums; }
.rwb-slice-range { flex: 1; accent-color: var(--primary); cursor: pointer; }
.rwb-slice-range:disabled { opacity: .4; cursor: default; }

.rwb-note { padding: 6px 14px; font-size: 11px; color: #9ca3af; background: #14181d; border-top: 1px solid #232931; text-align: center; }

/* 全屏：序列栏 / 工具盒保留竖排，画面铺满 */
.rwb-pacs.is-fullscreen .rwb-canvas { min-height: 0; }
.rwb-pacs.is-fullscreen .rwb-pixel { max-height: calc(100vh - 120px); }
.rwb-pacs.is-fullscreen .rwb-rail { max-height: none; height: calc(100vh - 120px); }
</style>

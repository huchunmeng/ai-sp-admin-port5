<template>
  <div v-if="activity" class="cp-page" :class="{ 'is-embedded': embedded }">
    <div v-if="!embedded" class="cp-top card">
      <div class="cp-top-left">
        <button class="btn" @click="exitPresent"><i class="fa-solid fa-arrow-left"></i> 返回课堂管理</button>
        <div class="cp-heading">
          <div class="cp-kicker"><i class="fa-solid fa-chalkboard-user"></i> 投屏示教</div>
          <div class="cp-title-row">
            <h1>{{ activity.title }}</h1>
            <span class="badge" :class="activity.status === 'ongoing' ? 'badge-success' : activity.status === 'ended' ? '' : 'badge-warning'">{{ ACTIVITY_STATUS_TEXT[activity.status] }}</span>
          </div>
        </div>
      </div>
      <div class="cp-top-right">
        <div class="cp-section-picker">
          <span class="cp-picker-label"><i class="fa-solid fa-image"></i> 当前影像题目</span>
          <select class="select" :value="activity.reportSampleId" @change="switchSample($event.target.value)">
            <option v-for="s in boundSamples" :key="s.id" :value="s.id">{{ s.title }}（{{ s.id }}）</option>
          </select>
        </div>
        <div class="cp-section-picker">
          <span class="cp-picker-label"><i class="fa-solid fa-layer-group"></i> 示教小节</span>
          <select class="select" v-model="teachSectionId">
            <option v-for="(sec, i) in orderedSections" :key="sec.id" :value="sec.id">{{ i + 1 }}. {{ sec.title }}（{{ SECTION_STATUS_TEXT[sec.status] }}）</option>
          </select>
        </div>
        <button class="btn" @click="toggleFullscreen"><i class="fa-solid fa-expand"></i> {{ isFullscreen ? '退出全屏' : '全屏显示' }}</button>
        <button class="btn btn-primary" @click="exitPresent"><i class="fa-solid fa-right-from-bracket"></i> 退出投屏</button>
      </div>
    </div>

    <div v-if="embedded" class="cp-embed-top card">
      <div class="cp-embed-picker">
        <span class="cp-kicker"><i class="fa-solid fa-chalkboard-user"></i> 投屏示教</span>
        <div class="cp-section-picker">
          <span class="cp-picker-label"><i class="fa-solid fa-image"></i> 当前影像题目</span>
          <select class="select" :value="activity.reportSampleId" @change="switchSample($event.target.value)">
            <option v-for="s in boundSamples" :key="s.id" :value="s.id">{{ s.title }}（{{ s.id }}）</option>
          </select>
        </div>
        <div class="cp-section-picker">
          <span class="cp-picker-label"><i class="fa-solid fa-layer-group"></i> 示教小节</span>
          <select class="select" v-model="teachSectionId">
            <option v-for="(sec, i) in orderedSections" :key="sec.id" :value="sec.id">{{ i + 1 }}. {{ sec.title }}（{{ SECTION_STATUS_TEXT[sec.status] }}）</option>
          </select>
        </div>
      </div>
      <button class="btn btn-primary" @click="openPresentation"><i class="fa-solid fa-up-right-from-square"></i> 全屏投屏</button>
    </div>

    <div v-if="!embedded" class="cp-context card">
      <div class="cp-context-left">
        <span><i class="fa-solid fa-users"></i> {{ activity.students.length }} 名参课学员</span>
        <span><i class="fa-solid fa-image"></i> {{ sample ? sample.title : (activity.reportTitle || '未绑定影像报告题目') }}</span>
        <span v-if="openSection" class="cp-open"><i class="fa-solid fa-lock-open"></i> 当前开放：{{ openSection.title }}</span>
        <span v-else-if="nextSection" class="cp-next"><i class="fa-regular fa-clock"></i> 下一小节：{{ nextSection.title }}</span>
      </div>
      <div class="cp-context-tip"><i class="fa-solid fa-circle-info"></i> 示教内容仅在教师端展示，不改变学员端作答状态</div>
    </div>

    <div class="cp-layout">
      <main class="cp-main">
        <ImagePanel v-if="sample" :sample="sample" />
        <div v-else class="card cp-empty">未找到本课堂绑定的影像报告题目，请先到课堂编辑页绑定影像报告题目。</div>

        <section class="card cp-teach">
          <div class="cp-teach-head">
            <div>
              <div class="cp-teach-kicker"><i class="fa-solid fa-graduation-cap"></i> 示教讲解</div>
              <div class="cp-teach-sub">按课堂节奏控制答案呈现顺序，先让学生读片，再展开解读。</div>
            </div>
            <div class="cp-tabs">
              <button :class="{ active: teachTab === 'read' }" @click="teachTab = 'read'"><i class="fa-solid fa-eye"></i> 读片与解读</button>
              <button :class="{ active: teachTab === 'questions' }" @click="teachTab = 'questions'"><i class="fa-solid fa-list-check"></i> 题目答案与解析 <span>{{ teachQuestions.length }}</span></button>
            </div>
          </div>

          <template v-if="teachTab === 'read'">
            <div class="cp-reveal-tools">
              <span><i class="fa-solid fa-lightbulb"></i> 建议顺序：检查方法 → 影像所见 → 诊断意见</span>
              <div>
                <button class="btn btn-sm" @click="hideAllSteps"><i class="fa-solid fa-eye-slash"></i> 全部收起</button>
                <button class="btn btn-sm btn-primary" @click="revealAllSteps"><i class="fa-solid fa-eye"></i> 展开全部</button>
              </div>
            </div>
            <div v-for="step in teachSteps" :key="step.key" class="cp-step" :class="{ revealed: revealedSteps[step.key] }">
              <div class="cp-step-head">
                <div class="cp-step-heading">
                  <span class="cp-step-no">{{ step.no }}</span>
                  <div>
                    <div class="cp-step-title">{{ step.label }}</div>
                    <div class="cp-step-tag">{{ step.tag }}</div>
                  </div>
                </div>
                <button class="btn btn-sm" :class="{ 'btn-primary': !revealedSteps[step.key] }" @click="revealedSteps[step.key] = !revealedSteps[step.key]">
                  <i class="fa-solid" :class="revealedSteps[step.key] ? 'fa-eye-slash' : 'fa-eye'"></i>
                  {{ revealedSteps[step.key] ? '收起讲解' : '显示讲解' }}
                </button>
              </div>
              <div v-if="revealedSteps[step.key]" class="cp-step-body">{{ step.content }}</div>
              <div v-else class="cp-step-hidden">讲解尚未展开 · 教师可按示教节奏点击「显示讲解」</div>
            </div>
          </template>

          <template v-else>
            <div class="cp-reveal-tools">
              <span><i class="fa-solid fa-list-check"></i> {{ selectedTeachSection?.title || '未选择小节' }} · {{ teachQuestions.length }} 题</span>
              <div>
                <button class="btn btn-sm" @click="hideAllQuestionAnswers"><i class="fa-solid fa-eye-slash"></i> 全部隐藏</button>
                <button class="btn btn-sm btn-primary" @click="revealAllQuestionAnswers"><i class="fa-solid fa-eye"></i> 显示本节全部答案</button>
              </div>
            </div>
            <div v-if="!teachQuestions.length" class="cp-empty cp-empty-small">当前示教小节暂无题目。</div>
            <div v-for="(q, qi) in teachQuestions" :key="q.id" class="cp-question">
              <div class="cp-q-head">
                <span class="cp-q-no">{{ qi + 1 }}</span>
                <span class="cp-q-type">{{ QUESTION_TYPE_MAP[q.type]?.label }}</span>
                <span class="cp-q-kp"><i class="fa-solid fa-tag"></i> {{ q.knowledgePoint }}</span>
                <span class="cp-q-score">{{ q.score }} 分</span>
                <button class="btn btn-sm cp-q-toggle" :class="{ 'btn-primary': !revealedQuestions[q.id] }" @click="revealedQuestions[q.id] = !revealedQuestions[q.id]">
                  <i class="fa-solid" :class="revealedQuestions[q.id] ? 'fa-eye-slash' : 'fa-eye'"></i> {{ revealedQuestions[q.id] ? '收起答案' : '显示答案' }}
                </button>
              </div>
              <div class="cp-q-stem">{{ q.stem }}</div>
              <div v-if="q.options?.length" class="cp-q-options">
                <div v-for="opt in q.options" :key="opt.key" class="cp-q-option" :class="{ correct: revealedQuestions[q.id] && isCorrectOption(q, opt.key) }">
                  <span class="cp-q-option-key">{{ opt.key }}</span>
                  <span>{{ opt.text }}</span>
                  <i v-if="revealedQuestions[q.id] && isCorrectOption(q, opt.key)" class="fa-solid fa-circle-check"></i>
                </div>
              </div>
              <div v-if="revealedQuestions[q.id]" class="cp-q-reveal">
                <div class="cp-q-answer-label"><i class="fa-solid fa-book-open"></i> 参考答案</div>
                <div class="cp-q-answer-text">{{ correctAnswerText(q) }}</div>
                <div v-if="q.analysis" class="cp-q-analysis"><b>解析</b><span>{{ q.analysis }}</span></div>
              </div>
            </div>
          </template>
        </section>
      </main>

      <aside class="cp-aside">
        <CompanionPanel
          :messages="chat"
          :loading="chatLoading"
          title="AI教学助手"
          :opening-text="teacherOpening"
          :quick-questions="teacherQuickQuestions"
          placeholder="向 AI 教学助手提问…（Enter 发送）"
          @ask="onAsk"
        />
      </aside>
    </div>
  </div>
  <div v-else class="cp-page"><div class="card cp-empty">加载课堂教学…</div></div>
</template>

<script setup>
import { ref, reactive, computed, watch, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { toast } from '@ai-sp/shared'
import { ImagePanel, sendLlm } from '@ai-sp/shared/imaging-ui'
import { getImagingSample, buildOfflineTeacherReply } from '@ai-sp/shared/imaging'
import CompanionPanel from '../../../../training/src/views/report-writing/components/CompanionPanel.vue'
import {
  ACTIVITY_STATUS_TEXT, SECTION_STATUS_TEXT, QUESTION_TYPE_MAP,
  loadClassroomState, saveClassroomState, activityOf, sortedSections, sectionQuestions, nextPendingSection,
  correctAnswerText, formatDateTime
} from '@ai-sp/shared/classroom'

const route = useRoute()
const router = useRouter()
defineProps({ embedded: { type: Boolean, default: false } })
const state = ref(null)
const teachTab = ref('read')
const teachSectionId = ref('')
const revealedSteps = reactive({ technique: false, findings: false, impression: false })
const revealedQuestions = reactive({})
const chat = ref([])
const chatLoading = ref(false)
const isFullscreen = ref(false)
let timer = null

const teacherOpening = '我是课堂教学 AI 助手，可依据本病例的参考报告与题目解析，辅助教师投屏示教、读片讲解和课堂答疑。'
const teacherQuickQuestions = [
  '请解读本例的主要影像学征象',
  '本例诊断依据与鉴别诊断要点是什么？',
  '请示范如何书面表达本例的诊断意见'
]

async function refresh() {
  try { state.value = await loadClassroomState({ force: true }) } catch { /* poll */ }
}
onMounted(() => {
  refresh()
  timer = setInterval(refresh, 2500)
  document.addEventListener('fullscreenchange', onFullscreenChange)
})
onUnmounted(() => {
  if (timer) clearInterval(timer)
  document.removeEventListener('fullscreenchange', onFullscreenChange)
})
function onFullscreenChange() { isFullscreen.value = !!document.fullscreenElement }

const activity = computed(() => state.value ? activityOf(state.value, route.params.id) : null)
const orderedSections = computed(() => activity.value ? sortedSections(activity.value) : [])
const openSection = computed(() => orderedSections.value.find(s => s.status === 'open') || null)
const nextSection = computed(() => nextPendingSection(activity.value))
const sample = computed(() => activity.value?.reportSampleId ? getImagingSample(activity.value.reportSampleId) : null)
const boundSamples = computed(() => {
  const a = activity.value
  if (!a) return []
  const ids = Array.isArray(a.reportSampleIds) ? a.reportSampleIds : (a.reportSampleId ? [a.reportSampleId] : [])
  return ids.map(id => getImagingSample(id)).filter(Boolean)
})
const selectedTeachSection = computed(() => orderedSections.value.find(s => s.id === teachSectionId.value) || null)
const teachQuestions = computed(() => activity.value && selectedTeachSection.value ? sectionQuestions(activity.value, selectedTeachSection.value) : [])
const teachSteps = computed(() => {
  const g = sample.value?.goldStandard || {}
  return [
    { key: 'technique', no: '01', tag: '检查方法', label: '检查方法与图象信息', content: g.technique || '尚未录入该病例的检查方法。' },
    { key: 'findings', no: '02', tag: '读片', label: '影像所见 · 读片示教', content: g.findings || '尚未录入该病例的标准影像所见。' },
    { key: 'impression', no: '03', tag: '解读', label: '诊断意见 · 解读示教', content: g.impression || '尚未录入该病例的诊断意见。' }
  ]
})

function cancelPendingDefault() {
  if (activity.value && !orderedSections.value.some(s => s.id === teachSectionId.value)) {
    const list = orderedSections.value
    teachSectionId.value = (list.find(s => s.status === 'open') || [...list].reverse().find(s => s.status !== 'pending') || list[0])?.id || ''
  }
}
watch(() => activity.value?.id, cancelPendingDefault, { immediate: true })
watch(teachSectionId, () => { for (const k of Object.keys(revealedQuestions)) delete revealedQuestions[k] })
watch(() => sample.value?.id, (id, old) => {
  if (old && id !== old) {
    Object.keys(revealedSteps).forEach(k => { revealedSteps[k] = false })
    for (const k of Object.keys(revealedQuestions)) delete revealedQuestions[k]
    teachTab.value = 'read'
    cancelPendingDefault()
  }
  // 新浏览器/静态托管没有历史对话时，预置一条基于当前病例参考答案的示教示例。
  if (id && !chat.value.length && sample.value) {
    const demoQuestion = teacherQuickQuestions[0]
    chat.value = [
      { role: 'user', text: demoQuestion },
      { role: 'ai', text: buildOfflineTeacherReply(demoQuestion, sample.value) }
    ]
  }
})

function revealAllSteps() { Object.keys(revealedSteps).forEach(k => { revealedSteps[k] = true }) }
function hideAllSteps() { Object.keys(revealedSteps).forEach(k => { revealedSteps[k] = false }) }
function revealAllQuestionAnswers() { teachQuestions.value.forEach(q => { revealedQuestions[q.id] = true }) }
function hideAllQuestionAnswers() { teachQuestions.value.forEach(q => { delete revealedQuestions[q.id] }) }
function isCorrectOption(q, key) {
  return Array.isArray(q.answer) ? q.answer.map(String).includes(String(key)) : String(q.answer) === String(key)
}

function exitPresent() { router.push({ name: 'classroomMonitor', params: { id: route.params.id } }) }
function openPresentation() { router.push({ name: 'classroomPresent', params: { id: route.params.id } }) }
async function switchSample(sampleId) {
  if (!sampleId || !activity.value || activity.value.reportSampleId === sampleId) return
  try {
    const fresh = await loadClassroomState({ force: true })
    const a = activityOf(fresh, route.params.id)
    if (!a) return
    const ids = Array.isArray(a.reportSampleIds) ? a.reportSampleIds : (a.reportSampleId ? [a.reportSampleId] : [])
    if (!ids.includes(sampleId)) return
    a.reportSampleId = sampleId
    a.reportTitle = getImagingSample(sampleId)?.title || ''
    a.updatedAt = formatDateTime()
    await saveClassroomState(fresh)
    state.value = fresh
    toast.show('已切换当前影像题目：' + a.reportTitle, 'success')
  } catch (e) {
    toast.show('切换影像题目失败：' + (e?.message || ''), 'error')
  }
}
async function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen()
    else await document.exitFullscreen()
  } catch { toast.show('无法进入全屏，可使用浏览器 F11 进行投屏', 'warning') }
}

function teacherContext() {
  const s = sample.value
  if (!s) return ''
  const g = s.goldStandard || {}
  const qs = teachQuestions.value.map((q, i) => `${i + 1}. ${q.stem}\n答案：${correctAnswerText(q)}\n解析：${q.analysis || '—'}`).join('\n')
  return [
    `【病例】${s.title || s.id}（${s.bodyPart || ''} · ${s.modality || ''}）`,
    `【患者病史】${s.history || '—'}`,
    `【参考报告】\n检查方法：${g.technique || '—'}\n影像所见：${g.findings || '—'}\n诊断意见：${g.impression || '—'}`,
    qs ? `【当前示教小节题目、参考答案及解析】\n${qs}` : ''
  ].filter(Boolean).join('\n')
}

async function onAsk(question) {
  const q = String(question || '').trim()
  if (!q || chatLoading.value) return
  if (!sample.value) { toast.show('未找到本课堂绑定的影像报告题目，暂时无法使用 AI 教学助手', 'warning'); return }
  chat.value.push({ role: 'user', text: q })
  chatLoading.value = true
  try {
    const system = [
      '你是医学影像科课堂教学的「AI教学助手」，正在辅助教师进行投屏示教。',
      '请依据下面给出的病例参考报告、参考答案与解析，进行准确、结构清晰、适合本科课堂讲解的回答。',
      '可以使用专业术语并解释关键概念；不要编造未提供的病史或影像征象；信息不足时请明确指出。',
      '回答以分点短句为主，控制在 400 字以内。'
    ].join('\n')
    const history = chat.value.slice(-7, -1).map(m => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.text }))
    const messages = [...history, { role: 'user', content: teacherContext() + '\n\n【教师提问】' + q }]
    const res = await sendLlm(messages, system, { temperature: 0.35, maxTokens: 600, timeout: 45000 })
    // 静态托管/模型不可用时，用当前病例参考答案生成离线演示回答，保证投屏示教可用。
    const content = res.ok ? String(res.content || '').trim() : ''
    chat.value.push({ role: 'ai', text: content || buildOfflineTeacherReply(q, sample.value) })
  } catch {
    chat.value.push({ role: 'ai', text: buildOfflineTeacherReply(q, sample.value) })
  } finally { chatLoading.value = false }
}
</script>

<style scoped>
.cp-page { min-height: 100vh; box-sizing: border-box; padding: 14px 22px 22px; background: #f5f7fb; }
.cp-page.is-embedded { min-height: 0; padding: 0; background: transparent; }
.cp-embed-top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 14px; padding: 10px 16px; }
.cp-embed-picker { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 18px; min-width: 0; }
.cp-embed-picker .cp-kicker { margin-bottom: 0; font-size: 12px; font-weight: 600; white-space: nowrap; }
.cp-embed-top .cp-section-picker .select { width: 300px; }
.cp-embed-top .btn i { margin-right: 4px; }
.cp-top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 16px; padding: 10px 16px; }
.cp-top-left { display: flex; align-items: center; gap: 12px; min-width: 0; }
.cp-heading { min-width: 0; }
.cp-kicker { font-size: 11px; color: #2563eb; margin-bottom: 2px; letter-spacing: .4px; }
.cp-kicker i { margin-right: 4px; }
.cp-title-row { display: flex; align-items: center; gap: 9px; }
.cp-title-row h1 { margin: 0; font-size: 20px; font-weight: 650; color: #1f2937; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 620px; }
.cp-top-right { display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: 8px; flex-shrink: 0; }
.cp-section-picker { display: flex; align-items: center; gap: 7px; }
.cp-picker-label { font-size: 12px; color: #64748b; white-space: nowrap; }
.cp-picker-label i { margin-right: 3px; }
.cp-section-picker .select { width: 290px; }
.cp-top-right .btn i { margin-right: 4px; }
.cp-context { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 8px 16px; margin-top: 10px; border-radius: 8px; background: #fff; box-shadow: var(--card-shadow); font-size: 12px; color: #64748b; }
.cp-context-left { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 20px; }
.cp-context-left i { margin-right: 4px; color: #94a3b8; }
.cp-open { color: #15803d; } .cp-next { color: #b45309; }
.cp-context-tip { font-size: 11px; color: #94a3b8; white-space: nowrap; }
.cp-context-tip i { margin-right: 4px; color: #60a5fa; }
.cp-layout { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 16px; align-items: start; margin-top: 14px; }
.cp-main { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.cp-aside { position: sticky; top: 14px; align-self: flex-start; width: 340px; }
.cp-aside :deep(.rwb-aside) { width: 340px; }
.cp-aside :deep(.rwb-side) { height: calc(100vh - 130px); min-height: 480px; }
/* 嵌入课堂管理页签时，顶部还有页签/工具栏：收短右侧 AI 面板以尽量在首屏看到输入栏 */
.cp-page.is-embedded .cp-aside :deep(.rwb-side) { height: calc(100vh - 380px); min-height: 430px; }
.cp-empty { padding: 30px 20px; color: #64748b; font-size: 13px; text-align: center; }
.cp-empty-small { padding: 18px; background: #fafbfc; border-radius: 8px; }
.cp-teach { padding: 16px 18px 18px; }
.cp-teach-head { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; padding-bottom: 12px; border-bottom: 1px solid #eef2f7; }
.cp-teach-kicker { font-size: 15px; font-weight: 700; color: #1f2937; }
.cp-teach-kicker i { color: #2563eb; margin-right: 5px; }
.cp-teach-sub { font-size: 12px; color: #94a3b8; margin-top: 4px; }
.cp-tabs { display: flex; gap: 4px; background: #f1f5f9; border-radius: 8px; padding: 3px; flex-shrink: 0; }
.cp-tabs button { border: none; background: transparent; padding: 6px 11px; border-radius: 6px; font-family: inherit; font-size: 12px; color: #64748b; cursor: pointer; white-space: nowrap; }
.cp-tabs button.active { background: #fff; color: #1677ff; box-shadow: 0 1px 3px rgba(15,23,42,.08); font-weight: 600; }
.cp-tabs button span { margin-left: 4px; font-size: 11px; color: #94a3b8; }
.cp-reveal-tools { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 11px 0 6px; font-size: 12px; color: #94a3b8; }
.cp-reveal-tools i { margin-right: 4px; }
.cp-reveal-tools .btn i { margin-right: 4px; }
.cp-reveal-tools > div { display: flex; gap: 6px; flex-shrink: 0; }
.cp-step { border: 1px solid #e7edf5; border-radius: 10px; margin-top: 10px; padding: 12px 14px; background: #fbfdff; }
.cp-step.revealed { background: #f7fbff; border-color: #cfe3fa; }
.cp-step-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.cp-step-heading { display: flex; align-items: center; gap: 10px; }
.cp-step-no { width: 28px; height: 28px; border-radius: 50%; background: #e0edff; color: #2563eb; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 700; }
.cp-step-title { font-size: 14px; font-weight: 650; color: #1e293b; }
.cp-step-tag { font-size: 11px; color: #94a3b8; margin-top: 1px; }
.cp-step-body { margin-top: 11px; padding-top: 11px; border-top: 1px dashed #cfe3fa; font-size: 13.5px; line-height: 1.9; color: #303133; white-space: pre-wrap; }
.cp-step-hidden { margin-top: 9px; font-size: 12px; color: #a0aec0; }
.cp-question { border-top: 1px solid #eef2f7; padding: 14px 0 13px; }
.cp-q-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.cp-q-no { width: 22px; height: 22px; border-radius: 5px; background: #eff6ff; color: #2563eb; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 650; }
.cp-q-type { font-size: 11px; color: #64748b; background: #f1f5f9; border-radius: 10px; padding: 2px 8px; }
.cp-q-kp { font-size: 11px; color: #94a3b8; }
.cp-q-kp i { margin-right: 3px; }
.cp-q-score { font-size: 11px; color: #9ca3af; }
.cp-q-toggle { margin-left: auto; }
.cp-q-toggle i { margin-right: 3px; }
.cp-q-stem { font-size: 14px; line-height: 1.8; color: #303133; margin-top: 8px; white-space: pre-wrap; }
.cp-q-options { margin-top: 8px; display: flex; flex-direction: column; gap: 4px; }
.cp-q-option { display: flex; align-items: flex-start; gap: 7px; font-size: 13px; line-height: 1.7; color: #475569; padding: 2px 4px; border-radius: 5px; }
.cp-q-option.correct { background: #effaf3; color: #15803d; }
.cp-q-option-key { font-weight: 650; flex-shrink: 0; }
.cp-q-option i { margin-left: 4px; margin-top: 4px; font-size: 11px; }
.cp-q-reveal { margin-top: 11px; padding: 11px 12px; border-radius: 8px; background: #f8fbf8; border: 1px solid #dcefe2; }
.cp-q-answer-label { font-size: 11px; color: #6b8a76; font-weight: 600; margin-bottom: 4px; }
.cp-q-answer-text { font-size: 13px; line-height: 1.85; color: #166534; white-space: pre-wrap; font-weight: 500; }
.cp-q-analysis { margin-top: 8px; padding-top: 8px; border-top: 1px dashed #dcefe2; font-size: 12px; color: #4b6355; line-height: 1.8; }
.cp-q-analysis b { display: inline-block; min-width: 40px; font-weight: 600; color: #6b8a76; }
@media (max-width: 1200px) { .cp-layout { grid-template-columns: 1fr; } .cp-aside { position: static; width: auto; } .cp-aside :deep(.rwb-aside) { width: 100%; } .cp-aside :deep(.rwb-side) { height: 520px; } .cp-top { flex-wrap: wrap; } .cp-top-right { flex-wrap: wrap; } }
</style>

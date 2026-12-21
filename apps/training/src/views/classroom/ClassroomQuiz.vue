<template>
  <div v-if="ready && activity" class="cq-page">
    <TrainingTopBar
      v-if="student"
      station-name="影像科课堂教学"
      :formatted-time="''"
      :hide-step-number="true"
      :hide-timer="true"
      :hide-end="!canEditThis"
      :end-label="displaySubmitted ? '提交修改' : '提交本小节'"
      end-icon="fa-paper-plane"
      @end="submitSection"
    />

    <div class="cq-inner">
      <div v-if="!student" class="card cq-state wide-state">
        <div class="cq-state-icon"><i class="fa-solid fa-user-group"></i></div>
        <div class="cq-state-title">当前账号未被添加为本次课堂教学的参课学员</div>
        <div class="cq-state-desc">请联系教师在管理端「影像科课堂教学」中添加学员。</div>
        <button class="btn" style="margin-top:14px" @click="goHome">返回课堂列表</button>
      </div>

      <template v-else>
        <div class="cq-status card">
          <div class="cq-status-left">
            <button class="btn btn-sm" @click="goHome"><i class="fa-solid fa-arrow-left"></i> 返回课堂列表</button>
            <div class="cq-heading">
              <div class="cq-title-row"><h2>{{ activity.title }}</h2><span class="badge" :class="statusClass">{{ statusText }}</span></div>
              <div class="cq-sub">{{ student.member.name }}（{{ student.member.studentNo }}） · {{ safeSampleTitle }} · {{ orderedSections.length }} 个小节 · {{ courseQuestions.length }} 题</div>
            </div>
          </div>
          <div class="cq-status-right">
            <span v-if="openSection" class="section-badge"><i class="fa-solid fa-lock-open"></i> 当前开放：{{ openSection.title }}</span>
            <button class="btn btn-sm" @click="refresh"><i class="fa-solid fa-rotate"></i> 刷新</button>
          </div>
        </div>

        <!-- 未开始 -->
        <div v-if="activity.status === 'ready'" class="card cq-state wide-state">
          <div class="cq-state-icon blue"><i class="fa-regular fa-clock"></i></div>
          <div class="cq-state-title">课堂尚未开始</div>
          <div class="cq-state-desc">教师开始课堂后会开放第一小节，请稍后刷新查看。</div>
        </div>
        <div v-else-if="!displaySection" class="card cq-state wide-state">
          <div class="cq-state-icon gray"><i class="fa-solid fa-flag-checkered"></i></div>
          <div class="cq-state-title">{{ activity.status === 'ended' ? '本轮课堂已结束' : '暂无开放的小节' }}</div>
          <div class="cq-state-desc">{{ activity.status === 'ended' ? '本轮课堂没有可查看的作答记录。' : '等待老师开放下一小节。' }}</div>
        </div>

        <!-- 作答主界面：提交后仍停留在此页；阅片工具、AI伴学、作答记录持续可用 -->
        <template v-else>
          <div class="cq-layout">
            <main class="cq-main">
              <ImagePanel v-if="sample" :sample="sample" />
              <div v-else class="card cq-state">未找到本课堂绑定的影像报告题目，请联系教师检查课堂配置。</div>

              <section class="card quiz-panel">
                <div class="quiz-head">
                  <div>
                    <div class="answer-title-row">
                      <span class="answer-title"><i class="fa-solid fa-pen-to-square"></i> 答题区</span>
                      <span class="quiz-mode">{{ modeLabel }}</span>
                    </div>
                    <div class="quiz-sec-title">{{ displaySection.title }}</div>
                    <div class="quiz-sec-sub">本小节共 {{ activeQuestions.length }} 题 · {{ activeQuestionsTotal }} 分 · 已作答 {{ answeredCount }} / {{ activeQuestions.length }} 题</div>
                  </div>
                  <button class="btn btn-sm quiz-result-btn" @click="goResult">查看个人结果</button>
                </div>

                <div class="section-switcher">
                  <span class="switcher-label"><i class="fa-solid fa-clock-rotate-left"></i> 我的作答记录</span>
                  <div class="switcher-list">
                    <button v-for="(sec, i) in orderedSections" :key="sec.id" class="section-chip" :class="{ active: displaySection.id === sec.id, submitted: submittedList.includes(sec.id), locked: !isViewable(sec) }" :disabled="!isViewable(sec)" @click="chooseSection(sec.id)">
                      <i class="fa-solid" :class="submittedList.includes(sec.id) ? 'fa-circle-check' : (sec.id === openSection?.id ? 'fa-pen' : 'fa-lock')"></i>
                      {{ i + 1 }}. {{ sec.title }}
                    </button>
                  </div>
                </div>

                <div v-if="displaySubmitted" class="answer-state-banner" :class="{ editable: canEditThis }">
                  <i class="fa-solid" :class="canEditThis ? 'fa-unlock' : 'fa-lock'"></i>
                  <div class="answer-state-text">
                    <b>{{ activity.status === 'ended' ? '本轮课堂已结束' : (displayIsOpen ? '本小节已提交' : '已提交 · 历史作答') }}</b>
                    <span v-if="activity.status === 'ended'">本轮课堂已结束，以下是已提交的作答，不再支持修改。</span>
                    <span v-else-if="canEditThis">老师已开放 {{ editableCount >= activeQuestions.length ? '本节全部题目' : editableCount + ' 道题' }} 的修改权限，可调整后重新提交。</span>
                    <span v-else-if="displayIsOpen">答案已锁定，等待老师开放下一小节。</span>
                    <span v-else-if="!openSection">当前为只读查看，等待老师开放下一小节。</span>
                    <span v-else>当前为只读查看；可点击上方「我的作答记录」切换已提交的小节。</span>
                  </div>
                </div>

                <div v-if="sample" class="clinical-context">
                  <div class="clinical-head"><i class="fa-solid fa-circle-info"></i> 患者临床信息 <span class="clinical-tag">系统给出</span></div>
                  <div v-if="clinicalItems.length" class="clinical-grid">
                    <div v-for="it in clinicalItems" :key="it.k" class="clinical-cell"><span class="clinical-k">{{ it.k }}</span><span class="clinical-v">{{ it.v }}</span></div>
                  </div>
                  <div v-if="clinicalStudy.length" class="clinical-grid">
                    <div v-for="it in clinicalStudy" :key="it.k" class="clinical-cell"><span class="clinical-k">{{ it.k }}</span><span class="clinical-v">{{ it.v }}</span></div>
                  </div>
                  <div v-if="sample.history" class="clinical-history">
                    <span class="clinical-k">患者病史</span>
                    <p class="clinical-p">{{ sample.history }}</p>
                  </div>
                </div>

                <template v-for="(q, qi) in activeQuestions" :key="q.id">
                <fieldset class="q-fieldset" :disabled="!canEditQuestion(q)">
                <div class="q-block">
                  <div class="q-head">
                    <span class="q-no">{{ qi + 1 }}</span>
                    <span class="q-type">{{ QUESTION_TYPE_MAP[q.type]?.label }}</span>
                    <span class="q-score">{{ q.score }} 分</span>
                    <span class="q-kp"><i class="fa-solid fa-tag"></i> {{ q.knowledgePoint }}</span>
                  </div>
                  <div class="q-stem">{{ q.stem }}</div>
                  <template v-if="q.type === 'single'">
                    <label v-for="opt in q.options" :key="opt.key" class="option-item" :class="{ selected: answers[q.id] === opt.key }">
                      <input type="radio" :name="'q-' + q.id" :value="opt.key" v-model="answers[q.id]">
                      <span class="option-letter">{{ opt.key }}</span><span>{{ opt.text }}</span>
                    </label>
                  </template>
                  <template v-else-if="q.type === 'multiple'">
                    <div class="q-hint">多选题：全部选对得满分，多选、少选均不得分</div>
                    <label v-for="opt in q.options" :key="opt.key" class="option-item" :class="{ selected: (answers[q.id] || []).includes(opt.key) }">
                      <input type="checkbox" :value="opt.key" v-model="answers[q.id]">
                      <span class="option-letter">{{ opt.key }}</span><span>{{ opt.text }}</span>
                    </label>
                  </template>
                  <template v-else-if="q.type === 'judge'">
                    <div class="judge-row">
                      <label class="option-item judge-item" :class="{ selected: answers[q.id] === true }"><input type="radio" :name="'q-' + q.id" :value="true" v-model="answers[q.id]"><span>正确</span></label>
                      <label class="option-item judge-item" :class="{ selected: answers[q.id] === false }"><input type="radio" :name="'q-' + q.id" :value="false" v-model="answers[q.id]"><span>错误</span></label>
                    </div>
                  </template>
                  <template v-else-if="q.type === 'fill'">
                    <input class="input fill-input" v-model="answers[q.id]" placeholder="请输入答案">
                  </template>
                  <template v-else>
                    <textarea class="input text-answer" :rows="q.type === 'report' ? 6 : 3" v-model="answers[q.id]" :placeholder="q.type === 'report' ? '请按影像报告诊断意见的要求作答…' : '请输入你的回答…'"></textarea>
                  </template>
                </div>
                </fieldset>
                </template>

                <div class="quiz-submit-row">
                  <div class="submit-hint">
                    <template v-if="activity.status === 'ended'">本轮课堂已结束，当前仅可查看作答与个人结果。</template>
                    <template v-else-if="displaySubmitted && canEditThis">已开放 {{ editableCount }} / {{ activeQuestions.length }} 题可修改；修改后请点击「提交修改」。</template>
                    <template v-else-if="displaySubmitted && (displayIsOpen || !openSection)">老师未开启修改，当前为只读查看；等待老师开放下一小节。</template>
                    <template v-else-if="displaySubmitted">老师未开启修改，当前为历史作答只读查看；可切换至当前开放小节继续作答。</template>
                    <template v-else>作答完成后提交当前小节；提交后的修改权限以老师设置为准。</template>
                  </div>
                  <div class="submit-actions">
                    <button v-if="canEditThis" class="btn btn-primary btn-submit" :disabled="submitting" @click="submitSection"><i class="fa-solid fa-paper-plane"></i> {{ submitting ? '提交中…' : (displaySubmitted ? '提交修改' : '提交本小节') }}</button>
                    <button v-if="displaySubmitted" class="btn" @click="goResult">查看个人结果</button>
                  </div>
                </div>
              </section>

              <NotesPanel :notes="notes" @update:notes="notes = $event" />
            </main>

            <aside class="cq-aside-wrap">
              <CompanionPanel :messages="chat" :loading="chatLoading" @ask="onAsk" />
            </aside>
          </div>
        </template>
      </template>
    </div>
  </div>
  <div v-else-if="ready" class="card cq-state" style="margin:24px">
    <div class="cq-state-title">未找到该课堂教学，或当前账号未加入该活动</div>
    <button class="btn" style="margin-top:12px" @click="goHome">返回课堂列表</button>
  </div>
  <div v-else class="card cq-state" style="margin:24px">加载课堂教学…</div>
</template>

<script setup>
import { ref, reactive, computed, watch, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { toast, confirm } from '@ai-sp/shared'
import { useUserStore } from '@/stores/user'
import TrainingTopBar from '@/components/TrainingTopBar.vue'
import { ImagePanel } from '@ai-sp/shared/imaging-ui'
import { getImagingSample, studentTitleOf, DEIDENTIFY_ROWS, buildOfflineCompanionReply } from '@ai-sp/shared/imaging'
import { useReportCompanion } from '@/composables/useReportCompanion'
import CompanionPanel from '@/views/report-writing/components/CompanionPanel.vue'
import NotesPanel from '@/views/report-writing/components/NotesPanel.vue'
import {
  QUESTION_TYPE_MAP, loadClassroomState, saveClassroomState, activityOf, resolveStudent,
  sortedSections, sectionQuestions, questionsForReport, submittedSectionIds as getSubmittedSectionIds,
  formatDateTime, formatAnswer, isAnswerEmpty, editableQuestionIdsFor,
  advanceStaticDemoSection, isStaticProduction
} from '@ai-sp/shared/classroom'

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()
const companion = useReportCompanion()
const state = ref(null)
const ready = ref(false)
const submitting = ref(false)
const selectedSectionId = ref('')
const answers = reactive({})
const notes = ref('')
const chat = ref([])
const chatLoading = ref(false)
let timer = null

async function refresh() {
  try {
    const fresh = await loadClassroomState({ force: true })
    // 静态托管没有教师端共享状态：学员提交当前小节后，自动进入下一待开放小节。
    if (isStaticProduction()) {
      const a = activityOf(fresh, route.params.id)
      const ctx = resolveStudent(fresh, identity.value, route.params.id)
      if (a && ctx && advanceStaticDemoSection(a, ctx.member.id)) await saveClassroomState(fresh)
    }
    state.value = fresh
  } catch { /* poll */ }
  ready.value = true
}
onMounted(() => { refresh(); timer = setInterval(refresh, 2500) })
onUnmounted(() => { if (timer) clearInterval(timer) })

const identity = computed(() => ({ name: userStore.name, examNumber: userStore.examNumber }))
const activity = computed(() => state.value ? activityOf(state.value, route.params.id) : null)
const student = computed(() => state.value ? resolveStudent(state.value, identity.value, route.params.id) : null)
const orderedSections = computed(() => activity.value ? sortedSections(activity.value) : [])
const courseQuestions = computed(() => activity.value ? questionsForReport(activity.value) : [])
const openSection = computed(() => orderedSections.value.find(s => s.status === 'open') || null)
const submittedSectionIds = computed(() => student.value && activity.value ? getSubmittedSectionIds(activity.value, student.value.member.id) : [])
const submittedList = submittedSectionIds
const displaySection = computed(() => {
  if (!activity.value) return null
  const selected = selectedSectionId.value ? orderedSections.value.find(s => s.id === selectedSectionId.value) : null
  if (selected) return selected
  if (openSection.value) return openSection.value
  return [...orderedSections.value].reverse().find(s => submittedList.value.includes(s.id)) || null
})
const displaySubmitted = computed(() => displaySection.value ? submittedList.value.includes(displaySection.value.id) : false)
const displayIsOpen = computed(() => !!(displaySection.value && openSection.value && displaySection.value.id === openSection.value.id))
const activeQuestions = computed(() => activity.value && displaySection.value ? sectionQuestions(activity.value, displaySection.value) : [])
const activeQuestionsTotal = computed(() => activeQuestions.value.reduce((s, q) => s + (Number(q.score) || 0), 0))
const willAllowPostEdit = computed(() => !!(activity.value && displaySection.value && (activity.value.allowEditSubmitted || displaySection.value.allowEditSubmitted || activeQuestions.value.some(q => q.allowEditSubmitted))))
/** 可编辑题目：未提交的当前开放小节全部可答；已提交小节按老师开放的活动 / 小节 / 题目权限计算 */
const editableQuestionIds = computed(() => {
  const a = activity.value
  const sec = displaySection.value
  if (!a || !sec || a.status !== 'ongoing') return []
  if (!displaySubmitted.value) return sec.id === openSection.value?.id ? [...(sec.questionIds || [])] : []
  return editableQuestionIdsFor(a, sec)
})
function canEditQuestion(q) { return editableQuestionIds.value.includes(q.id) }
const editableCount = computed(() => editableQuestionIds.value.length)
const canEditThis = computed(() => editableCount.value > 0)
const hasAnySubmission = computed(() => submittedList.value.length > 0)
const answeredCount = computed(() => activeQuestions.value.filter(q => !isAnswerEmpty(answers[q.id])).length)
const modeLabel = computed(() => {
  if (!displaySection.value) return ''
  if (displaySubmitted.value) {
    if (!canEditThis.value) return activity.value?.status === 'ended' ? '已结束 · 只读' : '已提交 · 只读'
    return editableCount.value >= activeQuestions.value.length ? '已提交 · 可修改' : `已提交 · 可修改 ${editableCount.value}/${activeQuestions.value.length} 题`
  }
  return `随堂测评 · ${willAllowPostEdit.value ? '提交后可修改' : '提交后锁定'}`
})
const statusText = computed(() => ({ ready: '待开始', ongoing: '进行中', ended: '已结束' }[activity.value?.status] || ''))
const statusClass = computed(() => activity.value?.status === 'ongoing' ? 'badge-success' : activity.value?.status === 'ended' ? '' : 'badge-warning')

const sample = computed(() => activity.value?.reportSampleId ? getImagingSample(activity.value.reportSampleId) : null)
const safeSampleTitle = computed(() => sample.value ? studentTitleOf(sample.value) : (activity.value?.reportTitle || ''))
const clinicalItems = computed(() => {
  const d = sample.value?.deidentify || {}
  return DEIDENTIFY_ROWS.map(r => ({ k: r.k, v: d[r.key] || '' })).filter(x => x.v)
})
const clinicalStudy = computed(() => {
  const s = sample.value
  if (!s) return []
  return [
    { k: '检查部位', v: s.bodyPart || '' },
    { k: '检查方法', v: s.examMethod || [s.modality, (s.capabilities && s.capabilities.hasEnhancedPhase) ? '增强扫描' : ''].filter(Boolean).join(' ') }
  ].filter(x => x.v)
})

function isViewable(sec) {
  return submittedList.value.includes(sec.id) || !!(openSection.value && sec.id === openSection.value.id)
}
function chooseSection(secId) {
  const sec = orderedSections.value.find(s => s.id === secId)
  if (!sec || !isViewable(sec)) return
  selectedSectionId.value = openSection.value && sec.id === openSection.value.id ? '' : sec.id
}
function draftKey(secId) {
  return `ai-sp-classroom-draft-${route.params.id}-${student.value?.member.id || 'anon'}-${secId}`
}
function defaultAnswer(q) {
  if (q.type === 'multiple') return []
  if (q.type === 'judge') return null
  return ''
}
function initAnswers(secId) {
  for (const k of Object.keys(answers)) delete answers[k]
  if (!secId || !activity.value) return
  const qs = activeQuestions.value
  // 已提交小节：以正式提交记录为准（允许修改时，草稿从已提交答案还原）
  if (displaySubmitted.value) {
    const sub = activity.value.submissions?.[student.value?.member.id]
    for (const q of qs) {
      const v = sub?.answers?.[q.id]
      answers[q.id] = v === undefined ? defaultAnswer(q) : JSON.parse(JSON.stringify(v))
    }
    return
  }
  let saved = null
  try { saved = JSON.parse(localStorage.getItem(draftKey(secId)) || 'null') } catch { saved = null }
  for (const q of qs) {
    if (saved && Object.prototype.hasOwnProperty.call(saved, q.id)) {
      answers[q.id] = saved[q.id]
    } else answers[q.id] = defaultAnswer(q)
  }
}

// 老师开放新小节时切到新小节；否则保留当前选择（可回看已提交作答）
watch(() => openSection.value?.id, (id) => { if (id) selectedSectionId.value = '' })
// 小节切换 / 首次加载时初始化答案（已提交小节只读或可修改，开放小节为作答草稿）
watch(() => displaySection.value?.id, (id) => { initAnswers(id || '') }, { immediate: true })
// 老师关闭某题/某节修改权限或课堂结束时，仅将不再可编辑的题目还原为正式提交记录
function resetNonEditableAnswers() {
  const sub = activity.value?.submissions?.[student.value?.member.id]
  if (!sub || !displaySubmitted.value) return
  for (const q of activeQuestions.value) {
    if (canEditQuestion(q)) continue
    const v = sub.answers?.[q.id]
    answers[q.id] = v === undefined ? defaultAnswer(q) : JSON.parse(JSON.stringify(v))
  }
}
watch(editableQuestionIds, () => { if (displaySubmitted.value) resetNonEditableAnswers() }, { deep: true })
// 未提交小节的作答内容自动存本地草稿；已提交小节的修改以提交为准
watch(answers, (val) => {
  if (!displaySection.value || displaySubmitted.value || !displayIsOpen.value) return
  try { localStorage.setItem(draftKey(displaySection.value.id), JSON.stringify(val)) } catch { /* ignore */ }
}, { deep: true })

// 阅片笔记与 AI 伴学对话按“课堂活动 + 学员”保存在本地，切换小节仍保留
function notesKey() { return `ai-sp-classroom-notes-${route.params.id}-${student.value?.member.id || 'anon'}` }
function chatKey() { return `ai-sp-classroom-chat-${route.params.id}-${student.value?.member.id || 'anon'}` }
watch(() => student.value?.member.id, (id) => {
  if (!id) return
  try { notes.value = localStorage.getItem(notesKey()) || '' } catch { notes.value = '' }
  try { chat.value = JSON.parse(localStorage.getItem(chatKey()) || '[]') } catch { chat.value = [] }
  if (!Array.isArray(chat.value)) chat.value = []
  // 新浏览器/静态托管没有历史对话时，预置一条不泄答案的伴学示例。
  if (!chat.value.length) {
    const demoQuestion = '这一段该写哪几类内容？'
    chat.value = [
      { role: 'user', text: demoQuestion },
      { role: 'ai', text: buildOfflineCompanionReply(demoQuestion, 'findings') }
    ]
  }
}, { immediate: true })
watch(notes, (v) => {
  if (!student.value) return
  try { localStorage.setItem(notesKey(), v || '') } catch { /* ignore */ }
})
watch(chat, (v) => {
  if (!student.value) return
  try { localStorage.setItem(chatKey(), JSON.stringify(v || [])) } catch { /* ignore */ }
}, { deep: true })

async function submitSection() {
  if (submitting.value) return
  const target = displaySection.value
  if (!target) return
  const wasSubmitted = displaySubmitted.value
  if (!canEditThis.value) {
    toast.show(wasSubmitted ? '老师未开启修改，或课堂已结束，不能修改已提交作答' : '当前小节不可提交', 'warning')
    return
  }
  const missing = activeQuestions.value.filter(q => isAnswerEmpty(answers[q.id])).length
  if (missing > 0) { toast.show(`还有 ${missing} 道题未作答，请完成全部题目后提交`, 'warning'); return }
  const ok = await confirm(wasSubmitted
    ? `确定保存对「${target.title}」的修改并重新提交吗？`
    : `确定提交「${target.title}」吗？提交后答案将保存，是否可修改以老师设置为准。`)
  if (!ok) return
  submitting.value = true
  try {
    const fresh = await loadClassroomState({ force: true })
    const a = activityOf(fresh, route.params.id)
    const ctx = resolveStudent(fresh, identity.value, route.params.id)
    if (!a || !ctx || a.status !== 'ongoing') { toast.show('课堂状态已变化，请刷新后再试', 'warning'); await refresh(); submitting.value = false; return }
    const sec = a.sections.find(s => s.id === target.id)
    if (!sec) { toast.show('当前小节已不存在，请刷新后再试', 'warning'); await refresh(); submitting.value = false; return }
    if (wasSubmitted) {
      if (!editableQuestionIdsFor(a, sec).length) { toast.show('老师未开放本小节或本小节的题目修改权限，无法重新提交', 'warning'); await refresh(); submitting.value = false; return }
    } else if (sec.status !== 'open') {
      toast.show('当前小节已关闭，无法提交', 'warning'); await refresh(); submitting.value = false; return
    }
    const sid = ctx.member.id
    const sub = a.submissions[sid] || { studentId: sid, answers: {}, sectionSubmittedAt: {} }
    sub.answers = sub.answers || {}
    sub.sectionSubmittedAt = sub.sectionSubmittedAt || {}
    const alreadySubmitted = !!sub.sectionSubmittedAt[sec.id]
    if (!wasSubmitted && alreadySubmitted) { toast.show('本小节已提交，请刷新后查看', 'warning'); await refresh(); submitting.value = false; return }
    if (wasSubmitted && !alreadySubmitted) { toast.show('未找到已提交记录，请刷新后再试', 'warning'); await refresh(); submitting.value = false; return }
    // 只提交当前被老师开放修改的题目；未开放的题目即使本地有旧草稿也不会写入
    const allowedIds = new Set(wasSubmitted ? editableQuestionIdsFor(a, sec) : activeQuestions.value.map(q => q.id))
    const payload = {}
    for (const q of activeQuestions.value) {
      if (!wasSubmitted || allowedIds.has(q.id)) payload[q.id] = JSON.parse(JSON.stringify(answers[q.id]))
    }
    Object.assign(sub.answers, payload)
    const now = formatDateTime()
    sub.sectionSubmittedAt[sec.id] = now
    sub.startedAt = sub.startedAt || now
    sub.submittedAt = now
    a.submissions[sid] = sub
    a.updatedAt = now
    // 静态托管演示：没有教师端来点「结束并开放下一小节」，提交后由学员端自动推进。
    const autoNext = isStaticProduction() ? advanceStaticDemoSection(a, sid) : null
    await saveClassroomState(fresh)
    state.value = fresh
    try { localStorage.removeItem(draftKey(sec.id)) } catch { /* ignore */ }
    // 保持当前所在小节；若老师开放了下一小节，由 poll 自动切到新小节
    toast.show(wasSubmitted ? '修改已提交，作答记录已更新' : (autoNext ? `本小节已提交，已自动开放：${autoNext.title}` : '本小节已提交，可继续查看作答或等待下一小节'), 'success')
  } catch (e) {
    toast.show('提交失败：' + (e?.message || ''), 'error')
  } finally { submitting.value = false }
}

// AI伴学助手：与影像报告书写训练共用 CompanionPanel 和同一套红线校验服务
function companionReportText() {
  const lines = activeQuestions.value.map((q, i) => `${i + 1}. ${q.stem}\n作答：${formatAnswer(q, answers[q.id])}`).join('\n')
  return { purpose: '', findings: lines || '（尚未作答）', impression: '' }
}
async function onAsk(question) {
  const q = String(question || '').trim()
  if (!q || chatLoading.value) return
  if (!sample.value) { toast.show('未找到本课堂绑定的影像报告题目，暂时无法提问', 'warning'); return }
  chat.value.push({ role: 'user', text: q })
  chatLoading.value = true
  try {
    const res = await companion.ask({
      sample: sample.value,
      reportText: companionReportText(),
      segment: 'findings',
      question: q,
      history: chat.value.slice(-7, -1)
    })
    chat.value.push({ role: 'ai', text: res?.text || '这次没生成好，换个问法再试试。', blocked: !!res?.blocked })
    if (res && res.ok === false && res.reason === 'llm') toast.show('模型没连上，稍后再问', 'warning')
  } catch {
    chat.value.push({ role: 'ai', text: '没连上模型，稍后再问一次。' })
    toast.show('模型没连上，稍后再问', 'warning')
  } finally { chatLoading.value = false }
}

function goHome() { router.push({ name: 'classroomHome' }) }
function goResult() { router.push({ name: 'classroomResult', params: { id: route.params.id } }) }
</script>

<style scoped>
.cq-page { position: relative; min-height: 100vh; padding: 60px 24px 24px; background: var(--background); }
.cq-inner { max-width: 1400px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; }
.cq-status { display: flex; justify-content: space-between; align-items: center; gap: 14px; padding: 12px 18px; }
.cq-status-left { display: flex; align-items: center; gap: 14px; min-width: 0; }
.cq-heading { min-width: 0; }
.cq-title-row { display: flex; align-items: center; gap: 10px; }
.cq-title-row h2 { margin: 0; font-size: 19px; font-weight: 650; color: #1f2937; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 660px; }
.cq-sub { margin-top: 4px; font-size: 12px; color: #9ca3af; }
.cq-status-right { display: flex; align-items: center; gap: 10px; flex-shrink: 0; }
.section-badge { font-size: 12px; color: #15803d; background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 16px; padding: 5px 11px; }
.section-badge i { margin-right: 4px; }
.cq-state { padding: 50px 20px; text-align: center; }
.wide-state { width: 100%; }
.cq-state-icon { width: 50px; height: 50px; border-radius: 50%; background: #eff6ff; color: #1677ff; display: flex; align-items: center; justify-content: center; margin: 0 auto 12px; font-size: 20px; }
.cq-state-icon.green { background: #f0fdf4; color: #16a34a; } .cq-state-icon.gray { background: #f1f5f9; color: #94a3b8; } .cq-state-icon.blue { background: #eff6ff; color: #2563eb; }
.cq-state-title { font-size: 16px; font-weight: 650; color: #334155; }
.cq-state-desc { font-size: 13px; color: #94a3b8; margin-top: 7px; }
.state-actions { margin-top: 16px; display: flex; justify-content: center; gap: 10px; }
.cq-layout { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 16px; align-items: start; }
.cq-main { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.cq-aside-wrap { position: sticky; top: 14px; align-self: flex-start; width: 340px; }
.cq-aside-wrap :deep(.rwb-aside) { width: 340px; }
.cq-aside-wrap :deep(.rwb-side) { height: calc(100vh - 170px); min-height: 470px; }
.quiz-panel { padding: 0 18px 4px; overflow: hidden; }
.quiz-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 12px 0 0; border-bottom: 1px solid #eef2f7; padding-bottom: 12px; }
.quiz-result-btn { flex-shrink: 0; }
.answer-title-row { display: flex; align-items: center; gap: 9px; margin-bottom: 7px; }
.answer-title { display: inline-flex; align-items: center; gap: 7px; font-size: 14px; font-weight: 700; color: #1f2937; }
.answer-title i { color: var(--primary); }
.quiz-mode { font-size: 11px; color: #64748b; background: #f1f5f9; border-radius: 8px; padding: 2px 8px; }
.quiz-sec-title { font-size: 17px; font-weight: 650; color: #1e293b; }
.quiz-sec-sub { margin-top: 3px; font-size: 12px; color: #9ca3af; }
.section-switcher { display: flex; align-items: flex-start; gap: 10px; padding: 10px 0 3px; }
.switcher-label { flex-shrink: 0; font-size: 11px; color: #94a3b8; padding-top: 5px; white-space: nowrap; }
.switcher-label i { margin-right: 4px; }
.switcher-list { display: flex; flex-wrap: wrap; gap: 6px; min-width: 0; }
.section-chip { display: inline-flex; align-items: center; gap: 5px; padding: 4px 9px; border-radius: 13px; border: 1px solid #e2e8f0; background: #fff; color: #64748b; font-family: inherit; font-size: 11px; line-height: 1.4; cursor: pointer; text-align: left; }
.section-chip:hover:not(:disabled) { border-color: #9ec6f8; color: #2563eb; }
.section-chip.active { border-color: #7bb8ff; background: #eff8ff; color: #145dbf; font-weight: 600; }
.section-chip.submitted:not(.active) { border-color: #bbf7d0; background: #f6fef9; color: #15803d; }
.section-chip:disabled { cursor: not-allowed; opacity: .55; }
.section-chip i { font-size: 10px; }
.answer-state-banner { display: flex; align-items: flex-start; gap: 9px; margin-top: 10px; padding: 10px 12px; border-radius: 8px; background: #f8fafc; border: 1px solid #e8eef6; color: #64748b; }
.answer-state-banner.editable { background: #f0fdf4; border-color: #bbf7d0; color: #4d7c5a; }
.answer-state-banner > i { margin-top: 3px; flex-shrink: 0; color: #94a3b8; }
.answer-state-banner.editable > i { color: #16a34a; }
.answer-state-text { display: flex; flex-direction: column; gap: 2px; font-size: 12px; line-height: 1.6; min-width: 0; }
.answer-state-text b { font-size: 12.5px; color: #334155; }
.answer-state-banner.editable .answer-state-text b { color: #166534; }
.clinical-context { margin: 12px 0 2px; padding: 12px 14px; border-radius: 9px; background: #F0F7FF; border: 1px solid #DBEAFE; }
.clinical-head { display: flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 700; color: #1f2937; }
.clinical-head i { color: var(--primary); }
.clinical-tag { margin-left: auto; font-size: 11px; font-weight: 400; color: #6b7280; background: #fff; padding: 2px 8px; border-radius: 8px; }
.clinical-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 5px 18px; margin-top: 9px; }
.clinical-cell { display: flex; gap: 8px; font-size: 12.5px; line-height: 1.7; min-width: 0; }
.clinical-k { flex-shrink: 0; color: #6b7280; }
.clinical-v { color: #111827; font-weight: 600; }
.clinical-history { margin-top: 9px; padding-top: 9px; border-top: 1px dashed #DBEAFE; }
.clinical-p { margin: 4px 0 0; font-size: 12.5px; line-height: 1.9; color: #1f2937; }
.q-fieldset { border: none; margin: 0; padding: 0; min-width: 0; }
.q-fieldset:disabled .option-item { cursor: default; }
.q-fieldset:disabled .option-item:not(.selected):hover { border-color: #e7edf5; background: #fff; }
.q-fieldset:disabled .option-item.selected:hover { border-color: #7bb8ff; background: #eff8ff; }
.q-fieldset:disabled .input { background: #f8fafc; color: #64748b; }
.q-block { padding: 18px 0 17px; border-bottom: 1px solid #f0f3f7; }
.q-fieldset:last-of-type .q-block { border-bottom: none; }
.q-head { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; flex-wrap: wrap; }
.q-no { width: 23px; height: 23px; background: #eff6ff; color: #2563eb; border-radius: 6px; font-size: 12px; font-weight: 650; display: inline-flex; align-items: center; justify-content: center; }
.q-type { font-size: 11px; color: #64748b; background: #f1f5f9; border-radius: 10px; padding: 2px 8px; }
.q-score { font-size: 11px; color: #9ca3af; }
.q-kp { font-size: 11px; color: #94a3b8; }
.q-kp i { margin-right: 3px; }
.q-stem { font-size: 14px; line-height: 1.8; color: #303133; white-space: pre-wrap; margin-bottom: 10px; }
.q-hint { font-size: 11px; color: #9ca3af; margin: -2px 0 7px; }
.option-item { display: flex; align-items: flex-start; gap: 9px; border: 1px solid #e7edf5; border-radius: 8px; padding: 9px 12px; margin: 6px 0; cursor: pointer; font-size: 13px; color: #475569; line-height: 1.6; background: #fff; transition: all .12s; }
.option-item:hover { border-color: #bcd7fa; background: #fafdff; }
.option-item.selected { border-color: #7bb8ff; background: #eff8ff; color: #145dbf; }
.option-item input { margin-top: 4px; accent-color: #1677ff; flex-shrink: 0; }
.option-letter { font-weight: 650; flex-shrink: 0; }
.judge-row { display: flex; gap: 10px; }
.judge-item { flex: 1; align-items: center; justify-content: center; padding: 11px; }
.fill-input { max-width: 420px; }
.text-answer { width: 100%; resize: vertical; line-height: 1.7; }
.quiz-submit-row { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-top: 6px; padding: 15px 0 14px; border-top: 1px solid #eef2f7; }
.submit-hint { font-size: 12px; color: #94a3b8; line-height: 1.6; }
.submit-actions { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.btn-submit { min-width: 150px; }
.btn-submit i { margin-right: 5px; }
@media (max-width: 1100px) {
  .cq-layout { grid-template-columns: 1fr; }
  .cq-aside-wrap { position: static; width: auto; }
  .cq-aside-wrap :deep(.rwb-aside) { width: 100%; }
  .cq-aside-wrap :deep(.rwb-side) { height: 520px; }
  .cq-status { flex-direction: column; align-items: flex-start; }
  .cq-status-right { width: 100%; justify-content: space-between; }
}
@media (max-width: 760px) {
  .cq-page { padding-left: 12px; padding-right: 12px; }
  .clinical-grid { grid-template-columns: 1fr; }
  .cq-status-left { flex-wrap: wrap; }
  .cq-title-row h2 { max-width: 100%; white-space: normal; }
}
</style>

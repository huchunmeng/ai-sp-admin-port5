<template>
  <div v-if="ready && activity && student" class="crp-page">
    <div class="crp-top card">
      <div class="crp-top-left">
        <button class="btn" @click="goHome"><i class="fa-solid fa-arrow-left"></i> 返回课堂列表</button>
        <div>
          <div class="crp-title-row"><h2>个人学情反馈</h2><span class="badge badge-info">学生端</span></div>
          <div class="crp-sub">{{ activity.title }} · {{ student.member.name }}（{{ student.member.studentNo }}）</div>
        </div>
      </div>
      <div class="crp-top-right">
        <span class="role-note"><i class="fa-solid fa-user"></i> 仅本人可查看</span>
      </div>
    </div>

    <div v-if="!submission || !evaluation" class="card empty-block">
      <div class="empty-icon"><i class="fa-solid fa-clipboard"></i></div>
      <div class="empty-title">暂无个人作答记录</div>
      <div class="empty-desc">请在课堂进行中进入作答并提交当前小节，提交后可在这里查看个人学情反馈。</div>
      <button class="btn btn-primary" style="margin-top:14px" @click="goHome">返回课堂列表</button>
    </div>
    <template v-else>
      <div class="crp-stat-grid">
        <div class="crp-stat card">
          <div class="stat-label"><i class="fa-solid fa-star-half-stroke"></i> 当前得分</div>
          <div class="stat-value">{{ evaluation.totalScore }}<span> / {{ evaluation.maxScore }}</span></div>
          <div class="stat-sub">已作答 {{ answeredItems.length }} 题</div>
        </div>
        <div class="crp-stat card">
          <div class="stat-label"><i class="fa-solid fa-gauge-high"></i> 作答正确率</div>
          <div class="stat-value">{{ pct(evaluation.accuracy) }}</div>
          <div class="stat-sub">基于已作答题目</div>
        </div>
        <div class="crp-stat card">
          <div class="stat-label"><i class="fa-solid fa-layer-group"></i> 完成小节</div>
            <div class="stat-value">{{ submittedSecIds.length }}<span> / {{ orderedSections.length }}</span></div>
            <div class="stat-sub">{{ submittedSecIds.length === orderedSections.length ? '全部小节已完成' : '等待教师开放下一小节' }}</div>
        </div>
        <div class="crp-stat card">
          <div class="stat-label"><i class="fa-solid fa-triangle-exclamation"></i> 薄弱知识点</div>
          <div class="stat-value">{{ evaluation.weakKps.length }}<span> 个</span></div>
          <div class="stat-sub">掌握度低于 {{ Math.round(WEAK_KNOWLEDGE_THRESHOLD * 100) }}%</div>
        </div>
      </div>

      <section class="card weak-card">
        <div class="weak-head">
          <div><h3>我的薄弱知识点</h3><p>根据本人已作答题目自动分析；已掌握的知识点不重复推送练习。</p></div>
        </div>
        <div v-if="evaluation.weakKps.length" class="weak-tags">
          <span v-for="kp in weakKpsInfo" :key="kp.name" class="weak-kp"><i class="fa-solid fa-circle-exclamation"></i> {{ kp.name }} <b>{{ pct(kp.accuracy) }}</b></span>
        </div>
        <div v-else class="no-weak"><i class="fa-solid fa-circle-check"></i> 当前没有薄弱知识点，已作答部分掌握良好。</div>
      </section>

      <section class="card sections-card">
            <div class="section-review-head"><h3>作答明细</h3><span>{{ orderedSections.length }} 个小节 · 已提交小节可查看题目解析</span></div>
        <div v-for="(sec, si) in orderedSections" :key="sec.id" class="review-section">
          <div class="review-section-head">
            <div class="rs-left">
              <span class="rs-index" :class="{ done: submittedSecIds.includes(sec.id) }">{{ si + 1 }}</span>
              <div><div class="rs-title">{{ sec.title }}</div><div class="rs-meta">{{ sec.questionIds.length }} 题 · {{ sectionMax(sec) }} 分</div></div>
            </div>
            <div class="rs-right">
              <template v-if="submittedSecIds.includes(sec.id)">
                <span class="badge badge-success">已提交</span>
                <span class="rs-score">{{ sectionGot(sec) }} / {{ sectionMax(sec) }} 分</span>
              </template>
              <span v-else class="badge badge-info">{{ SECTION_STATUS_TEXT[sec.status] }} · 待完成后查看</span>
            </div>
          </div>
          <template v-if="submittedSecIds.includes(sec.id)">
            <div v-for="(q, qi) in sectionQuestions(activity, sec)" :key="q.id" class="review-question" :class="{ right: itemOf(q.id)?.correct, wrong: itemOf(q.id) && !itemOf(q.id)?.correct }">
              <div class="rq-head">
                <span class="rq-no">{{ qi + 1 }}</span>
                <span class="q-type">{{ QUESTION_TYPE_MAP[q.type]?.label }}</span>
                <span class="q-kp"><i class="fa-solid fa-tag"></i> {{ q.knowledgePoint }}</span>
                <span class="rq-result" :class="resultClass(itemOf(q.id))">{{ resultText(itemOf(q.id)) }}</span>
                <span class="rq-score">{{ itemOf(q.id)?.score ?? 0 }} / {{ q.score }} 分</span>
              </div>
              <div class="rq-stem">{{ q.stem }}</div>
              <div class="rq-answer"><b>你的作答</b><span>{{ formatAnswer(q, itemOf(q.id)?.raw) }}</span></div>
              <div class="rq-answer correct"><b>参考答案</b><span>{{ correctAnswerText(q) }}</span></div>
              <div v-if="q.analysis" class="rq-analysis"><b>答案解析</b><span>{{ q.analysis }}</span></div>
            </div>
          </template>
          <div v-else class="locked-section"><i class="fa-solid fa-lock"></i> 该小节尚未提交，提交后可在此查看题目、你的作答与解析。</div>
        </div>
      </section>

      <!-- AI 个性化课后练习 -->
      <section class="card practice-card">
        <div class="practice-head">
          <div class="practice-head-left">
            <div class="practice-icon"><i class="fa-solid fa-wand-magic-sparkles"></i></div>
            <div>
              <h3>AI 个性化课后练习</h3>
              <p>根据你的错题和薄弱知识点自动生成同类型巩固题；已掌握知识点不重复训练。</p>
            </div>
          </div>
          <button v-if="!practiceData" class="btn btn-primary" @click="generatePractice"><i class="fa-solid fa-wand-magic-sparkles"></i> {{ evaluation.weakKps.length ? '生成个性化练习' : '查看练习建议' }}</button>
          <button v-else class="btn" @click="practiceData = null">收起练习</button>
        </div>

        <template v-if="practiceData">
          <div v-if="!practiceData.questions.length" class="no-weak" style="margin-top:8px"><i class="fa-solid fa-circle-check"></i> 当前没有薄弱知识点，暂无需要推送的巩固练习。</div>
          <template v-else>
            <div class="practice-note"><i class="fa-solid fa-wand-magic-sparkles"></i> 已根据你的薄弱知识点「{{ practiceData.weakKps.join('、') }}」生成 {{ practiceData.questions.length }} 道巩固题。</div>
            <div v-for="(q, qi) in practiceData.questions" :key="q.localId" class="practice-q">
              <div class="rq-head">
                <span class="rq-no">{{ qi + 1 }}</span>
                <span class="q-type">{{ QUESTION_TYPE_MAP[q.type]?.label }}</span>
                <span class="q-kp"><i class="fa-solid fa-tag"></i> {{ q.knowledgePoint }}</span>
                <span class="rq-score">{{ q.score }} 分</span>
                <span v-if="practiceSubmitted" class="rq-result" :class="practiceResults[qi]?.correct ? 'ok' : 'bad'">{{ practiceResults[qi]?.correct ? '已掌握' : '再练一练' }}</span>
              </div>
              <div class="rq-stem">{{ q.stem }}</div>
              <template v-if="q.type === 'single'">
                <label v-for="opt in q.options" :key="opt.key" class="p-option" :class="{ selected: practiceAnswers[q.localId] === opt.key }">
                  <input type="radio" :name="'practice-' + q.localId" :value="opt.key" v-model="practiceAnswers[q.localId]"><span class="option-letter">{{ opt.key }}</span><span>{{ opt.text }}</span>
                </label>
              </template>
              <template v-else-if="q.type === 'multiple'">
                <label v-for="opt in q.options" :key="opt.key" class="p-option" :class="{ selected: (practiceAnswers[q.localId] || []).includes(opt.key) }">
                  <input type="checkbox" :value="opt.key" v-model="practiceAnswers[q.localId]"><span class="option-letter">{{ opt.key }}</span><span>{{ opt.text }}</span>
                </label>
              </template>
              <template v-else-if="q.type === 'judge'">
                <div class="judge-row">
                  <label class="p-option judge" :class="{ selected: practiceAnswers[q.localId] === true }"><input type="radio" :name="'practice-' + q.localId" :value="true" v-model="practiceAnswers[q.localId]"><span>正确</span></label>
                  <label class="p-option judge" :class="{ selected: practiceAnswers[q.localId] === false }"><input type="radio" :name="'practice-' + q.localId" :value="false" v-model="practiceAnswers[q.localId]"><span>错误</span></label>
                </div>
              </template>
              <template v-else-if="q.type === 'fill'">
                <input class="input" v-model="practiceAnswers[q.localId]" placeholder="请输入答案">
              </template>
              <template v-else>
                <textarea class="input" rows="3" v-model="practiceAnswers[q.localId]" placeholder="请输入你的回答…"></textarea>
              </template>
              <div v-if="practiceSubmitted" class="practice-feedback">
                <div><b>得分：{{ practiceResults[qi]?.score }} / {{ q.score }}</b><span v-if="practiceResults[qi]?.detail?.matchedCount"> · 命中关键词 {{ practiceResults[qi].detail.matchedCount }} / {{ practiceResults[qi].detail.keywordTotal }}</span></div>
                <div><b>参考答案：</b>{{ q.answer }}</div>
                <div v-if="q.analysis"><b>解析：</b>{{ q.analysis }}</div>
              </div>
            </div>
            <div v-if="!practiceSubmitted" class="practice-submit-row">
              <span>共 {{ practiceData.questions.length }} 题 · 完成后查看反馈</span>
              <button class="btn btn-primary" @click="submitPractice"><i class="fa-solid fa-paper-plane"></i> 提交练习</button>
            </div>
            <div v-else class="practice-summary"><i class="fa-solid fa-circle-check"></i> 本轮练习已完成，得分 {{ practiceTotal }} / {{ practiceMax }}。薄弱知识点可继续巩固。</div>
          </template>
        </template>
      </section>
    </template>
  </div>
  <div v-else-if="ready" class="card empty-block"><div class="empty-title">未找到个人学情记录</div><button class="btn" style="margin-top:12px" @click="goHome">返回课堂列表</button></div>
  <div v-else class="card empty-block">加载个人学情反馈…</div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { toast } from '@ai-sp/shared'
import { useUserStore } from '@/stores/user'
import {
  QUESTION_TYPE_MAP, SECTION_STATUS_TEXT, WEAK_KNOWLEDGE_THRESHOLD,
  loadClassroomState, activityOf, resolveStudent, sortedSections, sectionQuestions,
  submittedSectionIds, evaluateSubmission, gradeQuestion, formatAnswer, correctAnswerText,
  isAnswerEmpty, buildPersonalizedPractice
} from '@ai-sp/shared/classroom'

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()
const state = ref(null)
const ready = ref(false)
let timer = null

async function refresh() {
  try { state.value = await loadClassroomState({ force: true }) } catch { /* silent */ }
  ready.value = true
}
onMounted(() => { refresh(); timer = setInterval(refresh, 3000) })
onUnmounted(() => { if (timer) clearInterval(timer) })

const activity = computed(() => state.value ? activityOf(state.value, route.params.id) : null)
const student = computed(() => state.value ? resolveStudent(state.value, { name: userStore.name, examNumber: userStore.examNumber }, route.params.id) : null)
const orderedSections = computed(() => activity.value ? sortedSections(activity.value) : [])
const submission = computed(() => activity.value && student.value ? activity.value.submissions?.[student.value.member.id] || null : null)
const evaluation = computed(() => activity.value && submission.value ? evaluateSubmission(activity.value, submission.value) : null)
const answeredItems = computed(() => evaluation.value ? evaluation.value.items.filter(i => i.answered) : [])
const submittedSecIds = computed(() => activity.value && student.value ? submittedSectionIds(activity.value, student.value.member.id) : [])
const weakKpsInfo = computed(() => evaluation.value ? evaluation.value.kps.filter(k => k.accuracy < WEAK_KNOWLEDGE_THRESHOLD) : [])

function itemOf(qid) {
  if (!evaluation.value) return null
  const item = evaluation.value.items.find(i => i.questionId === qid)
  const q = activity.value.questions.find(q => q.id === qid)
  return item ? { ...item, raw: q ? submission.value?.answers?.[q.id] : undefined } : null
}
function sectionMax(sec) { return sectionQuestions(activity.value, sec).reduce((s, q) => s + (Number(q.score) || 0), 0) }
function sectionGot(sec) {
  const e = evaluation.value
  if (!e) return 0
  return sectionQuestions(activity.value, sec).reduce((s, q) => s + (e.items.find(i => i.questionId === q.id)?.score || 0), 0)
}
function pct(n) { return `${Math.round((n || 0) * 100)}%` }
function resultText(item) { if (!item) return ''; if (item.ratio >= 1) return '回答正确'; if (item.ratio > 0) return '部分正确'; return '回答错误' }
function resultClass(item) { if (!item) return ''; if (item.ratio >= 1) return 'ok'; if (item.ratio > 0) return 'mid'; return 'bad' }

// ── individualized practice ────────────────────────────────────
const practiceData = ref(null)
const practiceAnswers = reactive({})
const practiceSubmitted = ref(false)

function generatePractice() {
  const data = buildPersonalizedPractice(activity.value, submission.value)
  data.questions = data.questions.map((q, i) => ({ ...q, localId: 'p-' + i }))
  for (const k of Object.keys(practiceAnswers)) delete practiceAnswers[k]
  for (const q of data.questions) {
    if (q.type === 'multiple') practiceAnswers[q.localId] = []
    else if (q.type === 'judge') practiceAnswers[q.localId] = null
    else practiceAnswers[q.localId] = ''
  }
  practiceData.value = data
  practiceSubmitted.value = false
  if (data.questions.length) toast.show(`已为你生成 ${data.questions.length} 道个性化课后练习`, 'success')
}
const practiceResults = computed(() => {
  if (!practiceData.value) return []
  return practiceData.value.questions.map(q => gradeQuestion(q, practiceAnswers[q.localId]))
})
const practiceTotal = computed(() => practiceResults.value.reduce((s, r) => s + r.score, 0))
const practiceMax = computed(() => practiceData.value ? practiceData.value.questions.reduce((s, q) => s + (Number(q.score) || 0), 0) : 0)
function submitPractice() {
  if (!practiceData.value) return
  const missing = practiceData.value.questions.filter(q => isAnswerEmpty(practiceAnswers[q.localId])).length
  if (missing) { toast.show(`还有 ${missing} 道练习未作答`, 'warning'); return }
  practiceSubmitted.value = true
  toast.show('练习已提交', 'success')
}

function goHome() { router.push({ name: 'classroomHome' }) }
</script>

<style scoped>
.crp-page { max-width: 1100px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
.crp-top { display: flex; justify-content: space-between; align-items: center; gap: 14px; padding: 15px 20px; }
.crp-top-left { display: flex; align-items: center; gap: 14px; min-width: 0; }
.crp-title-row { display: flex; align-items: center; gap: 10px; }
.crp-title-row h2 { margin: 0; font-size: 20px; font-weight: 650; color: #1f2937; }
.crp-sub { margin-top: 4px; font-size: 12px; color: #9ca3af; }
.role-note { font-size: 12px; color: #64748b; background: #f1f5f9; border-radius: 14px; padding: 4px 10px; }
.role-note i { margin-right: 4px; color: #94a3b8; }
.crp-stat-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; }
.crp-stat { padding: 16px 18px; }
.stat-label { font-size: 12px; color: #8c8c8c; }
.stat-label i { color: #a4b1c3; margin-right: 4px; }
.stat-value { font-size: 25px; font-weight: 700; color: #111827; margin-top: 7px; line-height: 1.2; }
.stat-value span { font-size: 12px; font-weight: 400; color: #9ca3af; }
.stat-sub { margin-top: 5px; font-size: 11px; color: #a0aec0; }
.weak-card, .sections-card, .practice-card { padding: 18px 21px; }
.weak-head h3, .section-review-head h3, .practice-head h3 { margin: 0; font-size: 15px; font-weight: 650; color: #1f2937; }
.weak-head p, .practice-head p { margin: 4px 0 0; font-size: 12px; color: #9ca3af; }
.weak-tags { display: flex; flex-wrap: wrap; gap: 9px; margin-top: 12px; }
.weak-kp { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; color: #b45309; background: #fff7e6; border: 1px solid #ffe0a3; border-radius: 16px; padding: 5px 11px; }
.weak-kp b { color: #d97706; }
.no-weak { font-size: 12px; color: #16a34a; margin-top: 10px; }
.no-weak i { margin-right: 5px; }
.section-review-head { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 4px; }
.section-review-head span { font-size: 12px; color: #9ca3af; }
.review-section { border-top: 1px solid #eef2f7; margin-top: 14px; padding-top: 14px; }
.review-section-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.rs-left { display: flex; align-items: center; gap: 10px; }
.rs-index { width: 26px; height: 26px; border-radius: 50%; background: #eaf1fa; color: #5a6e88; font-size: 12px; font-weight: 600; display: inline-flex; align-items: center; justify-content: center; }
.rs-index.done { background: #e8f9ef; color: #16a34a; }
.rs-title { font-size: 14px; font-weight: 600; color: #303133; }
.rs-meta { margin-top: 2px; font-size: 11px; color: #9ca3af; }
.rs-right { display: flex; align-items: center; gap: 10px; flex-shrink: 0; }
.rs-score { font-size: 13px; font-weight: 600; color: #303133; }
.review-question { border: 1px solid #e9eef5; border-left: 3px solid #22c55e; border-radius: 8px; padding: 13px 15px; margin-top: 11px; background: #fff; }
.review-question.wrong { border-left-color: #f59e0b; }
.rq-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.rq-no { width: 21px; height: 21px; border-radius: 5px; background: #eef6ff; color: #2563eb; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 600; }
.q-type { font-size: 11px; color: #64748b; background: #f1f5f9; border-radius: 10px; padding: 2px 8px; }
.q-kp { font-size: 11px; color: #94a3b8; }
.q-kp i { margin-right: 3px; }
.rq-result { font-size: 11px; border-radius: 10px; padding: 2px 8px; margin-left: auto; }
.rq-result.ok { color: #15803d; background: #dcfce7; } .rq-result.mid { color: #b45309; background: #fef3c7; } .rq-result.bad { color: #b91c1c; background: #fee2e2; }
.rq-score { font-size: 12px; font-weight: 600; color: #303133; }
.rq-stem { font-size: 13px; color: #303133; line-height: 1.75; margin: 8px 0; white-space: pre-wrap; }
.rq-answer, .rq-analysis { font-size: 12px; line-height: 1.75; color: #606266; margin-top: 4px; }
.rq-answer b, .rq-analysis b { display: inline-block; min-width: 70px; color: #94a3b8; font-weight: 500; margin-right: 5px; }
.rq-answer.correct span { color: #15803d; }
.rq-analysis { background: #f8fafc; border-radius: 6px; padding: 8px 10px; margin-top: 9px; }
.locked-section { margin-top: 12px; padding: 12px 14px; border-radius: 6px; background: #f8fafc; color: #94a3b8; font-size: 12px; }
.locked-section i { margin-right: 6px; }
.practice-card { border: 1px solid #d9e8ff; background: linear-gradient(180deg, #f7fbff 0%, #fff 60px); }
.practice-head { display: flex; justify-content: space-between; align-items: center; gap: 18px; }
.practice-head-left { display: flex; align-items: center; gap: 12px; }
.practice-icon { width: 38px; height: 38px; border-radius: 10px; background: #e6f0ff; color: #2563eb; display: flex; align-items: center; justify-content: center; font-size: 17px; flex-shrink: 0; }
.practice-note { font-size: 12px; color: #2563eb; background: #eff6ff; border-radius: 6px; padding: 8px 10px; margin-top: 14px; }
.practice-note i { margin-right: 5px; }
.practice-q { border-top: 1px dashed #e1eaf7; margin-top: 14px; padding-top: 14px; }
.p-option { display: flex; align-items: flex-start; gap: 8px; border: 1px solid #e7edf5; border-radius: 7px; padding: 8px 11px; margin: 6px 0; font-size: 13px; color: #475569; cursor: pointer; line-height: 1.6; }
.p-option:hover { border-color: #bcd7fa; } .p-option.selected { border-color: #7bb8ff; background: #eff8ff; color: #145dbf; }
.p-option input { margin-top: 4px; accent-color: #1677ff; } .option-letter { font-weight: 600; }
.judge-row { display: flex; gap: 10px; } .p-option.judge { flex: 1; justify-content: center; align-items: center; }
.practice-feedback { background: #f8fbf8; border-radius: 6px; padding: 9px 10px; font-size: 12px; color: #606266; line-height: 1.8; margin-top: 8px; }
.practice-feedback b { color: #374151; font-weight: 600; margin-right: 4px; }
.practice-submit-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 16px; padding-top: 12px; border-top: 1px solid #e4edf8; font-size: 12px; color: #94a3b8; }
.practice-summary { margin-top: 14px; padding: 10px 12px; background: #f0fdf4; color: #15803d; border-radius: 7px; font-size: 12px; }
.practice-summary i { margin-right: 5px; }
.empty-block { padding: 46px 20px; text-align: center; }
.empty-icon { font-size: 30px; color: #bfcee0; margin-bottom: 8px; }
.empty-title { font-size: 15px; font-weight: 600; color: #475569; }
.empty-desc { margin-top: 6px; font-size: 12px; color: #94a3b8; }
@media (max-width: 1000px) { .crp-stat-grid { grid-template-columns: repeat(2, 1fr); } .practice-head { flex-direction: column; align-items: flex-start; } }
</style>

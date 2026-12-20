<template>
  <div v-if="activity" class="cm-page">
    <div class="cm-top card">
      <div class="cm-top-left">
        <button class="btn" @click="router.push({ name: 'classroomActivities' })"><i class="fa-solid fa-arrow-left"></i> 返回影像科课堂教学</button>
        <div>
          <div class="cm-title-row">
            <h2 class="page-title">{{ activity.title }}</h2>
            <span class="badge" :class="activity.status === 'ongoing' ? 'badge-success' : activity.status === 'ended' ? '' : 'badge-warning'">{{ ACTIVITY_STATUS_TEXT[activity.status] }}</span>
          </div>
          <div class="cm-sub">
            <span><i class="fa-solid fa-users"></i> 参课学员 {{ activity.students.length }} 人</span>
            <span><i class="fa-solid fa-image"></i> {{ activity.reportTitle || '—' }}</span>
          </div>
        </div>
      </div>
      <div class="cm-top-actions">
        <button class="btn" @click="router.push({ name: 'classroomReport', params: { id: activity.id } })"><i class="fa-solid fa-chart-pie"></i> 学情报告</button>
        <button v-if="activity.status === 'ended'" class="btn btn-primary" @click="restartDemo"><i class="fa-solid fa-rotate-left"></i> 重启</button>
        <button v-if="activity.status === 'ongoing'" class="btn btn-danger" @click="endClass"><i class="fa-solid fa-flag-checkered"></i> 结束课堂</button>
      </div>
    </div>

    <div class="cm-tabs card">
      <div class="cm-tab-list">
        <button class="cm-tab-btn" :class="{ active: activeTab === 'control' }" @click="activeTab = 'control'"><i class="fa-solid fa-tower-broadcast"></i> 课堂控制</button>
        <button class="cm-tab-btn" :class="{ active: activeTab === 'teach' }" @click="activeTab = 'teach'"><i class="fa-solid fa-chalkboard-user"></i> 投屏示教</button>
        <button class="cm-tab-btn" :class="{ active: activeTab === 'answers' }" @click="activeTab = 'answers'"><i class="fa-solid fa-list-check"></i> 学员答题 <span class="cm-tab-count">{{ summary.submittedCount }} / {{ summary.totalStudents }}</span></button>
      </div>
      <div class="cm-tab-status">
        <template v-if="activity.status === 'ready'"><i class="fa-regular fa-clock"></i> 课堂待开始</template>
        <template v-else-if="openSection"><span class="live-dot"></span> 当前开放：{{ openSection.title }}</template>
        <template v-else-if="activity.status === 'ended'"><i class="fa-solid fa-flag-checkered"></i> 课堂已结束</template>
        <template v-else><i class="fa-regular fa-clock"></i> 下一小节：{{ nextSection?.title || '暂无' }}</template>
      </div>
    </div>

    <div v-show="activeTab !== 'teach'" class="stat-grid">
      <div class="stat-card"><div class="stat-icon blue"><i class="fa-solid fa-user-check"></i></div><div><div class="stat-num">{{ summary.submittedCount }}<span>/ {{ summary.totalStudents }}</span></div><div class="stat-label">已提交学生</div></div></div>
      <div class="stat-card"><div class="stat-icon green"><i class="fa-solid fa-bullseye"></i></div><div><div class="stat-num">{{ pct(summary.averageAccuracy) }}</div><div class="stat-label">平均正确率</div></div></div>
      <div class="stat-card"><div class="stat-icon purple"><i class="fa-solid fa-star-half-stroke"></i></div><div><div class="stat-num">{{ summary.submittedCount ? summary.averageScore : '—' }}<span v-if="summary.submittedCount">/ {{ summary.maxScore }}</span></div><div class="stat-label">平均得分</div></div></div>
      <div class="stat-card"><div class="stat-icon orange"><i class="fa-solid fa-layer-group"></i></div><div><div class="stat-num">{{ orderedSections.length }}<span> 个小节</span></div><div class="stat-label">已开放 {{ openOrFinishedCount }} 个</div></div></div>
    </div>

    <div v-show="activeTab !== 'teach'" class="cm-layout" :class="{ 'is-single': activeTab === 'answers' }">
      <main class="cm-main">
        <!-- 课堂进程 -->
        <section v-show="activeTab === 'control'" class="card cm-card">
          <div class="cm-card-head">
            <div>
              <h3>课堂进程</h3>
              <p>按授课进度逐节开放；可设置学员提交后是否允许修改已作答内容。</p>
            </div>
            <span class="badge badge-info">{{ activity.submitMode === 'section' ? '逐节提交' : activity.submitMode === 'step' ? '分步提交' : '整卷提交' }}</span>
          </div>
          <div class="control-setting-row">
            <div class="control-setting-label">
              <div><i class="fa-solid fa-sliders"></i> 作答方式</div>
              <div class="control-setting-desc">{{ currentModeDesc }}</div>
            </div>
            <select class="select control-mode-select" :value="activity.submitMode" @change="setSubmitMode($event.target.value)">
              <option v-for="m in SUBMIT_MODE_OPTIONS" :key="m.value" :value="m.value">{{ m.label }}</option>
            </select>
          </div>
          <div class="edit-permission-row" :class="{ on: activity.allowEditSubmitted }">
            <div class="edit-permission-label">
              <div><i class="fa-solid fa-pen-to-square"></i> 全部题目允许修改（总开关）</div>
              <div class="edit-permission-desc">{{ activity.allowEditSubmitted ? '已开启：所有已提交题目均可修改并重新提交，课堂结束后自动锁定。' : '已关闭：可在下方按小节或题目单独开放修改；未开放的保持只读。' }}</div>
            </div>
            <label class="edit-switch">
              <input type="checkbox" :checked="!!activity.allowEditSubmitted" :disabled="activity.status === 'ended'" @change="toggleAllowEdit($event.target.checked)">
              <span class="edit-switch-track"></span>
              <span class="edit-switch-text">{{ activity.allowEditSubmitted ? '允许修改' : '提交后锁定' }}</span>
            </label>
          </div>
          <div class="granular-perm">
            <div class="granular-head">
              <div><i class="fa-solid fa-sitemap"></i> 按小节 / 按题目开放修改 <span>可单独勾选；未勾选的已提交内容保持只读</span></div>
              <span class="granular-count">已开放 {{ editPermissionCount }} / {{ activeQuestions.length }} 题</span>
            </div>
            <div v-for="(sec, si) in orderedSections" :key="sec.id" class="perm-section">
              <div class="perm-section-head">
                <div class="perm-section-title"><span class="perm-section-no">{{ si + 1 }}</span>{{ sec.title }}</div>
                <label class="mini-switch">
                  <input type="checkbox" :checked="!!sec.allowEditSubmitted" :disabled="activity.allowEditSubmitted || activity.status === 'ended'" @change="toggleSectionEdit(sec, $event.target.checked)">
                  <span class="mini-switch-track"></span>
                  <span class="mini-switch-text">本节全部可改</span>
                </label>
              </div>
              <div class="perm-questions">
                <label v-for="(q, qi) in sectionQuestions(activity, sec)" :key="q.id" class="perm-question" :class="{ editable: isQuestionEditAllowed(sec, q), inherited: activity.allowEditSubmitted || !!sec.allowEditSubmitted }">
                  <input type="checkbox" :checked="isQuestionEditAllowed(sec, q)" :disabled="activity.allowEditSubmitted || !!sec.allowEditSubmitted || activity.status === 'ended'" @change="toggleQuestionEdit(q, $event.target.checked)">
                  <span class="perm-q-no">{{ qi + 1 }}</span>
                  <span class="perm-q-stem">{{ q.stem }}</span>
                  <span class="perm-q-meta">{{ QUESTION_TYPE_MAP[q.type]?.short || q.type }} · {{ q.score }} 分</span>
                </label>
              </div>
            </div>
          </div>
          <div v-if="boundSamples.length" class="control-setting-row sample-switch-row">
            <div class="control-setting-label">
              <div><i class="fa-solid fa-image"></i> 当前影像题目</div>
              <div class="control-setting-desc">已绑定 {{ boundSamples.length }} 道 · 切换后学员端阅片与投屏示教同步更新</div>
            </div>
            <select class="select control-sample-select" :value="activity.reportSampleId" @change="switchSample($event.target.value)">
              <option v-for="s in boundSamples" :key="s.id" :value="s.id">{{ s.title }}（{{ s.id }}）</option>
            </select>
          </div>

          <div v-if="activity.status === 'ready'" class="start-panel">
            <div class="start-icon"><i class="fa-solid fa-chalkboard-user"></i></div>
            <div class="start-text">
              <b>课堂教学已发布，尚未开始</b>
              <span>开始后，第一小节对本次课堂教学的 {{ activity.students.length }} 名学员开放。</span>
            </div>
            <button class="btn btn-primary" @click="startClass"><i class="fa-solid fa-play"></i> 开始课堂</button>
          </div>
          <div v-else-if="activity.status === 'ended'" class="ended-panel">
            <i class="fa-solid fa-flag-checkered"></i> 课堂已结束，可在「学情报告」中查看完整的课堂分析和学生个人结果。
          </div>
          <div v-else-if="openSection" class="live-banner">
            <span class="live-dot"></span>
            <div class="live-text"><b>当前开放：{{ openSection.title }}</b><span>学生端正在作答本小节，共 {{ openSection.questionIds.length }} 题</span></div>
            <button class="btn" @click="closeOpenSection">结束本小节</button>
          </div>
          <div v-else-if="nextSection" class="ready-banner">
            <div><b>下一小节：{{ nextSection.title }}</b><span>共 {{ nextSection.questionIds.length }} 题，可按课堂进度开放。</span></div>
            <button class="btn btn-primary" @click="openNextSection"><i class="fa-solid fa-lock-open"></i> 开放本小节</button>
          </div>
          <div v-else class="ready-banner">
            <div><b>所有小节均已结束</b><span>可查看学情报告，或结束本课堂。</span></div>
            <button v-if="activity.status === 'ongoing'" class="btn btn-primary" @click="endClass">结束课堂</button>
          </div>

          <div class="timeline">
            <div v-for="(sec, i) in orderedSections" :key="sec.id" class="timeline-row">
              <div class="timeline-index" :class="sec.status">{{ i + 1 }}</div>
              <div class="timeline-main">
                <div class="timeline-title">{{ sec.title }}</div>
                <div class="timeline-meta">{{ sec.questionIds.length }} 题 · {{ sectionScoreMax(sec) }} 分</div>
              </div>
              <div class="timeline-side">
                <span class="badge" :class="sec.status === 'open' ? 'badge-success' : sec.status === 'pending' ? 'badge-info' : ''">{{ SECTION_STATUS_TEXT[sec.status] }}</span>
                <button v-if="sec.status === 'pending' && sec.id === nextSection?.id && !openSection && activity.status !== 'ended'" class="btn btn-sm btn-primary" @click="openNextSection">开放</button>
                <button v-if="sec.status === 'open'" class="btn btn-sm" @click="closeOpenSection">结束</button>
              </div>
            </div>
          </div>
        </section>

        <!-- 学生提交进度 -->
        <section v-show="activeTab === 'answers'" class="card cm-card">
          <div class="cm-card-head">
            <div><h3>学员答题情况</h3><p>实时查看学生提交进度、得分与薄弱知识点；点击「查看答题」查看个人逐题作答。每 2 秒自动刷新。</p></div>
            <span class="refresh-note"><i class="fa-solid fa-rotate"></i> 实时</span>
          </div>
          <div class="table-wrapper">
            <table class="table">
              <thead><tr><th style="width:62px">序号</th><th>学生</th><th>学号</th><th>小节提交进度</th><th>得分</th><th>薄弱知识点</th><th style="width:94px">操作</th></tr></thead>
              <tbody>
                <tr v-for="(row, i) in memberRows" :key="row.member.id">
                  <td>{{ i + 1 }}</td>
                  <td><b>{{ row.member.name }}</b></td>
                  <td>{{ row.member.studentNo }}</td>
                  <td>
                    <div class="progress-dots">
                      <span v-for="sec in orderedSections" :key="sec.id" class="progress-dot" :class="row.submitted.includes(sec.id) ? 'done' : ''"></span>
                      <span class="progress-text">{{ row.submitted.length }} / {{ orderedSections.length }}</span>
                    </div>
                  </td>
                  <td>{{ row.eval ? row.eval.totalScore : '—' }}</td>
                  <td>
                    <template v-if="row.eval && row.eval.weakKps.length">
                      <span v-for="kp in row.eval.weakKps" :key="kp" class="weak-tag">{{ kp }}</span>
                    </template>
                    <span v-else-if="row.eval" class="good-text">暂无</span>
                    <span v-else class="muted">未提交</span>
                  </td>
                  <td><button class="btn btn-sm" :disabled="!row.eval" @click="viewAnswers(row.member.id)">查看答题</button></td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="qstat-block">
            <div class="qstat-title"><i class="fa-solid fa-list-check"></i> 逐题答题情况 <span>按学员已提交的作答实时汇总</span></div>
            <div class="table-wrapper">
              <table class="table qstat-table">
                <thead><tr><th style="width:56px">题号</th><th style="width:150px">知识点 / 题型</th><th>题干</th><th style="width:86px">作答人数</th><th style="width:96px">正确率</th><th style="width:90px">平均分</th></tr></thead>
                <tbody>
                  <tr v-for="q in summary.questions" :key="q.id" :class="{ 'qstat-weak': q.weak }">
                    <td><b>{{ q.index }}</b></td>
                    <td><div class="qstat-kp">{{ q.knowledgePoint }}</div><div class="qstat-type">{{ QUESTION_TYPE_MAP[q.type]?.label }}</div></td>
                    <td class="qstat-stem">{{ q.stem }}</td>
                    <td>{{ q.answeredCount }}</td>
                    <td><span :class="{ 'qstat-weak-text': q.weak }">{{ q.answeredCount ? pct(q.accuracy) : '—' }}</span></td>
                    <td>{{ q.answeredCount ? `${q.avgScore} / ${q.score}` : '—' }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </main>

      <aside v-show="activeTab === 'control'" class="cm-aside">
        <div class="card cm-card quick-card">
          <div class="cm-card-head"><div><h3>快捷信息</h3></div></div>
          <div class="quick-row"><span>课堂活动 ID</span><code>{{ activity.id }}</code></div>
          <div class="quick-row"><span>绑定影像报告题目</span><b>{{ activity.reportTitle || '—' }}</b></div>
          <div class="quick-row"><span>开始时间</span><b>{{ activity.startedAt || '—' }}</b></div>
          <div class="quick-row"><span>结束时间</span><b>{{ activity.endedAt || '—' }}</b></div>
          <div class="quick-row"><span>学生端入口</span><b>训练端 › 课堂教学</b></div>
          <div class="quick-row"><span>可修改的已提交题目</span><b>{{ editPermissionCount }} / {{ activeQuestions.length }} 题</b></div>
          <div class="quick-tip"><i class="fa-solid fa-circle-info"></i> 教师在当前页控制小节开放；学生在训练端刷新页面即可看到最新开放的小节。</div>
          <button class="btn btn-block" @click="router.push({ name: 'classroomReport', params: { id: activity.id } })"><i class="fa-solid fa-chart-pie"></i> 查看课堂学情报告</button>
        </div>
      </aside>
    </div>

    <div v-show="activeTab === 'teach'" class="cm-teach-pane">
      <ClassroomPresentView embedded />
    </div>
  </div>
  <div v-else class="card empty-box"><div class="empty-tip">加载课堂教学…</div></div>
  <ClassroomStudentAnswers v-if="answerMember && answerSubmission" :activity="activity" :member="answerMember" :submission="answerSubmission" @close="answerMemberId = ''" />
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { toast, confirm } from '@ai-sp/shared'
import {
  ACTIVITY_STATUS_TEXT, SECTION_STATUS_TEXT, QUESTION_TYPE_MAP, SUBMIT_MODE_OPTIONS,
  loadClassroomState, saveClassroomState, editableQuestionIdsFor,
  activityOf, sortedSections, sectionQuestions, questionsForReport, summarizeActivity, evaluateSubmission, submittedSectionIds,
  formatDateTime, nextPendingSection, restartClassroomForDemo
} from '@ai-sp/shared/classroom'
import { getImagingSample } from '@ai-sp/shared/imaging'
import ClassroomStudentAnswers from './ClassroomStudentAnswers.vue'
import ClassroomPresentView from './ClassroomPresentView.vue'

const route = useRoute()
const router = useRouter()
const state = ref(null)
const loading = ref(true)
const answerMemberId = ref('')
const activeTab = ref(['control', 'teach', 'answers'].includes(route.query.tab) ? String(route.query.tab) : 'control')
let timer = null

async function refresh() {
  try { state.value = await loadClassroomState({ force: true }) }
  catch (e) { /* silent poll */ }
  finally { loading.value = false }
}
onMounted(() => { refresh(); timer = setInterval(refresh, 2000) })
onUnmounted(() => { if (timer) clearInterval(timer) })

const activity = computed(() => state.value ? activityOf(state.value, route.params.id) : null)
const orderedSections = computed(() => activity.value ? sortedSections(activity.value) : [])
const activeQuestions = computed(() => activity.value ? questionsForReport(activity.value) : [])
const summary = computed(() => activity.value ? summarizeActivity(activity.value) : { submittedCount: 0, totalStudents: 0, averageAccuracy: 0, averageScore: 0, maxScore: 0, rows: [] })
const openSection = computed(() => orderedSections.value.find(s => s.status === 'open') || null)
const nextSection = computed(() => nextPendingSection(activity.value))
const openOrFinishedCount = computed(() => orderedSections.value.filter(s => s.status !== 'pending').length)
const currentModeDesc = computed(() => SUBMIT_MODE_OPTIONS.find(m => m.value === activity.value?.submitMode)?.desc || '')
const boundSamples = computed(() => {
  const a = activity.value
  if (!a) return []
  const ids = Array.isArray(a.reportSampleIds) ? a.reportSampleIds : (a.reportSampleId ? [a.reportSampleId] : [])
  return ids.map(id => getImagingSample(id)).filter(Boolean)
})
const editPermissionCount = computed(() => {
  const a = activity.value
  if (!a) return 0
  if (a.allowEditSubmitted) return activeQuestions.value.length
  return orderedSections.value.reduce((n, sec) => n + editableQuestionIdsFor(a, sec).length, 0)
})
function isQuestionEditAllowed(sec, q) {
  return !!(activity.value?.allowEditSubmitted || sec.allowEditSubmitted || q.allowEditSubmitted)
}

const memberRows = computed(() => {
  if (!activity.value) return []
  return (activity.value.students || []).map(m => {
    const sub = (activity.value.submissions || {})[m.id]
    return { member: m, submitted: sub ? submittedSectionIds(activity.value, m.id) : [], eval: sub ? evaluateSubmission(activity.value, sub) : null }
  })
})
const answerMember = computed(() => answerMemberId.value ? (activity.value?.students || []).find(m => m.id === answerMemberId.value) || null : null)
const answerSubmission = computed(() => answerMemberId.value ? activity.value?.submissions?.[answerMemberId.value] || null : null)

function pct(n) { return `${Math.round((n || 0) * 100)}%` }
function viewAnswers(memberId) { answerMemberId.value = memberId }
function sectionScoreMax(sec) {
  return sec.questionIds.reduce((s, id) => s + (Number(activity.value.questions.find(q => q.id === id)?.score) || 0), 0)
}

async function apply(fn) {
  const fresh = await loadClassroomState({ force: true })
  const a = activityOf(fresh, route.params.id)
  if (!a) return
  await fn(a, fresh)
  await saveClassroomState(fresh)
  state.value = fresh
}

async function startClass() {
  await apply(async (a) => {
    if (a.status !== 'ready') return
    const first = sortedSections(a)[0]
    if (!first) { toast.show('该活动还没有小节', 'warning'); return }
    a.status = 'ongoing'; a.startedAt = formatDateTime(); a.updatedAt = a.startedAt
    first.status = 'open'; a.currentSectionId = first.id
    toast.show('课堂已开始，第一小节已开放', 'success')
  })
}
async function openNextSection() {
  await apply(async (a) => {
    if (a.status !== 'ongoing') return
    if (sortedSections(a).some(s => s.status === 'open')) { toast.show('请先结束当前开放的小节', 'warning'); return }
    const next = nextPendingSection(a)
    if (!next) { toast.show('没有待开放的小节', 'warning'); return }
    next.status = 'open'; a.currentSectionId = next.id; a.updatedAt = formatDateTime()
    toast.show(`已开放：${next.title}`, 'success')
  })
}
async function closeOpenSection() {
  await apply(async (a) => {
    const open = sortedSections(a).find(s => s.status === 'open')
    if (!open) return
    open.status = 'closed'; a.currentSectionId = null; a.updatedAt = formatDateTime()
    toast.show(`已结束：${open.title}`, 'success')
  })
}
async function toggleAllowEdit(checked) {
  await apply(async (a) => {
    if (a.status === 'ended') { toast.show('课堂已结束，不能再变更修改权限', 'warning'); return }
    a.allowEditSubmitted = !!checked
    a.updatedAt = formatDateTime()
    toast.show(checked ? '已开启全部题目允许修改' : '已关闭总开关：按小节 / 题目单独设置生效', 'success')
  })
}
async function setSubmitMode(mode) {
  if (!mode) return
  await apply(async (a) => {
    if (a.submitMode === mode) return
    a.submitMode = mode
    a.updatedAt = formatDateTime()
    toast.show('作答方式已调整为：' + (SUBMIT_MODE_OPTIONS.find(m => m.value === mode)?.label || mode), 'success')
  })
}
async function toggleSectionEdit(sec, checked) {
  await apply(async (a) => {
    if (a.status === 'ended') { toast.show('课堂已结束，不能再变更修改权限', 'warning'); return }
    if (a.allowEditSubmitted) { toast.show('全部题目允许修改的总开关已开启', 'warning'); return }
    const target = a.sections.find(s => s.id === sec.id)
    if (!target) return
    target.allowEditSubmitted = !!checked
    a.updatedAt = formatDateTime()
    toast.show(checked ? `已开放「${target.title}」全部题目修改` : `已关闭「${target.title}」的小节级修改`, 'success')
  })
}
async function toggleQuestionEdit(q, checked) {
  await apply(async (a) => {
    if (a.status === 'ended') { toast.show('课堂已结束，不能再变更修改权限', 'warning'); return }
    if (a.allowEditSubmitted) { toast.show('全部题目允许修改的总开关已开启', 'warning'); return }
    const sec = a.sections.find(s => (s.questionIds || []).includes(q.id))
    if (sec?.allowEditSubmitted) { toast.show('该小节已全部开放修改', 'warning'); return }
    const target = a.questions.find(x => x.id === q.id)
    if (!target) return
    target.allowEditSubmitted = !!checked
    a.updatedAt = formatDateTime()
    toast.show(checked ? `已开放题目修改：${target.stem.slice(0, 16)}…` : '已关闭该题修改权限', 'success')
  })
}
async function switchSample(sampleId) {
  if (!sampleId) return
  await apply(async (a) => {
    const ids = Array.isArray(a.reportSampleIds) ? a.reportSampleIds : (a.reportSampleId ? [a.reportSampleId] : [])
    if (!ids.includes(sampleId) || a.reportSampleId === sampleId) return
    a.reportSampleId = sampleId
    a.reportTitle = getImagingSample(sampleId)?.title || ''
    a.updatedAt = formatDateTime()
    toast.show('已切换当前影像题目：' + a.reportTitle, 'success')
  })
}
async function endClass() {
  const pendingCount = orderedSections.value.filter(s => s.status === 'pending').length
  const msg = pendingCount > 0 ? `还有 ${pendingCount} 个小节未开放，确定结束本次课堂吗？` : '确定结束本次课堂吗？结束后学生不能再作答。'
  const ok = await confirm(msg)
  if (!ok) return
  await apply(async (a) => {
    sortedSections(a).forEach(s => { if (s.status === 'open') s.status = 'closed' })
    a.status = 'ended'; a.currentSectionId = null; a.endedAt = formatDateTime(); a.updatedAt = a.endedAt
    toast.show('课堂已结束', 'success')
  })
}
async function restartDemo() {
  const ok = await confirm('确定重启吗？将清空本次课堂的全部学员作答和提交进度，并恢复为第一小节重新开放；题目、学员和影像设置保留。')
  if (!ok) return
  await apply(async (a) => {
    restartClassroomForDemo(a)
    toast.show('已重启：第一小节已重新开放，可开始新一轮课堂', 'success')
  })
  activeTab.value = 'control'
}
</script>

<style scoped>
.cm-page { display: flex; flex-direction: column; gap: 16px; }
.cm-top { display: flex; justify-content: space-between; align-items: center; gap: 16px; padding: 16px 20px; }
.cm-top-left { display: flex; align-items: center; gap: 14px; min-width: 0; }
.cm-title-row { display: flex; align-items: center; gap: 10px; }
.page-title { margin: 0; font-size: 20px; font-weight: 650; color: #1f2937; }
.cm-sub { display: flex; gap: 18px; align-items: center; margin-top: 5px; font-size: 12px; color: #909399; }
.cm-sub i { margin-right: 4px; color: #a9b3c3; }
.cm-top-actions { display: flex; gap: 8px; flex-shrink: 0; }
.cm-top-actions .btn i { margin-right: 5px; }
.cm-tabs { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 7px 10px; }
.cm-tab-list { display: flex; align-items: center; gap: 4px; }
.cm-tab-btn { border: none; background: transparent; color: #64748b; font-family: inherit; font-size: 13px; padding: 7px 14px; border-radius: 7px; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
.cm-tab-btn:hover { background: #f1f5f9; color: #1e293b; }
.cm-tab-btn.active { background: #eaf3ff; color: #1677ff; font-weight: 650; }
.cm-tab-btn i { font-size: 12px; }
.cm-tab-count { font-size: 11px; padding: 1px 7px; border-radius: 9px; background: #fff; color: #64748b; border: 1px solid #e5edf7; font-weight: 400; }
.cm-tab-btn.active .cm-tab-count { color: #1677ff; }
.cm-tab-status { font-size: 12px; color: #64748b; padding-right: 6px; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cm-tab-status > i { margin-right: 4px; color: #94a3b8; }
.cm-tab-status .live-dot { display: inline-block; margin-right: 6px; width: 8px; height: 8px; box-shadow: none; }
.stat-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; }
.stat-card { display: flex; align-items: center; gap: 13px; padding: 15px 18px; background: #fff; border-radius: 10px; box-shadow: var(--card-shadow); }
.stat-icon { width: 40px; height: 40px; border-radius: 10px; display: flex; align-items: center; justify-content: center; font-size: 17px; }
.stat-icon.blue { background: #e6f4ff; color: #1677ff; } .stat-icon.green { background: #f0fdf4; color: #16a34a; }
.stat-icon.purple { background: #f3e8ff; color: #7c3aed; } .stat-icon.orange { background: #fff7ed; color: #ea580c; }
.stat-num { font-size: 22px; font-weight: 700; color: #111827; line-height: 1.2; }
.stat-num span { font-size: 12px; font-weight: 400; color: #9ca3af; }
.stat-label { font-size: 12px; color: #8c8c8c; margin-top: 2px; }
.cm-layout { display: grid; grid-template-columns: minmax(0, 1fr) 270px; gap: 16px; align-items: start; }
.cm-layout.is-single { grid-template-columns: minmax(0, 1fr); }
.cm-main { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
.cm-card { padding: 18px 20px; }
.cm-card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 12px; }
.cm-card-head h3 { margin: 0; font-size: 15px; font-weight: 650; color: #1f2937; }
.cm-card-head p { margin: 4px 0 0; font-size: 12px; color: #909399; }
.edit-permission-row { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 10px 13px; margin-bottom: 12px; background: #f8fafc; border: 1px solid #e9eef5; border-radius: 8px; }
.edit-permission-row.on { background: #f0fdf4; border-color: #bbf7d0; }
.edit-permission-label { font-size: 13px; font-weight: 600; color: #303133; }
.edit-permission-label i { color: #64748b; margin-right: 4px; }
.edit-permission-row.on .edit-permission-label i { color: #16a34a; }
.edit-permission-desc { margin-top: 3px; font-size: 11px; font-weight: 400; line-height: 1.6; color: #94a3b8; }
.edit-switch { display: inline-flex; align-items: center; gap: 8px; cursor: pointer; flex-shrink: 0; }
.edit-switch input { position: absolute; width: 0; height: 0; opacity: 0; }
.edit-switch-track { position: relative; display: inline-block; width: 36px; height: 20px; border-radius: 10px; background: #cbd5e1; transition: background .2s; }
.edit-switch-track::after { content: ''; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(0, 0, 0, .2); transition: transform .2s; }
.edit-switch input:checked + .edit-switch-track { background: #22c55e; }
.edit-switch input:checked + .edit-switch-track::after { transform: translateX(16px); }
.edit-switch input:disabled + .edit-switch-track { opacity: .5; }
.edit-switch-text { font-size: 12px; color: #64748b; }
.edit-switch input:disabled ~ .edit-switch-text { opacity: .55; }
.control-setting-row { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 10px 13px; margin-bottom: 10px; background: #f8fbff; border: 1px solid #e4eefb; border-radius: 8px; }
.control-setting-label > div:first-child { font-size: 13px; font-weight: 600; color: #303133; }
.control-setting-label > div:first-child i { color: #2563eb; margin-right: 4px; }
.control-setting-desc { margin-top: 3px; font-size: 11px; line-height: 1.6; color: #94a3b8; }
.control-mode-select { width: 160px; flex-shrink: 0; }
.control-sample-select { width: 330px; flex-shrink: 0; }
.granular-perm { margin-bottom: 10px; padding: 11px 13px; border: 1px solid #e8edf4; border-radius: 8px; background: #fbfcfe; }
.granular-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 7px; font-size: 12px; font-weight: 600; color: #475569; }
.granular-head i { margin-right: 4px; color: #2563eb; }
.granular-head span { margin-left: 6px; font-size: 11px; font-weight: 400; color: #94a3b8; }
.granular-head .granular-count { margin-left: 0; padding: 2px 8px; border-radius: 10px; background: #eaf3ff; color: #2563eb; font-weight: 500; white-space: nowrap; }
.perm-section { border-top: 1px dashed #e4ebf3; padding: 9px 0 4px; }
.perm-section-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.perm-section-title { display: flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 600; color: #303133; }
.perm-section-no { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 50%; background: #eaf2ff; color: #2563eb; font-size: 10px; flex-shrink: 0; }
.mini-switch { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; flex-shrink: 0; }
.mini-switch input { position: absolute; width: 0; height: 0; opacity: 0; }
.mini-switch-track { position: relative; display: inline-block; width: 30px; height: 16px; border-radius: 8px; background: #cbd5e1; transition: background .2s; flex-shrink: 0; }
.mini-switch-track::after { content: ''; position: absolute; top: 2px; left: 2px; width: 12px; height: 12px; border-radius: 50%; background: #fff; transition: transform .2s; }
.mini-switch input:checked + .mini-switch-track { background: #22c55e; }
.mini-switch input:checked + .mini-switch-track::after { transform: translateX(14px); }
.mini-switch input:disabled + .mini-switch-track { opacity: .5; }
.mini-switch-text { font-size: 11px; color: #64748b; }
.perm-questions { display: grid; grid-template-columns: 1fr 1fr; gap: 5px 10px; margin-top: 7px; }
.perm-question { display: flex; align-items: flex-start; gap: 5px; padding: 4px 5px; border-radius: 5px; cursor: pointer; font-size: 11.5px; line-height: 1.55; color: #64748b; }
.perm-question:hover { background: #f5f9ff; }
.perm-question.editable { background: #f0fdf4; color: #166534; }
.perm-question.inherited { opacity: .88; cursor: default; }
.perm-question input { margin-top: 3px; accent-color: #22c55e; flex-shrink: 0; }
.perm-q-no { font-weight: 600; color: #94a3b8; flex-shrink: 0; }
.perm-question.editable .perm-q-no { color: #16a34a; }
.perm-q-stem { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.perm-q-meta { flex-shrink: 0; margin-left: 3px; font-size: 10px; color: #94a3b8; }
.start-panel, .ready-banner, .live-banner { display: flex; align-items: center; gap: 14px; border-radius: 8px; padding: 13px 16px; margin-bottom: 10px; }
.start-panel { background: #f0f9ff; border: 1px solid #d6ecff; }
.start-icon { width: 36px; height: 36px; border-radius: 8px; background: #dbeafe; color: #1677ff; display: flex; align-items: center; justify-content: center; }
.start-text { flex: 1; display: flex; flex-direction: column; gap: 3px; font-size: 12px; color: #6b7280; }
.start-text b { font-size: 14px; color: #1f2937; }
.ready-banner { justify-content: space-between; background: #fffaf0; border: 1px solid #ffe7ba; }
.ready-banner > div { display: flex; flex-direction: column; gap: 3px; font-size: 12px; color: #8c6b3a; }
.ready-banner b { font-size: 14px; color: #5a3d12; }
.live-banner { background: #f0fdf4; border: 1px solid #bbf7d0; }
.live-dot { width: 10px; height: 10px; border-radius: 50%; background: #22c55e; box-shadow: 0 0 0 4px rgba(34,197,94,.15); flex-shrink: 0; }
.live-text { flex: 1; display: flex; flex-direction: column; gap: 2px; font-size: 12px; color: #4d7c5a; }
.live-text b { font-size: 14px; color: #14532d; }
.ended-panel { background: #f7f8fa; border: 1px solid #eceff3; border-radius: 8px; padding: 12px 15px; color: #6b7280; font-size: 12px; margin-bottom: 10px; }
.ended-panel i { color: #9ca3af; margin-right: 5px; }
.timeline { margin-top: 14px; border-top: 1px solid #f0f2f5; padding-top: 4px; }
.timeline-row { display: flex; align-items: center; gap: 12px; padding: 12px 2px; border-bottom: 1px dashed #eef1f5; }
.timeline-row:last-child { border-bottom: none; }
.timeline-index { width: 28px; height: 28px; border-radius: 50%; background: #f1f5f9; color: #94a3b8; display: flex; align-items: center; justify-content: center; font-size: 13px; font-weight: 600; flex-shrink: 0; }
.timeline-index.open { background: #22c55e; color: #fff; }
.timeline-index.closed { background: #dbe3ee; color: #5c6b82; }
.timeline-main { flex: 1; min-width: 0; }
.timeline-title { font-size: 14px; font-weight: 600; color: #303133; }
.timeline-meta { font-size: 12px; color: #9ca3af; margin-top: 2px; }
.timeline-side { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.refresh-note { font-size: 12px; color: #22a06b; }
.progress-dots { display: flex; align-items: center; gap: 5px; }
.progress-dot { width: 9px; height: 9px; border-radius: 50%; background: #e5e7eb; }
.progress-dot.done { background: #22c55e; }
.progress-text { margin-left: 5px; font-size: 12px; color: #606266; }
.weak-tag { display: inline-block; font-size: 11px; color: #b45309; background: #fff7e6; border: 1px solid #ffe7ba; padding: 1px 6px; border-radius: 10px; margin: 2px 4px 2px 0; }
.good-text { color: #16a34a; font-size: 12px; }
.muted { color: #9ca3af; font-size: 12px; }
.quick-card { position: sticky; top: 20px; }
.quick-row { display: flex; flex-direction: column; gap: 4px; padding: 8px 0; border-bottom: 1px solid #f3f5f9; font-size: 12px; color: #9ca3af; }
.quick-row b { color: #303133; font-size: 12px; font-weight: 500; word-break: break-all; }
.quick-row code { color: #1677ff; background: #f0f7ff; padding: 3px 5px; border-radius: 4px; font-size: 11px; }
.quick-tip { font-size: 11px; color: #909399; line-height: 1.6; margin: 12px 0; background: #fafbfc; border-radius: 6px; padding: 8px 9px; }
.quick-tip i { color: #1677ff; margin-right: 4px; }
.btn-block { width: 100%; }
.qstat-block { margin-top: 16px; padding-top: 13px; border-top: 1px solid #eef2f7; }
.qstat-title { display: flex; align-items: center; gap: 6px; margin-bottom: 8px; font-size: 13px; font-weight: 650; color: #303133; }
.qstat-title i { color: #2563eb; }
.qstat-title span { font-size: 11px; font-weight: 400; color: #9ca3af; margin-left: 4px; }
.qstat-table { width: 100%; min-width: 0; table-layout: fixed; }
.qstat-table th, .qstat-table td { white-space: normal; word-break: break-word; padding: 7px 10px; vertical-align: top; font-size: 12px; }
.qstat-table th { font-size: 11px; }
.qstat-kp { font-size: 12px; font-weight: 600; color: #303133; line-height: 1.5; }
.qstat-type { margin-top: 2px; font-size: 11px; color: #9ca3af; }
.qstat-stem { color: #4b5563; line-height: 1.65; font-size: 12px; }
.qstat-weak { background: #fffcf5; }
.qstat-weak-text { color: #b45309; font-weight: 600; }
.empty-box { padding: 30px; }
.empty-tip { text-align: center; color: #9ca3af; font-size: 13px; }
@media (max-width: 1150px) { .cm-layout { grid-template-columns: 1fr; } .quick-card { position: static; } .stat-grid { grid-template-columns: repeat(2, 1fr); } }
</style>

<template>
  <div class="ch-page">
    <div class="ch-hero">
      <div>
        <div class="ch-crumb"><i class="fa-solid fa-chalkboard-user"></i> 影像科课堂教学</div>
        <h1>课堂教学</h1>
        <p>教师按课堂进度发布随堂测评。请在当前开放的小节内作答，提交后查看个人反馈与薄弱知识点。</p>
      </div>
      <div class="ch-user-card">
        <div class="ch-avatar">{{ userStore.name?.slice(0, 1) || '学' }}</div>
        <div>
          <div class="ch-user-name">{{ userStore.name || '学生' }}</div>
          <div class="ch-user-meta">参课学员 · 学号 {{ userStore.examNumber }}</div>
        </div>
      </div>
    </div>

    <div v-if="!ready" class="card ch-empty"><i class="fa-solid fa-spinner fa-spin"></i> 加载课堂教学…</div>
    <div v-else-if="!studentCtx" class="card ch-empty">
      <div class="ch-empty-icon"><i class="fa-solid fa-user-group"></i></div>
      <div class="ch-empty-title">当前账号尚未被加入课堂教学活动</div>
      <div class="ch-empty-desc">请联系教师在管理端「影像科课堂教学」中将你添加为参课学员。</div>
    </div>
    <template v-else>
      <div v-if="!activities.length" class="card ch-empty">
        <div class="ch-empty-icon"><i class="fa-solid fa-inbox"></i></div>
        <div class="ch-empty-title">暂无课堂教学</div>
        <div class="ch-empty-desc">教师发布课堂教学后会出现在这里。</div>
      </div>
      <div v-else class="ch-list">
        <div v-for="a in activities" :key="a.id" class="ch-card card">
          <div class="ch-card-main">
            <div class="ch-card-top">
              <span class="status-pill" :class="a.status">{{ statusText(a.status) }}</span>
              <span class="ch-class">{{ memberFor(a)?.name }} · {{ memberFor(a)?.studentNo }}</span>
              <span class="ch-time">{{ a.status === 'ongoing' ? a.startedAt : a.updatedAt }}</span>
            </div>
            <div class="ch-title">{{ a.title }}</div>
            <div class="ch-case-line">
              <i class="fa-solid fa-image"></i>
              <span>{{ safeSampleTitle(a) }}</span>
              <span v-if="a.reportSampleId" class="ch-case-code">{{ a.reportSampleId }}</span>
            </div>
            <div class="ch-meta-row">
              <span><i class="fa-solid fa-layer-group"></i> {{ sectionsForReport(a).length }} 个小节 · {{ questionsForReport(a).length }} 题</span>
              <span v-if="a.status === 'ongoing' && getOpenSection(a)"><i class="fa-solid fa-lock-open"></i> 当前开放：{{ getOpenSection(a).title }}</span>
              <span v-else-if="a.status === 'ongoing'"><i class="fa-regular fa-clock"></i> 等待教师开放下一小节</span>
              <span v-else-if="a.status === 'ready'"><i class="fa-regular fa-clock"></i> 教师尚未开始课堂</span>
              <span v-else><i class="fa-solid fa-circle-check"></i> 本轮课堂已结束</span>
            </div>
          </div>
          <div class="ch-card-side">
            <template v-if="a.status === 'ongoing'">
              <button v-if="getOpenSection(a) || hasAnySubmission(a)" class="btn btn-primary ch-action" @click="goQuiz(a)">
                <i class="fa-solid fa-pen-to-square"></i>
                {{ getOpenSection(a) && !isSubmitted(a, getOpenSection(a).id) ? '进入作答' : '查看作答' }}
              </button>
              <button v-if="hasAnySubmission(a)" class="btn ch-action" @click="goResult(a)"><i class="fa-solid fa-clipboard-list"></i> 查看个人结果</button>
              <div v-if="!getOpenSection(a) && !hasAnySubmission(a)" class="ch-wait"><i class="fa-regular fa-clock"></i> 等待教师开放小节</div>
              <div v-else-if="!hasAnySubmission(a)" class="ch-wait"><i class="fa-regular fa-clock"></i> 完成当前小节后查看结果</div>
            </template>
            <template v-else-if="hasAnySubmission(a)">
              <button class="btn ch-action" @click="goResult(a)"><i class="fa-solid fa-clipboard-list"></i> 查看个人结果</button>
            </template>
            <template v-else>
              <div class="ch-wait muted">未参与</div>
            </template>
            <div v-if="a.status === 'ongoing' && submittedCount(a)" class="ch-progress">已提交 {{ submittedCount(a) }} / {{ sectionsForReport(a).length }} 小节</div>
          </div>
        </div>
      </div>
      <div class="ch-foot-note"><i class="fa-solid fa-circle-info"></i> 「课堂教学」用于教师组织的课堂随堂测评；原有「影像报告书写训练」仍可在首页「功能操作」中进入，二者互不影响。</div>
    </template>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useUserStore } from '@/stores/user'
import { getImagingSample, studentTitleOf } from '@ai-sp/shared/imaging'
import {
  loadClassroomState, saveClassroomState, resolveStudent, studentOf, sortedSections, sectionsForReport, questionsForReport, submittedSectionIds,
  advanceStaticDemoSection, isStaticProduction
} from '@ai-sp/shared/classroom'

const router = useRouter()
const userStore = useUserStore()
const state = ref(null)
const ready = ref(false)
let timer = null

async function refresh() {
  try {
    const fresh = await loadClassroomState({ force: true })
    // 静态托管没有教师端共享状态：学员提交当前小节后，自动进入下一待开放小节。
    if (isStaticProduction()) {
      let changed = false
      for (const a of fresh.activities || []) {
        const m = studentOf(a, identity.value)
        if (m && advanceStaticDemoSection(a, m.id)) changed = true
      }
      if (changed) await saveClassroomState(fresh)
    }
    state.value = fresh
  } catch { /* silent */ }
  ready.value = true
}
onMounted(() => { refresh(); timer = setInterval(refresh, 2500) })
onUnmounted(() => { if (timer) clearInterval(timer) })

const identity = computed(() => ({ name: userStore.name, examNumber: userStore.examNumber }))
const studentCtx = computed(() => state.value ? resolveStudent(state.value, identity.value) : null)
const activities = computed(() => {
  if (!state.value) return []
  const order = { ongoing: 0, ready: 1, ended: 2 }
  return state.value.activities.filter(a => a.status !== 'draft' && studentOf(a, identity.value))
    .sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9))
})

const getOpenSection = (a) => sortedSections(a).find(s => s.status === 'open') || null
const memberFor = (a) => studentOf(a, identity.value)
const hasAnySubmission = (a) => submittedSectionIds(a, memberFor(a)?.id || '').length > 0
const isSubmitted = (a, secId) => submittedSectionIds(a, memberFor(a)?.id || '').includes(secId)
const submittedCount = (a) => submittedSectionIds(a, memberFor(a)?.id || '').length

function safeSampleTitle(a) {
  const s = getImagingSample(a.reportSampleId)
  return s ? studentTitleOf(s) : (a.reportTitle || '影像报告题目')
}
function statusText(status) { return { ready: '待开始', ongoing: '进行中', ended: '已结束' }[status] || status }
function goQuiz(a) { router.push({ name: 'classroomQuiz', params: { id: a.id } }) }
function goResult(a) { router.push({ name: 'classroomResult', params: { id: a.id } }) }
</script>

<style scoped>
.ch-page { max-width: 1180px; margin: 0 auto; display: flex; flex-direction: column; gap: 18px; }
.ch-hero { display: flex; justify-content: space-between; align-items: center; gap: 24px; padding: 22px 26px; border-radius: 14px; background: linear-gradient(115deg, #eff6ff 0%, #f8fbff 55%, #ffffff 100%); border: 1px solid #dbeafe; }
.ch-crumb { font-size: 12px; color: #2563eb; letter-spacing: .5px; }
.ch-crumb i { margin-right: 5px; }
.ch-hero h1 { margin: 8px 0 7px; font-size: 26px; font-weight: 700; color: #172554; }
.ch-hero p { margin: 0; font-size: 13px; color: #64748b; line-height: 1.7; max-width: 660px; }
.ch-user-card { display: flex; align-items: center; gap: 11px; background: #fff; border: 1px solid #e0eaff; border-radius: 12px; padding: 10px 15px; box-shadow: 0 3px 10px rgba(37,99,235,.06); flex-shrink: 0; }
.ch-avatar { width: 38px; height: 38px; border-radius: 50%; background: #2563eb; color: #fff; display: flex; align-items: center; justify-content: center; font-size: 16px; font-weight: 600; }
.ch-user-name { font-size: 14px; font-weight: 650; color: #1e293b; }
.ch-user-meta { font-size: 11px; color: #94a3b8; margin-top: 3px; }
.ch-empty { padding: 46px 20px; text-align: center; color: #64748b; font-size: 13px; }
.ch-empty-icon { font-size: 32px; color: #bfdbfe; margin-bottom: 10px; }
.ch-empty-title { font-size: 15px; font-weight: 600; color: #475569; }
.ch-empty-desc { margin-top: 6px; font-size: 12px; color: #94a3b8; }
.ch-list { display: flex; flex-direction: column; gap: 14px; }
.ch-card { display: flex; align-items: center; gap: 20px; padding: 18px 22px; border-radius: 12px; border: 1px solid #e7eef9; transition: box-shadow .15s, border-color .15s; }
.ch-card:hover { border-color: #bcd4f8; box-shadow: 0 6px 18px rgba(37,99,235,.07); }
.ch-card-main { flex: 1; min-width: 0; }
.ch-card-top { display: flex; align-items: center; gap: 9px; margin-bottom: 8px; }
.status-pill { font-size: 11px; padding: 2px 8px; border-radius: 10px; font-weight: 500; }
.status-pill.ongoing { background: #dcfce7; color: #15803d; }
.status-pill.ready { background: #fef3c7; color: #b45309; }
.status-pill.ended { background: #f1f5f9; color: #64748b; }
.ch-class { font-size: 11px; color: #64748b; }
.ch-time { margin-left: auto; font-size: 11px; color: #a0aec0; }
.ch-title { font-size: 17px; font-weight: 650; color: #1e293b; margin-bottom: 7px; }
.ch-case-line { display: flex; align-items: center; gap: 6px; font-size: 12px; color: #64748b; }
.ch-case-line i { color: #60a5fa; }
.ch-case-code { font-size: 11px; color: #94a3b8; background: #f1f5f9; border-radius: 4px; padding: 1px 5px; margin-left: 3px; }
.ch-meta-row { display: flex; flex-wrap: wrap; gap: 7px 20px; margin-top: 10px; font-size: 12px; color: #8c8c8c; }
.ch-meta-row i { margin-right: 4px; color: #a5b4c8; }
.ch-card-side { width: 190px; flex-shrink: 0; display: flex; flex-direction: column; align-items: stretch; gap: 7px; }
.ch-action { width: 100%; }
.ch-action i { margin-right: 5px; }
.ch-wait { text-align: center; font-size: 12px; color: #8c8c8c; padding: 8px 4px; }
.ch-wait.muted { color: #b0b8c4; }
.ch-progress { text-align: center; font-size: 11px; color: #1677ff; }
.ch-foot-note { font-size: 12px; color: #94a3b8; padding: 2px 2px 8px; }
.ch-foot-note i { margin-right: 4px; }
@media (max-width: 760px) { .ch-hero { flex-direction: column; align-items: flex-start; } .ch-card { flex-direction: column; align-items: stretch; } .ch-card-side { width: 100%; } }
</style>

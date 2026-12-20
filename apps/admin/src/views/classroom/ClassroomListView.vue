<template>
  <div class="classroom-page">
    <div class="page-head">
      <div>
        <h2 class="page-title">影像科课堂教学</h2>
        <p class="page-desc">面向影像科课堂教学的随堂测评。在课堂活动中直接添加学员、绑定影像报告题目并编排小节，学生作答后查看个人反馈与课堂学情报告。</p>
      </div>
      <div class="head-actions">
        <button class="btn btn-primary" @click="router.push({ name: 'classroomActivityNew' })"><i class="fa-solid fa-plus"></i> 新建课堂教学</button>
      </div>
    </div>

    <div class="summary-grid">
      <div class="summary-card">
        <div class="summary-icon blue"><i class="fa-solid fa-chalkboard-user"></i></div>
        <div><div class="summary-value">{{ state?.activities.length || 0 }}</div><div class="summary-label">课堂教学</div></div>
      </div>
      <div class="summary-card">
        <div class="summary-icon green"><i class="fa-solid fa-tower-broadcast"></i></div>
        <div><div class="summary-value">{{ countBy('ongoing') }}</div><div class="summary-label">进行中</div></div>
      </div>
      <div class="summary-card">
        <div class="summary-icon purple"><i class="fa-solid fa-clock-rotate-left"></i></div>
        <div><div class="summary-value">{{ countBy('ended') }}</div><div class="summary-label">已结束</div></div>
      </div>
      <div class="summary-card">
        <div class="summary-icon orange"><i class="fa-solid fa-user-group"></i></div>
        <div><div class="summary-value">{{ totalStudentCount }}</div><div class="summary-label">学员人次</div></div>
      </div>
    </div>

    <div class="card filter-card">
      <div class="filter-row">
        <div class="filter-item">
          <label>搜索</label>
          <input class="input" v-model="keyword" placeholder="活动名称 / 影像报告题目">
        </div>
        <div class="filter-item" style="max-width:180px">
          <label>状态</label>
          <select class="select" v-model="statusFilter">
            <option value="">全部</option>
            <option v-for="(label, key) in ACTIVITY_STATUS_TEXT" :key="key" :value="key">{{ label }}</option>
          </select>
        </div>
        <div class="filter-item" style="flex:0 0 auto;min-width:0;margin-left:auto">
          <label>&nbsp;</label>
          <button class="btn" @click="resetFilters">重置</button>
        </div>
      </div>
    </div>

    <div class="card list-card" style="padding:0">
      <div v-if="loading" class="empty-tip">加载中…</div>
      <div v-else-if="!filtered.length" class="empty-tip">暂无符合条件的课堂教学</div>
      <div v-else class="table-wrapper">
        <table class="table">
          <thead>
            <tr>
              <th style="min-width:250px">活动名称</th>
              <th style="min-width:200px">绑定影像报告题目</th>
              <th>学员</th>
              <th>结构</th>
              <th>提交</th>
              <th>状态</th>
              <th>最近更新</th>
              <th style="min-width:240px">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="a in filtered" :key="a.id">
              <td>
                <a class="activity-link" @click="openPrimary(a)">{{ a.title }}</a>
                <div class="subtext">{{ a.id }}</div>
              </td>
              <td>
                <div>{{ a.reportTitle || '—' }}</div>
                <div class="subtext">已绑定 {{ a.reportSampleIds?.length || (a.reportSampleId ? 1 : 0) }} 道影像题目</div>
              </td>
              <td>{{ studentCount(a) }} 人</td>
              <td>{{ sectionsForReport(a).length }} 个小节 · {{ questionsForReport(a).length }} 题</td>
              <td>{{ submittedCount(a) }} / {{ studentCount(a) }}</td>
              <td><span class="badge" :class="statusBadge(a.status)">{{ ACTIVITY_STATUS_TEXT[a.status] }}</span></td>
              <td>{{ a.updatedAt || '—' }}</td>
              <td>
                <div class="action-buttons">
                  <button v-if="a.status !== 'ended'" class="btn btn-sm" @click="router.push({ name: 'classroomActivityEdit', params: { id: a.id } })">编辑</button>
                  <button v-if="a.status === 'ready'" class="btn btn-sm btn-primary" @click="startActivity(a)">开始课堂</button>
                  <button v-if="a.status === 'ongoing' || a.status === 'ended'" class="btn btn-sm btn-primary" @click="router.push({ name: 'classroomMonitor', params: { id: a.id } })">课堂管理</button>
                  <button v-if="a.status !== 'draft'" class="btn btn-sm" @click="router.push({ name: 'classroomMonitor', params: { id: a.id }, query: { tab: 'teach' } })"><i class="fa-solid fa-chalkboard-user"></i> 投屏示教</button>
                  <button v-if="a.status === 'ongoing' || a.status === 'ended'" class="btn btn-sm" @click="router.push({ name: 'classroomReport', params: { id: a.id } })">学情报告</button>
                  <button v-if="a.status === 'ended'" class="btn btn-sm btn-primary" @click="restartDemoActivity(a)"><i class="fa-solid fa-rotate-left"></i> 重启</button>
                  <button v-if="a.status === 'draft' || a.status === 'ready'" class="btn btn-sm btn-danger" @click="removeActivity(a)">删除</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { toast, confirm } from '@ai-sp/shared'
import {
  loadClassroomState, saveClassroomState,
  ACTIVITY_STATUS_TEXT, sortedSections, sectionsForReport, questionsForReport, formatDateTime, restartClassroomForDemo
} from '@ai-sp/shared/classroom'

const router = useRouter()
const state = ref(null)
const loading = ref(true)
const keyword = ref('')
const statusFilter = ref('')
let timer = null

async function refresh() {
  try { state.value = await loadClassroomState({ force: true }) }
  catch (e) { toast.show('课堂数据加载失败：' + (e?.message || ''), 'error') }
  finally { loading.value = false }
}

onMounted(() => { refresh(); timer = setInterval(refresh, 3000) })
onUnmounted(() => { if (timer) clearInterval(timer) })

const filtered = computed(() => {
  const list = state.value?.activities || []
  const kw = keyword.value.trim().toLowerCase()
  return list.filter(a => {
    if (kw && !(`${a.title} ${a.reportTitle} ${(a.reportSampleIds || []).join(' ')}`.toLowerCase().includes(kw))) return false
    if (statusFilter.value && a.status !== statusFilter.value) return false
    return true
  }).slice().sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
})

function countBy(status) { return (state.value?.activities || []).filter(a => a.status === status).length }
const totalStudentCount = computed(() => (state.value?.activities || []).reduce((n, a) => n + studentCount(a), 0))
function resetFilters() { keyword.value = ''; statusFilter.value = '' }
function studentCount(a) { return (a.students || []).length }
function submittedCount(a) {
  const secIds = new Set(sectionsForReport(a).map(s => s.id))
  if (!secIds.size) return 0
  return Object.values(a.submissions || {}).filter(sub => Object.keys(sub.sectionSubmittedAt || {}).some(id => secIds.has(id))).length
}
function statusBadge(status) {
  return { draft: 'badge-info', ready: 'badge-warning', ongoing: 'badge-success', ended: '' }[status] || ''
}
function openPrimary(a) {
  if (a.status === 'draft' || a.status === 'ready') router.push({ name: 'classroomActivityEdit', params: { id: a.id } })
  else if (a.status === 'ongoing') router.push({ name: 'classroomMonitor', params: { id: a.id } })
  else router.push({ name: 'classroomReport', params: { id: a.id } })
}

async function startActivity(a) {
  const fresh = await loadClassroomState({ force: true })
  const target = fresh.activities.find(x => x.id === a.id)
  if (!target || target.status !== 'ready') { await refresh(); return }
  const first = sortedSections(target)[0]
  if (!first) { toast.show('该活动还没有小节，请先编辑', 'warning'); return }
  target.status = 'ongoing'
  first.status = 'open'
  target.currentSectionId = first.id
  target.startedAt = formatDateTime()
  target.updatedAt = target.startedAt
  await saveClassroomState(fresh)
  state.value = fresh
  toast.show('课堂已开始，第一小节已开放', 'success')
  router.push({ name: 'classroomMonitor', params: { id: target.id } })
}

async function restartDemoActivity(a) {
  const ok = await confirm(`确定重启「${a.title}」吗？将清空本次课堂的学员作答和提交进度，并恢复为第一小节重新开放；题目、学员和影像设置保留。`)
  if (!ok) return
  const fresh = await loadClassroomState({ force: true })
  const target = fresh.activities.find(x => x.id === a.id)
  if (!target) { await refresh(); return }
  restartClassroomForDemo(target)
  await saveClassroomState(fresh)
  state.value = fresh
  toast.show('已重启：第一小节已重新开放，可开始新一轮课堂', 'success')
  router.push({ name: 'classroomMonitor', params: { id: target.id } })
}

async function removeActivity(a) {
  const ok = await confirm(`确定删除课堂活动「${a.title}」吗？活动中的作答数据将一并删除。`)
  if (!ok) return
  const fresh = await loadClassroomState({ force: true })
  fresh.activities = fresh.activities.filter(x => x.id !== a.id)
  await saveClassroomState(fresh)
  state.value = fresh
  toast.show('活动已删除', 'success')
}
</script>

<style scoped>
.classroom-page { display: flex; flex-direction: column; gap: 16px; }
.page-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; }
.page-title { margin: 0 0 6px; font-size: 22px; font-weight: 650; color: #1f2937; }
.page-desc { margin: 0; font-size: 13px; color: #6b7280; line-height: 1.6; max-width: 820px; }
.head-actions { display: flex; gap: 10px; flex-shrink: 0; }
.head-actions .btn i { margin-right: 5px; }
.summary-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; }
.summary-card { background: #fff; border-radius: 10px; padding: 16px 18px; display: flex; align-items: center; gap: 14px; box-shadow: var(--card-shadow); }
.summary-icon { width: 42px; height: 42px; border-radius: 10px; display: flex; align-items: center; justify-content: center; font-size: 18px; }
.summary-icon.blue { background: #e6f4ff; color: #1677ff; }
.summary-icon.green { background: #f0fdf4; color: #16a34a; }
.summary-icon.purple { background: #f3e8ff; color: #7c3aed; }
.summary-icon.orange { background: #fff7ed; color: #ea580c; }
.summary-value { font-size: 22px; font-weight: 700; color: #111827; line-height: 1.2; }
.summary-label { font-size: 12px; color: #6b7280; margin-top: 2px; }
.filter-card { padding: 16px 18px; }
.list-card { overflow: hidden; }
.empty-tip { text-align: center; padding: 48px 20px; color: #909399; font-size: 13px; }
.activity-link { color: #1f2937; font-weight: 600; cursor: pointer; text-decoration: none; }
.activity-link:hover { color: #1677ff; }
.subtext { font-size: 11px; color: #9ca3af; margin-top: 3px; }
.action-buttons { display: flex; flex-wrap: wrap; gap: 6px; }
@media (max-width: 1100px) { .summary-grid { grid-template-columns: repeat(2, 1fr); } .page-head { flex-direction: column; } }
</style>

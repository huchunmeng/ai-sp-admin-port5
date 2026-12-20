<template>
  <div v-if="activity" class="cr-page">
    <div class="cr-top card no-print">
      <div class="cr-top-left">
        <button v-if="!shareMode" class="btn" @click="router.push({ name: 'classroomMonitor', params: { id: activity.id } })"><i class="fa-solid fa-arrow-left"></i> 返回课堂</button>
        <div>
          <div class="cr-title-row">
            <h2 class="page-title">课堂学情报告</h2>
            <span class="badge badge-info">只读</span>
          </div>
          <div class="cr-sub">{{ activity.title }} · {{ activity.students?.length || 0 }} 名学员 · {{ activity.reportTitle || '—' }}</div>
        </div>
      </div>
      <div class="cr-top-actions">
        <button class="btn" @click="refresh"><i class="fa-solid fa-rotate"></i> 刷新</button>
        <button class="btn" @click="showDemoAnalysis = !showDemoAnalysis"><i class="fa-solid fa-wand-magic-sparkles"></i> {{ showDemoAnalysis ? '隐藏演示分析' : '演示分析' }}</button>
        <button class="btn btn-primary" @click="copyShareLink"><i class="fa-solid fa-link"></i> 复制分享链接</button>
      </div>
    </div>

    <div v-if="shareMode" class="share-note card">
      <i class="fa-solid fa-shield-halved"></i> 本页为课堂学情报告的只读分享页，可免登录查看；无需编辑或控制课堂进度。
    </div>

    <section v-if="showDemoAnalysis" class="card report-card ai-insight ai-demo">
      <div class="ai-head">
        <div>
          <h3><i class="fa-solid fa-robot"></i> AI 课堂学情分析</h3>
          <p>使用《题目设置-教创新赛》中的假设性课堂测评文案</p>
        </div>
        <span class="badge badge-warning">演示数据</span>
      </div>
      <div class="ai-paras">
        <p v-for="(line, i) in demoAnalysisParagraphs" :key="i"><b>{{ i + 1 }}、</b>{{ line }}</p>
      </div>
      <div class="ai-demo-note"><i class="fa-solid fa-circle-info"></i> 演示文案，不代表当前课堂的真实作答统计。</div>
    </section>

    <div v-if="!summary.submittedCount" class="card empty-report">
      <div class="empty-report-icon"><i class="fa-solid fa-chart-simple"></i></div>
      <div class="empty-report-title">暂无学生提交</div>
      <div class="empty-report-desc">学生在训练端提交当前小节后，这里会自动生成课堂学情报告。</div>
    </div>
    <template v-else>
      <!-- 关键指标 -->
      <div class="report-stat-grid">
        <div class="report-stat card">
          <div class="rs-label"><i class="fa-solid fa-user-check"></i> 参与情况</div>
          <div class="rs-value">{{ summary.submittedCount }}<span> / {{ summary.totalStudents }} 人</span></div>
          <div class="rs-sub">参与率 {{ pct(summary.participationRate) }}</div>
        </div>
        <div class="report-stat card">
          <div class="rs-label"><i class="fa-solid fa-star-half-stroke"></i> 平均得分</div>
          <div class="rs-value">{{ summary.averageScore }}<span> / {{ summary.maxScore }}</span></div>
          <div class="rs-sub">按已提交学生统计</div>
        </div>
        <div class="report-stat card">
          <div class="rs-label"><i class="fa-solid fa-gauge-high"></i> 平均正确率</div>
          <div class="rs-value">{{ pct(summary.averageAccuracy) }}</div>
          <div class="rs-sub">各学生正确率均值</div>
        </div>
        <div class="report-stat card">
          <div class="rs-label"><i class="fa-solid fa-triangle-exclamation"></i> 薄弱知识点</div>
          <div class="rs-value">{{ summary.weakKnowledgePoints.length }}<span> 个</span></div>
          <div class="rs-sub">掌握度低于 {{ Math.round(WEAK_KNOWLEDGE_THRESHOLD * 100) }}%</div>
        </div>
      </div>

      <section v-if="insight" class="card report-card ai-insight">
        <div class="ai-head">
          <div>
            <h3><i class="fa-solid fa-robot"></i> AI 课堂学情分析</h3>
            <p>根据已提交的课堂作答自动生成</p>
          </div>
          <span class="badge badge-info">实测数据</span>
        </div>
        <div class="ai-paras">
          <p v-for="(line, i) in insight.paragraphs" :key="i"><b>{{ i + 1 }}、</b>{{ line }}</p>
        </div>
        <div v-if="insight.featureGroups.length" class="feature-groups">
          <div v-for="g in insight.featureGroups" :key="g.label" class="feature-group">
            <div class="feature-group-title">
              <b>{{ g.label }} · 各征象识别率</b>
              <span>有效作答 {{ g.answeredCount }} 人次</span>
            </div>
            <div v-for="s in g.stats" :key="s.key" class="feature-row">
              <span class="feature-name">{{ s.text }}</span>
              <div class="feature-bar"><div class="feature-bar-inner" :class="{ weak: s.chosenRate < WEAK_KNOWLEDGE_THRESHOLD }" :style="{ width: pct(s.chosenRate) }"></div></div>
              <span class="feature-rate" :class="{ weak: s.chosenRate < WEAK_KNOWLEDGE_THRESHOLD }">{{ pct(s.chosenRate) }}</span>
            </div>
          </div>
        </div>
      </section>

      <!-- 知识点掌握 -->
      <section class="card report-card">
        <div class="report-card-head">
          <div><h3>知识点掌握情况</h3><p>按题目所属知识点汇总；掌握度低于 {{ Math.round(WEAK_KNOWLEDGE_THRESHOLD * 100) }}% 标为薄弱知识点。</p></div>
        </div>
        <div class="kp-grid">
          <div v-for="kp in summary.knowledgePoints" :key="kp.name" class="kp-card" :class="{ weak: kp.weak }">
            <div class="kp-head">
              <span class="kp-name">{{ kp.name }}</span>
              <span class="badge" :class="kp.weak ? 'badge-error' : 'badge-success'">{{ kp.weak ? '薄弱知识点' : '掌握良好' }}</span>
            </div>
            <div class="kp-bar-wrap"><div class="kp-bar" :class="{ weak: kp.weak }" :style="{ width: pct(kp.accuracy) }"></div></div>
            <div class="kp-meta"><b>{{ pct(kp.accuracy) }}</b><span>{{ kp.questionCount }} 题 · 参与 {{ kp.answeredCount }} 人次</span></div>
            <div v-if="kp.weakStudents.length" class="kp-weak-list">
              <span class="kp-weak-label">薄弱学生：</span>
              <span v-for="s in kp.weakStudents" :key="s.studentId" class="mini-name">{{ s.name }}</span>
            </div>
            <div v-else class="kp-weak-list muted">暂无薄弱学生</div>
          </div>
        </div>
      </section>

      <div class="report-two-col">
        <!-- 逐题分析 -->
        <section class="card report-card">
          <div class="report-card-head"><div><h3>逐题分析</h3><p>正确率低于 {{ Math.round(WEAK_KNOWLEDGE_THRESHOLD * 100) }}% 的题目标为薄弱题，可作为课堂重点讲评。</p></div></div>
          <div class="table-wrapper">
            <table class="table question-table">
              <thead><tr><th style="width:64px">题号</th><th>知识点 / 题型</th><th>题干</th><th style="width:110px">正确率</th><th style="width:96px">平均分</th></tr></thead>
              <tbody>
                <tr v-for="q in summary.questions" :key="q.id" :class="{ 'weak-row': q.weak }">
                  <td><b>{{ q.index }}</b></td>
                  <td><div class="q-kp">{{ q.knowledgePoint }}</div><div class="q-type-text">{{ QUESTION_TYPE_MAP[q.type]?.label || q.type }}</div></td>
                  <td class="q-stem-cell">{{ q.stem }}</td>
                  <td><div class="mini-bar"><div class="mini-bar-inner" :class="{ weak: q.weak }" :style="{ width: pct(q.accuracy) }"></div></div><span :class="q.weak ? 'weak-text' : ''">{{ pct(q.accuracy) }}</span></td>
                  <td>{{ q.avgScore }} / {{ q.score }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- 学生学情 -->
        <section class="card report-card">
          <div class="report-card-head"><div><h3>学生个人结果</h3><p>按得分从低到高排列，便于定位需重点关注的学生。</p></div></div>
          <div class="student-list">
            <div v-for="r in summary.rows" :key="r.studentId" class="student-row">
              <div class="student-avatar">{{ r.name.slice(0, 1) }}</div>
              <div class="student-main">
                <div class="student-name-line"><b>{{ r.name }}</b><span class="student-no">{{ r.studentNo }}</span><span class="student-score">{{ r.totalScore }} 分</span></div>
                <div class="student-sub-line">正确率 {{ pct(r.accuracy) }}<template v-if="r.weakKps.length"> · 薄弱：<span class="weak-text">{{ r.weakKps.join('、') }}</span></template></div>
              </div>
            </div>
          </div>
        </section>
      </div>

      <div class="report-foot">报告生成时间：{{ generatedAt }} · 数据来源：学生课堂作答提交 · 自动汇总</div>
    </template>
  </div>
  <div v-else class="card empty-box"><div class="empty-tip">加载学情报告…</div></div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { toast } from '@ai-sp/shared'
import {
  QUESTION_TYPE_MAP, WEAK_KNOWLEDGE_THRESHOLD,
  loadClassroomState, activityOf, summarizeActivity, buildLearningAnalysis
} from '@ai-sp/shared/classroom'

const route = useRoute()
const router = useRouter()
const state = ref(null)
let timer = null

async function refresh() {
  try { state.value = await loadClassroomState({ force: true }) }
  catch (e) { toast.show('学情报告加载失败：' + (e?.message || ''), 'error') }
}
onMounted(() => { refresh(); timer = setInterval(refresh, 3000) })
onUnmounted(() => { if (timer) clearInterval(timer) })

const activity = computed(() => state.value ? activityOf(state.value, route.params.id) : null)
const summary = computed(() => activity.value ? summarizeActivity(activity.value) : {
  submittedCount: 0, totalStudents: 0, participationRate: 0, averageScore: 0, maxScore: 0,
  averageAccuracy: 0, rows: [], knowledgePoints: [], questions: [], weakKnowledgePoints: []
})
const shareMode = computed(() => route.query.share === '1')
const showDemoAnalysis = ref(route.query.demo === '1')
const demoAnalysisParagraphs = [
  '通过三个小节的互动测评发现，全班对冠状动脉解剖定位、斑块性质判断及狭窄程度分级等基础知识掌握较好，整体答题正确率较高。',
  '进一步分析发现，学生对冠状动脉高危斑块征象的识别能力相对薄弱，其中餐巾环征（Napkin-ring sign）的理解和识别正确率最低，提示学生对高危斑块的影像特征及其形成机制认识不足。'
]
const insight = computed(() => activity.value && summary.value.submittedCount ? buildLearningAnalysis(activity.value, summary.value) : null)
const generatedAt = ref('')
function pct(n) { return `${Math.round((n || 0) * 100)}%` }

async function copyShareLink() {
  const url = `${location.origin}${location.pathname}#/classroom-activities/${activity.value.id}/report?share=1`
  try {
    await navigator.clipboard.writeText(url)
    toast.show('学情报告分享链接已复制，可免登录只读查看', 'success')
  } catch {
    toast.show('复制失败，请手动复制：' + url, 'warning')
  }
}
generatedAt.value = new Date().toLocaleString('zh-CN', { hour12: false })
</script>

<style scoped>
.cr-page { display: flex; flex-direction: column; gap: 16px; }
.cr-top { display: flex; justify-content: space-between; align-items: center; gap: 16px; padding: 15px 20px; }
.cr-top-left { display: flex; align-items: center; gap: 14px; min-width: 0; }
.cr-title-row { display: flex; align-items: center; gap: 10px; }
.page-title { margin: 0; font-size: 20px; font-weight: 650; color: #1f2937; }
.cr-sub { margin-top: 4px; font-size: 12px; color: #909399; }
.cr-top-actions { display: flex; gap: 8px; flex-shrink: 0; }
.cr-top-actions .btn i { margin-right: 5px; }
.share-note { padding: 10px 16px; background: #f0f9ff; border: 1px solid #d6ecff; color: #3b6c9e; font-size: 12px; border-radius: 8px; }
.share-note i { margin-right: 6px; }
.report-stat-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; }
.report-stat { padding: 16px 18px; }
.rs-label { font-size: 12px; color: #8c8c8c; }
.rs-label i { margin-right: 5px; color: #a6b1c2; }
.rs-value { margin-top: 8px; font-size: 26px; font-weight: 700; color: #111827; line-height: 1.2; }
.rs-value span { font-size: 13px; font-weight: 400; color: #9ca3af; }
.rs-sub { margin-top: 5px; font-size: 11px; color: #a0aec0; }
.report-card { padding: 18px 20px; }
.report-card-head { margin-bottom: 12px; }
.report-card-head h3 { margin: 0; font-size: 15px; font-weight: 650; color: #1f2937; }
.report-card-head p { margin: 4px 0 0; font-size: 12px; color: #9ca3af; }
.ai-insight { border: 1px solid #dbeafe; background: linear-gradient(135deg, #f8fcff 0%, #f4f8ff 100%); }
.ai-demo { border-style: dashed; border-color: #f2d7a1; background: #fffdf7; }
.ai-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 10px; }
.ai-head h3 { margin: 0; font-size: 15px; font-weight: 650; color: #1e3a8a; }
.ai-head h3 i { margin-right: 5px; color: #2563eb; }
.ai-head p { margin: 4px 0 0; font-size: 12px; color: #7c8da6; }
.ai-paras p { margin: 8px 0; font-size: 13px; line-height: 1.85; color: #334155; }
.ai-paras b { color: #2563eb; font-weight: 650; }
.ai-demo .ai-paras p { color: #5c4a2c; }
.ai-demo .ai-paras b { color: #b45309; }
.ai-demo-note { margin-top: 9px; font-size: 11px; color: #a07a31; }
.ai-demo-note i { margin-right: 4px; }
.feature-groups { margin-top: 14px; padding-top: 12px; border-top: 1px dashed #cbdff5; }
.feature-group + .feature-group { margin-top: 14px; }
.feature-group-title { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; margin-bottom: 8px; font-size: 12px; color: #334155; }
.feature-group-title span { font-size: 11px; color: #94a3b8; }
.feature-row { display: flex; align-items: center; gap: 10px; padding: 4px 0; }
.feature-name { flex: 0 0 300px; font-size: 12px; color: #475569; }
.feature-bar { flex: 1; height: 7px; border-radius: 4px; background: #e2ecf8; overflow: hidden; }
.feature-bar-inner { height: 100%; border-radius: 4px; background: #2563eb; }
.feature-bar-inner.weak { background: #f59e0b; }
.feature-rate { flex: 0 0 46px; text-align: right; font-size: 12px; font-weight: 600; color: #1d4ed8; }
.feature-rate.weak { color: #b45309; }
.kp-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; }
.kp-card { border: 1px solid #e9eef5; border-radius: 8px; padding: 12px 14px; background: #fbfdff; }
.kp-card.weak { border-color: #fde2b8; background: #fffcf7; }
.kp-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.kp-name { font-size: 13px; font-weight: 600; color: #303133; }
.kp-bar-wrap { height: 6px; background: #eef2f7; border-radius: 3px; margin-top: 11px; overflow: hidden; }
.kp-bar { height: 100%; background: #22c55e; border-radius: 3px; }
.kp-bar.weak { background: #f59e0b; }
.kp-meta { display: flex; align-items: baseline; gap: 10px; margin-top: 6px; }
.kp-meta b { font-size: 16px; color: #1f2937; }
.kp-meta span { font-size: 11px; color: #9ca3af; }
.kp-weak-list { margin-top: 8px; font-size: 11px; line-height: 1.8; }
.kp-weak-label { color: #9ca3af; }
.mini-name { display: inline-block; background: #fff7e6; color: #b45309; border-radius: 8px; padding: 0 6px; margin: 1px 3px 0 0; }
.muted { color: #9ca3af; }
.report-two-col { display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(300px, 0.85fr); gap: 16px; align-items: start; }
.question-table { width: 100%; min-width: 0; table-layout: fixed; }
.question-table th, .question-table td { white-space: normal; word-break: break-word; }
.question-table th:nth-child(2) { width: 150px; }
.question-table td { vertical-align: top; font-size: 12px; }
.q-kp { font-weight: 600; color: #303133; font-size: 12px; }
.q-type-text { font-size: 11px; color: #9ca3af; margin-top: 3px; }
.q-stem-cell { color: #4b5563; line-height: 1.65; max-width: 460px; }
.weak-row { background: #fffcf5; }
.mini-bar { width: 70px; height: 5px; background: #eef2f7; border-radius: 3px; overflow: hidden; display: inline-block; margin-right: 6px; vertical-align: middle; }
.mini-bar-inner { height: 100%; background: #22c55e; border-radius: 3px; }
.mini-bar-inner.weak { background: #f59e0b; }
.weak-text { color: #b45309; }
.student-list { max-height: 590px; overflow-y: auto; padding-right: 3px; }
.student-row { display: flex; align-items: center; gap: 10px; padding: 9px 0; border-bottom: 1px solid #f3f5f9; }
.student-avatar { width: 29px; height: 29px; border-radius: 50%; background: #eef4fc; color: #1677ff; display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 600; flex-shrink: 0; }
.student-main { flex: 1; min-width: 0; }
.student-name-line { display: flex; align-items: center; gap: 6px; font-size: 12px; color: #303133; }
.student-no { color: #a0aec0; font-size: 11px; }
.student-score { margin-left: auto; font-weight: 600; color: #303133; }
.student-sub-line { margin-top: 3px; font-size: 11px; color: #9ca3af; }
.report-foot { text-align: center; font-size: 11px; color: #a0aec0; padding: 4px 0 2px; }
.empty-report { padding: 44px 20px; text-align: center; }
.empty-report-icon { font-size: 30px; color: #cbd5e1; }
.empty-report-title { margin-top: 8px; font-size: 15px; font-weight: 600; color: #606266; }
.empty-report-desc { margin-top: 4px; font-size: 12px; color: #9ca3af; }
.empty-box { padding: 30px; }
.empty-tip { text-align: center; color: #9ca3af; }
@media (max-width: 1100px) { .report-stat-grid { grid-template-columns: repeat(2, 1fr); } .report-two-col { grid-template-columns: 1fr; } .kp-grid { grid-template-columns: 1fr; } }
</style>

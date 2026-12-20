<template>
  <div v-if="activity" class="ce-page">
    <div class="ce-topbar card">
      <div class="ce-topbar-left">
        <button class="btn" @click="goBack"><i class="fa-solid fa-arrow-left"></i> 返回</button>
        <div>
          <div class="ce-title-row">
            <h2 class="page-title">{{ isNew ? '新建课堂教学' : activity.title || '编辑课堂教学' }}</h2>
            <span class="badge" :class="activity.status === 'ready' ? 'badge-warning' : 'badge-info'">{{ ACTIVITY_STATUS_TEXT[activity.status] }}</span>
          </div>
          <div class="page-desc">影像科课堂教学 · 直接添加学员 · 绑定影像报告题目 · 编排多题型题目与小节</div>
        </div>
      </div>
      <div class="ce-topbar-actions">
        <button v-if="!isOngoing" class="btn" :disabled="saving" @click="saveActivity(false)">{{ saving ? '保存中…' : '保存草稿' }}</button>
        <button class="btn btn-primary" :disabled="saving" @click="saveActivity(true)"><i class="fa-solid fa-paper-plane"></i> {{ saving ? '保存中…' : (isOngoing ? '保存修改' : '保存并发布') }}</button>
      </div>
    </div>

    <div v-if="isOngoing" class="ce-live-tip card"><i class="fa-solid fa-circle-info"></i> 课堂进行中：可继续修改课程内容，保存后学员端刷新或轮询即可看到最新内容；已提交的作答记录会保留。</div>

    <div class="ce-layout">
      <main class="ce-main">
        <!-- 基础信息 -->
        <section class="card ce-card">
          <div class="ce-card-head"><h3>基础信息</h3></div>
          <div class="ce-form-grid">
            <div class="form-item">
              <label>活动名称 <span class="req">*</span></label>
              <input class="input" v-model="activity.title" placeholder="例：胸部CT读片 · 课堂随堂测验">
            </div>
          </div>
          <div class="form-hint" style="margin-top:12px"><i class="fa-solid fa-circle-info"></i> 作答提交方式、是否允许学员修改已提交作答，请在发布后进入课堂管理的「课堂控制」页签随时调整；支持按小节、按题目单独开放修改。</div>
        </section>

        <!-- 参课学员：直接在课堂教学活动中维护，不再单独设置班级管理 -->
        <section class="card ce-card">
          <div class="ce-card-head">
            <h3>参课学员</h3>
            <span class="badge badge-info">{{ activity.students.length }} 人</span>
            <span class="head-hint" style="margin-left:auto">直接在本课堂教学活动中添加学员，无需单独建立班级</span>
          </div>
          <div class="student-roster-toolbar">
            <div class="student-roster-summary"><i class="fa-solid fa-user-group"></i> 已选 <b>{{ activity.students.length }}</b> 名参课学员</div>
            <button class="btn btn-primary" @click="studentPickerVisible = true"><i class="fa-solid fa-user-plus"></i> 添加学员</button>
          </div>
          <div v-if="activity.students.length" class="student-chips">
            <span v-for="s in activity.students" :key="s.id" class="student-chip">
              <span class="student-chip-name">{{ s.name }}</span>
              <span class="student-chip-no">{{ s.studentNo }}</span>
              <button class="student-chip-remove" title="移除学员" @click="removeStudent(s)"><i class="fa-solid fa-xmark"></i></button>
            </span>
          </div>
          <div v-else class="student-empty"><i class="fa-solid fa-user-plus"></i> 尚未添加学员，发布前至少添加 1 名学员。</div>
        </section>
        <StudentPickerModal v-if="studentPickerVisible" :selected="activity.students" @close="studentPickerVisible = false" @confirm="onStudentPicked" />

        <!-- 影像报告与题目：每个报告下面直接挂它自己的题目 -->
        <section class="card ce-card">
          <div class="ce-card-head">
            <div>
              <h3>影像报告与题目</h3>
              <div class="report-set-hint">每个影像报告下面直接挂一套属于它的题目，不再共用或切换题组。</div>
            </div>
            <button class="btn btn-sm" @click="openSamplePicker"><i class="fa-solid fa-plus"></i> 添加影像题目</button>
          </div>
          <div v-if="!boundSamples.length" class="bind-empty" @click="openSamplePicker">
            <div class="bind-empty-icon"><i class="fa-solid fa-image"></i></div>
            <div>
              <div class="bind-empty-title">选择影像报告题目</div>
              <div class="bind-empty-desc">点击从「影像报告题库」中检索并绑定本次课堂的影像报告题目（可多选）</div>
            </div>
            <span class="btn btn-primary btn-sm">选择题目</span>
          </div>
          <div v-else class="bound-list-tip"><i class="fa-solid fa-circle-info"></i> 已绑定 {{ boundSamples.length }} 个影像报告；每个报告下面显示它自己的小节和题目，「当前展示」只影响学员端与投屏示教展示哪份影像。</div>
        </section>

        <!-- 每个报告的题目直接挂在同一个报告卡片下面 -->
        <section v-for="g in editorGroups" :key="g.sample.id" class="card ce-card report-question-set">
          <div class="bound-card report-bound-card" :class="{ current: activity.reportSampleId === g.sample.id }">
            <div class="bound-cover">
              <img v-if="sampleThumb(g.sample)" :src="sampleThumb(g.sample)" alt="影像节选">
              <div v-else class="bound-cover-empty"><i class="fa-solid fa-image"></i><span>暂无预览图</span></div>
            </div>
            <div class="bound-main">
              <div class="bound-title-row">
                <div>
                  <div class="bound-title">{{ g.sample.title }}</div>
                  <div class="bound-tags">
                    <span class="badge badge-info">{{ g.sample.id }}</span>
                    <span class="tag">{{ g.sample.bodyPart }} · {{ g.sample.modality }}</span>
                    <span class="tag">{{ g.sample.level }}</span>
                  </div>
                </div>
                <div class="bound-actions">
                  <span v-if="activity.reportSampleId === g.sample.id" class="badge badge-success current-tag"><i class="fa-solid fa-circle-check"></i> 当前展示</span>
                  <button v-else class="btn btn-sm" @click="setCurrentSample(g.sample)">设为当前展示</button>
                  <button class="btn btn-sm btn-danger" @click="removeBoundSample(g.sample.id)">移除</button>
                </div>
              </div>
              <div class="bound-meta">
                <span class="meta-item"><b>患者信息：</b>{{ g.sample.deidentify?.sex }} · {{ g.sample.deidentify?.ageRange }} · {{ g.sample.deidentify?.dept }}</span>
                <span class="meta-item"><b>病史：</b>{{ g.sample.history || '—' }}</span>
                <span class="meta-item"><b>影像序列：</b>{{ g.sample.series?.length || 0 }} 个 · {{ (g.sample.series || []).reduce((a, x) => a + (x.frames || 0), 0) }} 帧</span>
              </div>
              <details class="gold-details" v-if="g.sample.goldStandard">
                <summary>查看该题目的标准报告与参考信息</summary>
                <div class="gold-grid">
                  <div><b>检查方法</b><p>{{ g.sample.goldStandard.technique || '—' }}</p></div>
                  <div><b>影像所见</b><p>{{ g.sample.goldStandard.findings || '—' }}</p></div>
                  <div><b>诊断意见</b><p>{{ g.sample.goldStandard.impression || '—' }}</p></div>
                </div>
              </details>
            </div>
          </div>

          <div class="ce-card-head report-question-head">
            <div>
              <h3>小节与题目</h3>
              <div class="report-set-hint">该报告独立题组 · 共 {{ g.questions.length }} 题 · {{ g.totalScore }} 分<span v-if="activity.reportSampleId === g.sample.id" class="current-set-tag">当前展示报告</span></div>
            </div>
            <div class="section-add-head">
              <button class="btn btn-sm" @click="addSection(g.sample.id)"><i class="fa-solid fa-plus"></i> 添加小节</button>
            </div>
          </div>

          <div v-if="!g.sections.length" class="empty-tip">该影像报告暂无题目，点击「添加小节」为该报告绑定一套题目。</div>
          <div v-for="(sec, si) in g.sections" :key="sec.id" class="section-block">
            <div class="section-head">
              <div class="section-name-wrap">
                <span class="section-index">{{ si + 1 }}</span>
                <input class="section-name-input" v-model="sec.title" placeholder="小节名称">
                <span class="badge badge-info">{{ sec.questionIds.length }} 题</span>
              </div>
              <div class="section-tools">
                <button class="tool-btn" :disabled="si === 0" title="上移小节" @click="moveSection(g.sample.id, si, -1)"><i class="fa-solid fa-arrow-up"></i></button>
                <button class="tool-btn" :disabled="si === g.sections.length - 1" title="下移小节" @click="moveSection(g.sample.id, si, 1)"><i class="fa-solid fa-arrow-down"></i></button>
                <button class="tool-btn danger" title="删除小节" @click="removeSection(sec)"><i class="fa-solid fa-trash"></i></button>
              </div>
            </div>
            <div v-if="!sectionQuestions(activity, sec).length" class="section-empty">本小节暂无题目，点击下方「添加题目」。</div>
            <div v-for="(q, qi) in sectionQuestions(activity, sec)" :key="q.id" class="q-item">
              <div class="q-num">{{ qi + 1 }}</div>
              <div class="q-content">
                <div class="q-top">
                  <span class="q-type">{{ QUESTION_TYPE_MAP[q.type]?.label || q.type }}</span>
                  <span class="q-score">{{ q.score }} 分</span>
                  <span class="q-kp"><i class="fa-solid fa-tag"></i> {{ q.knowledgePoint || '未标注知识点' }}</span>
                </div>
                <div class="q-stem">{{ q.stem }}</div>
              </div>
              <div class="q-tools">
                <button class="tool-btn" :disabled="qi === 0" title="上移" @click="moveQuestion(sec, qi, -1)"><i class="fa-solid fa-arrow-up"></i></button>
                <button class="tool-btn" :disabled="qi === sectionQuestions(activity, sec).length - 1" title="下移" @click="moveQuestion(sec, qi, 1)"><i class="fa-solid fa-arrow-down"></i></button>
                <button class="btn btn-sm" @click="openQuestionEditor(sec.id, q)">编辑</button>
                <button class="btn btn-sm" @click="duplicateQuestion(sec.id, q)">复制</button>
                <button class="btn btn-sm btn-danger" @click="removeQuestion(sec, q.id)">删除</button>
              </div>
            </div>
            <div class="section-foot">
              <button class="btn btn-sm" @click="openQuestionEditor(sec.id, null)"><i class="fa-solid fa-plus"></i> 添加题目</button>
            </div>
          </div>
        </section>
        <div v-if="!editorGroups.length" class="card ce-card empty-tip">绑定影像报告题目后，每个报告下面直接配置属于它的题目。</div>
      </main>

      <aside class="ce-aside">
        <div class="card ce-card side-card">
          <div class="ce-card-head"><h3>活动概览</h3></div>
          <div class="overview-row"><span>参课学员</span><b>{{ activity.students.length }} 人</b></div>
          <div class="overview-row"><span>小节数量</span><b>{{ activity.sections.length }} 个</b></div>
          <div class="overview-row"><span>题目数量</span><b>{{ allQuestions.length }} 题</b></div>
          <div class="overview-row"><span>试卷总分</span><b>{{ totalScore }} 分</b></div>
          <div class="overview-row"><span>作答方式</span><b>{{ SUBMIT_MODE_OPTIONS.find(m => m.value === activity.submitMode)?.label }}</b></div>
          <div class="overview-desc">{{ SUBMIT_MODE_OPTIONS.find(m => m.value === activity.submitMode)?.desc }} · 发布后可在课堂管理「课堂控制」页签随时调整</div>
          <div class="type-stats">
            <div v-for="t in QUESTION_TYPES" :key="t.value" class="type-stat" :class="{ zero: typeCount(t.value) === 0 }">
              <span>{{ t.short }}</span><b>{{ typeCount(t.value) }}</b>
            </div>
          </div>
          <div class="side-tip"><i class="fa-solid fa-lightbulb"></i> 发布后可在「影像科课堂教学」列表中点击“开始课堂”，按教学进度逐节开放。</div>
          <button class="btn btn-primary side-save" :disabled="saving" @click="saveActivity(true)"><i class="fa-solid fa-paper-plane"></i> {{ saving ? '保存中…' : (isOngoing ? '保存修改' : '保存并发布') }}</button>
        </div>
      </aside>
    </div>

    <!-- 影像报告题目选择弹窗 -->
    <div v-if="samplePickerVisible" class="modal-overlay" @click.self="samplePickerVisible = false">
      <div class="modal-container" style="width:900px;max-width:94vw">
        <div class="modal-header">
          <h3>绑定影像报告题目（可多选）</h3>
          <button class="modal-close" @click="samplePickerVisible = false">✕</button>
        </div>
        <div class="picker-toolbar">
          <input class="input" v-model="sampleKeyword" placeholder="搜索题目名称 / 编号 / 检查部位 / 模态">
          <span class="picker-count">已绑定 {{ activity.reportSampleIds?.length || 0 }} 道 · 筛选结果 {{ filteredSamples.length }} 道</span>
        </div>
        <div class="sample-list">
          <div v-for="s in filteredSamples" :key="s.id" class="sample-option" :class="{ selected: isSampleBound(s.id) }" @click="toggleSample(s)">
            <div class="sample-radio"><i class="fa-solid" :class="isSampleBound(s.id) ? 'fa-square-check' : 'fa-square'"></i></div>
            <div class="sample-info">
              <div class="sample-title">{{ s.title }}</div>
              <div class="sample-meta"><span class="badge badge-info">{{ s.id }}</span> {{ s.bodyPart }} · {{ s.modality }} · {{ s.level }}</div>
            </div>
            <div class="sample-frames">{{ (s.series || []).length }} 个序列<span v-if="activity.reportSampleId === s.id"> · 当前使用</span></div>
          </div>
          <div v-if="!filteredSamples.length" class="empty-tip" style="padding:30px">没有匹配的影像报告题目</div>
        </div>
        <div class="modal-footer">
          <span class="picker-foot-hint">点击题目即可勾选 / 取消绑定，可同时绑定多道影像题目</span>
          <button class="btn btn-primary" @click="samplePickerVisible = false">完成</button>
        </div>
      </div>
    </div>

    <!-- 题目编辑弹窗 -->
    <div v-if="questionModalVisible" class="modal-overlay" @click.self="questionModalVisible = false">
      <div class="modal-container q-modal" style="width:760px;max-width:94vw">
        <div class="modal-header">
          <h3>{{ editingQid ? '编辑题目' : '添加题目' }}</h3>
          <button class="modal-close" @click="questionModalVisible = false">✕</button>
        </div>
        <div class="q-form">
          <div class="q-form-row">
            <div class="form-item" style="flex:1">
              <label>题型</label>
              <select class="select" v-model="qForm.type" @change="onQuestionTypeChange">
                <option v-for="t in QUESTION_TYPES" :key="t.value" :value="t.value">{{ t.label }}</option>
              </select>
            </div>
            <div class="form-item" style="width:160px">
              <label>分值 <span class="req">*</span></label>
              <input class="input" type="number" min="1" step="1" v-model.number="qForm.score">
            </div>
            <div class="form-item" style="flex:1">
              <label>所属知识点 <span class="req">*</span></label>
              <input class="input" v-model="qForm.knowledgePoint" placeholder="例：影像征象识别">
            </div>
          </div>
          <div class="form-item">
            <label>题干 <span class="req">*</span></label>
            <textarea class="input q-textarea" rows="3" v-model="qForm.stem" placeholder="请输入题干内容"></textarea>
          </div>

          <template v-if="qForm.type === 'single' || qForm.type === 'multiple'">
            <div class="form-item">
              <label>选项 <span class="req">*</span> <span class="label-hint">{{ qForm.type === 'single' ? '单选题：点选 1 个正确选项' : '多选题：勾选所有正确选项；全对得分' }}</span></label>
              <div v-for="(opt, i) in qForm.options" :key="opt.key" class="option-row">
                <input v-if="qForm.type === 'single'" type="radio" name="question-correct" :value="opt.key" v-model="qForm.answer" title="设为正确答案">
                <input v-else type="checkbox" :value="opt.key" v-model="qForm.answer" title="设为正确答案">
                <span class="option-key">{{ opt.key }}</span>
                <input class="input option-text" v-model="opt.text" :placeholder="'选项 ' + opt.key + ' 内容'">
                <button class="tool-btn danger" :disabled="qForm.options.length <= 2" title="删除选项" @click="removeOption(i)"><i class="fa-solid fa-xmark"></i></button>
              </div>
              <button class="btn btn-sm" @click="addOption"><i class="fa-solid fa-plus"></i> 添加选项</button>
            </div>
          </template>

          <template v-if="qForm.type === 'judge'">
            <div class="form-item">
              <label>正确答案 <span class="req">*</span></label>
              <div class="judge-options">
                <label class="judge-option" :class="{ active: qForm.answer === true }"><input type="radio" :value="true" v-model="qForm.answer"> 正确</label>
                <label class="judge-option" :class="{ active: qForm.answer === false }"><input type="radio" :value="false" v-model="qForm.answer"> 错误</label>
              </div>
            </div>
          </template>

          <template v-if="qForm.type === 'fill'">
            <div class="form-item">
              <label>参考答案 <span class="req">*</span> <span class="label-hint">多个可接受答案用 | 分隔</span></label>
              <input class="input" v-model="qForm.answer" placeholder="例：胸主动脉|主动脉">
            </div>
          </template>

          <template v-if="qForm.type === 'short' || qForm.type === 'report'">
            <div class="form-item">
              <label>参考答案 <span class="req">*</span></label>
              <textarea class="input q-textarea" rows="4" v-model="qForm.answer" placeholder="输入参考答案，用于展示与自动判分"></textarea>
            </div>
            <div class="q-form-row">
              <div class="form-item" style="flex:1">
                <label>评分关键词 <span class="label-hint">用逗号 / 顿号分隔；空则从参考答案自动提取</span></label>
                <input class="input" v-model="qForm.keywordsText" placeholder="例：右肺下叶，后底段，紧贴膈面，体循环供血动脉">
              </div>
              <div class="form-item" style="width:180px">
                <label>最少命中关键词数</label>
                <input class="input" type="number" min="1" v-model.number="qForm.minKeywords">
              </div>
            </div>
            <div class="form-hint">本地演示环境按关键词命中比例估算评分，正式版接入 AI 评分后可保持相同返回值结构。</div>
          </template>

          <div class="form-item">
            <label>答案解析</label>
            <textarea class="input q-textarea" rows="2" v-model="qForm.analysis" placeholder="提交后展示给学生，帮助理解错因"></textarea>
          </div>
        </div>
        <div class="modal-footer">
          <button class="btn" @click="questionModalVisible = false">取消</button>
          <button class="btn btn-primary" @click="saveQuestion">保存题目</button>
        </div>
      </div>
    </div>
  </div>
  <div v-else class="card loading-card"><div class="empty-tip">加载课堂活动…</div></div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { toast, confirm } from '@ai-sp/shared'
import { TRAINING_CASES, getImagingSample } from '@ai-sp/shared/imaging'
import StudentPickerModal from './StudentPickerModal.vue'
import {
  ACTIVITY_STATUS_TEXT, QUESTION_TYPES, QUESTION_TYPE_MAP, SUBMIT_MODE_OPTIONS,
  loadClassroomState, saveClassroomState,
  emptyActivity, activityOf, sortedSections, sectionQuestions, questionsForReport, findSectionOfQuestion,
  makeId, formatDateTime, splitAccepted
} from '@ai-sp/shared/classroom'

const route = useRoute()
const router = useRouter()
const state = ref(null)
const activity = ref(null)
const saving = ref(false)
const isNew = computed(() => !route.params.id)
const isOngoing = computed(() => activity.value?.status === 'ongoing')

onMounted(async () => {
  try {
    state.value = await loadClassroomState({ force: true })
    if (route.params.id) {
      const found = activityOf(state.value, route.params.id)
      if (!found) { toast.show('未找到该课堂活动', 'error'); router.replace({ name: 'classroomActivities' }); return }
      if (found.status === 'ended') {
        toast.show('该课堂活动已结束，请先在课堂管理中重启后再编辑', 'warning')
        router.replace({ name: 'classroomReport', params: { id: found.id } })
        return
      }
      activity.value = JSON.parse(JSON.stringify(found))
    } else {
      const base = emptyActivity()
      base.title = ''
      activity.value = base
    }
  } catch (e) {
    toast.show('加载课堂活动失败：' + (e?.message || ''), 'error')
  }
})

const allQuestions = computed(() => activity.value?.questions || [])
const totalScore = computed(() => allQuestions.value.reduce((s, q) => s + (Number(q.score) || 0), 0))
function typeCount(type) { return allQuestions.value.filter(q => q.type === type).length }
function goBack() { router.push({ name: 'classroomActivities' }) }

// ── 参课学员：从学员库弹窗检索选择 ─────────────────────────────
const studentPickerVisible = ref(false)
function onStudentPicked(students) {
  activity.value.students = students.map(s => ({ ...s }))
  studentPickerVisible.value = false
  toast.show(`参课学员已更新，共 ${students.length} 人`, 'success')
}
function removeStudent(s) {
  confirm(`确定将学员「${s.name}」移出本次课堂教学吗？`).then(ok => {
    if (!ok) return
    activity.value.students = activity.value.students.filter(x => x.id !== s.id)
  })
}

// ── sample picker ───────────────────────────────────────────────
const samplePickerVisible = ref(false)
const sampleKeyword = ref('')
const boundSamples = computed(() => {
  const a = activity.value
  if (!a) return []
  const ids = Array.isArray(a.reportSampleIds) ? a.reportSampleIds : (a.reportSampleId ? [a.reportSampleId] : [])
  return ids.map(id => getImagingSample(id)).filter(Boolean)
})
/** 编辑页按影像报告分组展示，每个报告下面都是它自己的一套小节与题目 */
const editorGroups = computed(() => {
  if (!activity.value) return []
  return boundSamples.value.map(sample => {
    const sections = sortedSections(activity.value, sample.id)
    const questions = questionsForReport(activity.value, sample.id)
    return { sample, sections, questions, totalScore: questions.reduce((s, q) => s + (Number(q.score) || 0), 0) }
  })
})
function sampleThumb(sample) {
  return (sample?.series || []).flatMap(s => s.images || [])[0] || ''
}
const filteredSamples = computed(() => {
  const kw = sampleKeyword.value.trim().toLowerCase()
  if (!kw) return TRAINING_CASES
  return TRAINING_CASES.filter(s => [s.id, s.title, s.bodyPart, s.modality].join(' ').toLowerCase().includes(kw))
})
function openSamplePicker() { sampleKeyword.value = ''; samplePickerVisible.value = true }
function isSampleBound(id) { return (activity.value?.reportSampleIds || []).includes(id) }
function setCurrentSample(s) {
  activity.value.reportSampleId = s.id
  activity.value.reportTitle = s.title
}
function toggleSample(s) {
  const a = activity.value
  if (!Array.isArray(a.reportSampleIds)) a.reportSampleIds = []
  const i = a.reportSampleIds.indexOf(s.id)
  if (i >= 0) a.reportSampleIds.splice(i, 1)
  else a.reportSampleIds.push(s.id)
  if (a.reportSampleId && !a.reportSampleIds.includes(a.reportSampleId)) a.reportSampleId = ''
  if (!a.reportSampleId && a.reportSampleIds.length) {
    const current = getImagingSample(a.reportSampleIds[0])
    a.reportSampleId = a.reportSampleIds[0]
    a.reportTitle = current?.title || ''
  }
  if (!a.reportSampleIds.length) { a.reportSampleId = ''; a.reportTitle = '' }
}
function removeBoundSample(id) {
  const a = activity.value
  if (!Array.isArray(a.reportSampleIds)) a.reportSampleIds = []
  a.reportSampleIds = a.reportSampleIds.filter(x => x !== id)
  if (a.reportSampleId === id || !a.reportSampleIds.includes(a.reportSampleId)) {
    const current = getImagingSample(a.reportSampleIds[0])
    a.reportSampleId = a.reportSampleIds[0] || ''
    a.reportTitle = current?.title || ''
  }
}

// ── sections ────────────────────────────────────────────────────
function renumberSections() {
  const reportIds = [...new Set((activity.value.sections || []).map(s => s.reportSampleId))]
  for (const reportId of reportIds) {
    sortedSections(activity.value, reportId).forEach((s, i) => { s.order = i + 1 })
  }
}
function addSection(reportSampleId) {
  const arr = activity.value.sections
  const count = sortedSections(activity.value, reportSampleId).length
  arr.push({
    id: makeId('sec'),
    title: `第${['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'][count] || (count + 1)}小节`,
    order: count + 1, status: 'pending', questionIds: [], reportSampleId
  })
}
async function removeSection(sec) {
  if (sortedSections(activity.value, sec.reportSampleId).length <= 1) { toast.show('至少保留 1 个小节', 'warning'); return }
  if (sec.questionIds.length) {
    const ok = await confirm(`「${sec.title}」中有 ${sec.questionIds.length} 道题目，删除小节会同时删除这些题目，确定继续吗？`)
    if (!ok) return
    activity.value.questions = activity.value.questions.filter(q => !sec.questionIds.includes(q.id))
  }
  activity.value.sections = activity.value.sections.filter(s => s.id !== sec.id)
  renumberSections()
}
function moveSection(reportSampleId, index, dir) {
  const arr = sortedSections(activity.value, reportSampleId)
  const target = index + dir
  if (target < 0 || target >= arr.length) return
  const list = arr.map(x => x)
  ;[list[index], list[target]] = [list[target], list[index]]
  list.forEach((s, i) => { s.order = i + 1 })
  const ids = new Set(list.map(s => s.id))
  activity.value.sections = [...activity.value.sections.filter(s => !ids.has(s.id)), ...list]
}

function moveQuestion(sec, index, dir) {
  const target = index + dir
  if (target < 0 || target >= sec.questionIds.length) return
  ;[sec.questionIds[index], sec.questionIds[target]] = [sec.questionIds[target], sec.questionIds[index]]
}
function removeQuestion(sec, qid) {
  confirm('确定删除该题目吗？').then(ok => {
    if (!ok) return
    sec.questionIds = sec.questionIds.filter(id => id !== qid)
    activity.value.questions = activity.value.questions.filter(q => q.id !== qid)
  })
}
function duplicateQuestion(sec, q) {
  const copy = JSON.parse(JSON.stringify(q))
  copy.id = makeId('q')
  copy.stem = `${copy.stem}（副本）`
  const idx = sec.questionIds.indexOf(q.id)
  sec.questionIds.splice(idx + 1, 0, copy.id)
  activity.value.questions.push(copy)
  toast.show('题目已复制', 'success')
}

// ── question editor ─────────────────────────────────────────────
const questionModalVisible = ref(false)
const editingQid = ref('')
const qTargetSectionId = ref('')
const qForm = reactive({
  type: 'single', stem: '', score: 10, knowledgePoint: '', analysis: '',
  options: [], answer: '', keywordsText: '', minKeywords: 0
})

function blankOptions() {
  return ['A', 'B', 'C', 'D'].map(key => ({ key, text: '' }))
}
function resetQuestionForm(type = 'single') {
  qForm.type = type
  qForm.stem = ''
  qForm.score = 10
  qForm.knowledgePoint = ''
  qForm.analysis = ''
  qForm.options = blankOptions()
  qForm.answer = defaultAnswerFor(type)
  qForm.keywordsText = ''
  qForm.minKeywords = 0
}
function defaultAnswerFor(type) {
  if (type === 'single') return 'A'
  if (type === 'multiple') return []
  if (type === 'judge') return true
  return ''
}
function onQuestionTypeChange() {
  if (!Array.isArray(qForm.options) || qForm.options.length < 2) qForm.options = blankOptions()
  qForm.answer = defaultAnswerFor(qForm.type)
}
function openQuestionEditor(sectionId, q) {
  qTargetSectionId.value = sectionId
  editingQid.value = q?.id || ''
  resetQuestionForm(q?.type || 'single')
  if (q) {
    qForm.stem = q.stem || ''
    qForm.score = Number(q.score) || 10
    qForm.knowledgePoint = q.knowledgePoint || ''
    qForm.analysis = q.analysis || ''
    if (q.options?.length) qForm.options = q.options.map(o => ({ key: o.key, text: o.text }))
    qForm.answer = Array.isArray(q.answer) ? [...q.answer] : (q.answer ?? '')
    qForm.keywordsText = Array.isArray(q.keywords) ? q.keywords.join('，') : ''
    qForm.minKeywords = q.minKeywords || 0
  }
  questionModalVisible.value = true
}
function addOption() {
  const last = qForm.options[qForm.options.length - 1]?.key || '@'
  const next = String.fromCharCode(last.charCodeAt(0) + 1)
  qForm.options.push({ key: next, text: '' })
}
function removeOption(i) {
  if (qForm.options.length <= 2) return
  const removed = qForm.options[i].key
  qForm.options.splice(i, 1)
  if (Array.isArray(qForm.answer)) qForm.answer = qForm.answer.filter(k => k !== removed)
  else if (qForm.answer === removed) qForm.answer = qForm.options[0]?.key || ''
}
function parseKeywordText(s) {
  return String(s || '').split(/[，,、；;\n]/).map(x => x.trim()).filter(Boolean)
}
function saveQuestion() {
  if (!qForm.stem.trim()) { toast.show('请输入题干', 'warning'); return }
  if (!qForm.knowledgePoint.trim()) { toast.show('请输入所属知识点', 'warning'); return }
  if (!(Number(qForm.score) > 0)) { toast.show('分值必须大于 0', 'warning'); return }
  if (qForm.type === 'single' || qForm.type === 'multiple') {
    if (qForm.options.some(o => !o.text.trim())) { toast.show('请填写完整的选项内容', 'warning'); return }
    if (qForm.type === 'single' && !qForm.answer) { toast.show('请选择正确答案', 'warning'); return }
    if (qForm.type === 'multiple' && !qForm.answer.length) { toast.show('请至少选择一个正确答案', 'warning'); return }
  }
  if (qForm.type === 'fill' && !String(qForm.answer).trim()) { toast.show('请填写参考答案', 'warning'); return }
  if ((qForm.type === 'short' || qForm.type === 'report') && !String(qForm.answer).trim()) { toast.show('请填写参考答案', 'warning'); return }

  // 编辑已有题目时保留表单未展示的元字段（题目级修改权限、选项级统计分组等）
  const existingQ = editingQid.value ? activity.value.questions.find(x => x.id === editingQid.value) : null
  const targetSection = activity.value.sections.find(s => s.id === qTargetSectionId.value)
  const q = {
    ...(existingQ ? JSON.parse(JSON.stringify(existingQ)) : {}),
    id: editingQid.value || makeId('q'),
    reportSampleId: existingQ?.reportSampleId || targetSection?.reportSampleId || activity.value.reportSampleId,
    type: qForm.type,
    stem: qForm.stem.trim(),
    score: Number(qForm.score) || 0,
    knowledgePoint: qForm.knowledgePoint.trim(),
    analysis: qForm.analysis.trim()
  }
  if (qForm.type === 'single') {
    q.options = qForm.options.map(o => ({ ...o, text: o.text.trim() }))
    q.answer = qForm.answer
  } else if (qForm.type === 'multiple') {
    q.options = qForm.options.map(o => ({ key: o.key, text: o.text.trim() }))
    q.answer = [...qForm.answer]
  } else if (qForm.type === 'judge') {
    q.answer = qForm.answer === true
  } else if (qForm.type === 'fill') {
    q.answer = String(qForm.answer).trim()
    q.acceptAnswers = splitAccepted(q.answer)
  } else {
    q.answer = String(qForm.answer).trim()
    const kws = parseKeywordText(qForm.keywordsText)
    if (kws.length) q.keywords = kws
    if (Number(qForm.minKeywords) > 0) q.minKeywords = Number(qForm.minKeywords)
  }

  if (editingQid.value) {
    const i = activity.value.questions.findIndex(x => x.id === editingQid.value)
    if (i >= 0) activity.value.questions.splice(i, 1, q)
    const oldSec = activity.value.sections.find(s => s.questionIds.includes(q.id))
    const target = activity.value.sections.find(s => s.id === qTargetSectionId.value)
    if (oldSec && target && oldSec.id !== target.id) {
      oldSec.questionIds = oldSec.questionIds.filter(id => id !== q.id)
      target.questionIds.push(q.id)
    }
  } else {
    activity.value.questions.push(q)
    const target = activity.value.sections.find(s => s.id === qTargetSectionId.value)
    if (target) target.questionIds.push(q.id)
  }
  questionModalVisible.value = false
  toast.show(editingQid.value ? '题目已更新' : '题目已添加', 'success')
}

// ── save ────────────────────────────────────────────────────────
async function saveActivity(publish) {
  if (!activity.value) return
  const a = activity.value
  if (!Array.isArray(a.reportSampleIds)) a.reportSampleIds = a.reportSampleId ? [a.reportSampleId] : []
  if (!a.reportSampleIds.includes(a.reportSampleId)) a.reportSampleId = a.reportSampleIds[0] || ''
  const currentSample = getImagingSample(a.reportSampleId)
  if (currentSample) a.reportTitle = currentSample.title
  // 新建小节/题目若还没带绑定，归入活动当前选中的影像报告；已有绑定不变。
  for (const sec of a.sections || []) if (!sec.reportSampleId) sec.reportSampleId = a.reportSampleId
  for (const q of a.questions || []) if (!q.reportSampleId) q.reportSampleId = a.reportSampleId
  if (publish) {
    if (!a.title.trim()) { toast.show('请填写活动名称', 'warning'); return }
    if (!a.students?.length) { toast.show('请至少添加 1 名参课学员', 'warning'); return }
    if (!a.reportSampleIds.length) { toast.show('请至少绑定 1 道影像报告题目', 'warning'); return }
    const emptySec = (a.sections || []).find(s => !s.questionIds || !s.questionIds.length)
    if (emptySec) { toast.show(`「${emptySec.title}」暂无题目，请补充后再发布`, 'warning'); return }
  } else if (!a.title.trim()) {
    toast.show('请填写活动名称', 'warning'); return
  }
  saving.value = true
  try {
    const fresh = await loadClassroomState({ force: true })
    const now = formatDateTime()
    let target = fresh.activities.find(x => x.id === a.id)
    if (!target) {
      target = JSON.parse(JSON.stringify(a))
      target.id = makeId('act')
      target.createdAt = now
      target.status = publish ? 'ready' : 'draft'
      target.submissions = target.submissions || {}
      target.currentSectionId = null
      fresh.activities.unshift(target)
    } else {
      const oldStatus = target.status
      if (oldStatus === 'ended') {
        state.value = fresh
        toast.show('课堂已结束，本次修改未保存；请先在课堂管理中重启后再编辑', 'warning')
        return
      }
      const live = {
        submissions: target.submissions || {},
        startedAt: target.startedAt || null,
        currentSectionId: target.currentSectionId || null,
        submitMode: target.submitMode || 'section',
        allowEditSubmitted: !!target.allowEditSubmitted,
        sectionStatus: new Map((target.sections || []).map(s => [s.id, s.status])),
        sectionEdit: new Map((target.sections || []).map(s => [s.id, !!s.allowEditSubmitted])),
        questionEdit: new Map((target.questions || []).map(q => [q.id, !!q.allowEditSubmitted]))
      }
      Object.assign(target, JSON.parse(JSON.stringify(a)))
      target.id = a.id
      target.updatedAt = now
      if (oldStatus === 'ongoing') {
        // 进行中的课堂：保留实时状态、学员提交记录和课堂控制中设置的权限，
        // 只把编辑器里最新的标题、学员、影像和题目内容写回。
        target.status = 'ongoing'
        target.submissions = live.submissions
        target.startedAt = live.startedAt
        target.endedAt = null
        target.submitMode = live.submitMode
        target.allowEditSubmitted = live.allowEditSubmitted
        target.sections.forEach(s => {
          s.status = live.sectionStatus.has(s.id) ? live.sectionStatus.get(s.id) : 'pending'
          s.allowEditSubmitted = live.sectionEdit.get(s.id) || false
        })
        target.questions.forEach(q => { q.allowEditSubmitted = live.questionEdit.get(q.id) || false })
        target.currentSectionId = live.currentSectionId && target.sections.some(s => s.id === live.currentSectionId) ? live.currentSectionId : null
      } else {
        target.status = publish ? 'ready' : (oldStatus === 'ready' ? 'ready' : 'draft')
        target.submissions = target.submissions || {}
      }
    }
    target.updatedAt = now
    target.sections.forEach((s, i) => { s.order = i + 1; if (!target.status || target.status !== 'ready') s.status = s.status || 'pending' })
    await saveClassroomState(fresh)
    state.value = fresh
    toast.show(target.status === 'ongoing' ? '课堂内容已更新，学员端将同步最新内容' : (publish ? '课堂教学已保存并发布' : '课堂教学已保存'), 'success')
    router.push({ name: 'classroomActivities' })
  } catch (e) {
    toast.show('保存失败：' + (e?.message || ''), 'error')
  } finally { saving.value = false }
}
</script>

<style scoped>
.ce-page { display: flex; flex-direction: column; gap: 16px; }
.ce-live-tip { padding: 10px 15px; border: 1px solid #bfdbfe; background: #eff6ff; color: #1d4ed8; font-size: 12px; line-height: 1.6; border-radius: 8px; }
.ce-live-tip i { margin-right: 5px; }
.ce-topbar { display: flex; align-items: center; justify-content: space-between; gap: 18px; padding: 16px 20px; position: sticky; top: 0; z-index: 20; }
.ce-topbar-left { display: flex; align-items: center; gap: 14px; min-width: 0; }
.ce-title-row { display: flex; align-items: center; gap: 10px; }
.page-title { margin: 0 0 4px; font-size: 20px; font-weight: 650; color: #1f2937; max-width: 620px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.page-desc { font-size: 12px; color: #9ca3af; }
.ce-topbar-actions { display: flex; gap: 8px; flex-shrink: 0; }
.ce-topbar-actions .btn i { margin-right: 5px; }
.ce-layout { display: grid; grid-template-columns: minmax(0, 1fr) 280px; gap: 16px; align-items: start; }
.ce-main { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
.ce-card { padding: 20px 22px; }
.ce-card-head { display: flex; align-items: center; justify-content: space-between; gap: 14px; margin-bottom: 14px; }
.ce-card-head h3 { margin: 0; font-size: 15px; font-weight: 650; color: #1f2937; }
.head-hint { font-size: 12px; color: #9ca3af; }
.report-question-set .ce-card-head { align-items: flex-start; }
.report-question-set h3 .badge { margin-right: 6px; vertical-align: middle; }
.report-question-set { display: flex; flex-direction: column; gap: 0; }
.report-bound-card { margin: 0; }
.report-question-head { margin-top: 16px; padding-top: 14px; border-top: 1px solid #e8eef6; }
.report-set-hint { margin-top: 5px; font-size: 12px; color: #9ca3af; }
.current-set-tag { margin-left: 8px; color: #1677ff; font-weight: 600; }
.ce-form-grid { display: grid; grid-template-columns: 1fr; gap: 14px; }
.form-item { display: flex; flex-direction: column; gap: 6px; margin-bottom: 13px; }
.form-item label { font-size: 12px; font-weight: 600; color: #606266; }
.req { color: #f56c6c; }
.label-hint { font-size: 11px; font-weight: 400; color: #a0a8b5; margin-left: 4px; }
.ce-edit-setting { display: flex; gap: 8px; align-items: flex-start; margin-top: 2px; padding: 10px 12px; background: #f8fbff; border: 1px solid #e2eefc; border-radius: 8px; cursor: pointer; }
.ce-edit-setting input { width: 15px; height: 15px; margin-top: 2px; accent-color: #1677ff; flex-shrink: 0; }
.ce-edit-setting span { display: flex; flex-direction: column; gap: 3px; }
.ce-edit-setting b { font-size: 12px; color: #303133; font-weight: 600; }
.ce-edit-setting small { font-size: 11px; color: #909399; line-height: 1.6; }
.form-hint { font-size: 11px; color: #8c8c8c; background: #fafafa; border-radius: 6px; padding: 8px 10px; margin-bottom: 12px; line-height: 1.6; }
.student-roster-toolbar { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 10px 12px; border: 1px solid #e6edf7; border-radius: 8px; background: #f8fbff; }
.student-roster-summary { font-size: 13px; color: #64748b; }
.student-roster-summary i { margin-right: 5px; color: #2563eb; }
.student-roster-summary b { color: #1f2937; font-size: 15px; }
.student-roster-toolbar .btn i { margin-right: 4px; }
.student-add-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.student-add-row .input { flex: 1; min-width: 140px; }
.student-add-row .input:nth-child(2) { flex: 0 0 150px; min-width: 0; }
.student-add-row .btn i { margin-right: 4px; }
.batch-box { margin-top: 10px; padding: 12px; border: 1px solid #e5edf7; border-radius: 8px; background: #f8fbff; }
.batch-actions { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 8px; }
.batch-hint { font-size: 11px; color: #94a3b8; }
.student-chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; max-height: 260px; overflow-y: auto; padding: 10px; background: #fafbfc; border: 1px solid #eef2f7; border-radius: 8px; }
.student-chip { display: inline-flex; align-items: center; gap: 6px; padding: 4px 5px 4px 10px; background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; font-size: 12px; color: #475569; }
.student-chip-name { font-weight: 500; }
.student-chip-no { font-size: 11px; color: #94a3b8; }
.student-chip-remove { border: none; background: none; color: #a0aec0; cursor: pointer; width: 18px; height: 18px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-size: 10px; padding: 0; }
.student-chip-remove:hover { background: #fee2e2; color: #dc2626; }
.student-empty { margin-top: 12px; padding: 16px; text-align: center; font-size: 12px; color: #94a3b8; background: #fafbfc; border: 1px dashed #e2e8f0; border-radius: 8px; }
.student-empty i { margin-right: 4px; }
.bind-empty { display: flex; align-items: center; gap: 14px; border: 1px dashed #b9d6f5; border-radius: 8px; padding: 16px 18px; background: #f6fbff; cursor: pointer; }
.bind-empty:hover { border-color: #1677ff; background: #eff8ff; }
.bind-empty-icon { width: 42px; height: 42px; border-radius: 50%; background: #e6f4ff; color: #1677ff; display: flex; align-items: center; justify-content: center; font-size: 18px; flex-shrink: 0; }
.bind-empty-title { font-size: 14px; font-weight: 600; color: #1f2937; }
.bind-empty-desc { font-size: 12px; color: #8c8c8c; margin-top: 3px; }
.bind-empty > .btn { margin-left: auto; }
.bound-list { display: flex; flex-direction: column; gap: 12px; }
.bound-list-tip { font-size: 12px; color: #64748b; background: #f8fbff; border: 1px solid #e3eefb; border-radius: 7px; padding: 8px 10px; }
.bound-list-tip i { margin-right: 4px; color: #60a5fa; }
.bound-card { display: flex; gap: 16px; border: 1px solid #e6edf7; border-radius: 8px; padding: 14px; background: #fbfdff; }
.bound-card.current { border-color: #93c5fd; background: #f4faff; box-shadow: 0 0 0 1px rgba(37, 99, 235, .06); }
.bound-cover { width: 120px; height: 108px; border-radius: 6px; overflow: hidden; background: #eef2f7; flex-shrink: 0; display: flex; align-items: center; justify-content: center; }
.bound-cover img { width: 100%; height: 100%; object-fit: cover; }
.bound-cover-empty { display: flex; flex-direction: column; gap: 5px; align-items: center; color: #9aa5b1; font-size: 11px; }
.bound-cover-empty i { font-size: 22px; }
.bound-main { flex: 1; min-width: 0; }
.bound-title-row { display: flex; justify-content: space-between; gap: 14px; align-items: flex-start; }
.bound-title { font-size: 15px; font-weight: 650; color: #1f2937; }
.bound-tags { display: flex; gap: 7px; align-items: center; margin-top: 5px; }
.tag { font-size: 11px; color: #64748b; background: #f1f5f9; padding: 2px 7px; border-radius: 10px; }
.bound-actions { display: flex; gap: 6px; flex-shrink: 0; }
.current-tag i { margin-right: 4px; }
.bound-meta { display: flex; flex-wrap: wrap; gap: 4px 22px; margin-top: 9px; font-size: 12px; color: #606266; }
.meta-item b { color: #8c8c8c; font-weight: 500; }
.gold-details { margin-top: 8px; font-size: 12px; color: #606266; }
.gold-details summary { cursor: pointer; color: #1677ff; font-size: 12px; }
.gold-grid { display: grid; gap: 6px; margin-top: 8px; padding: 10px 12px; background: #f8fafc; border-radius: 6px; line-height: 1.7; }
.gold-grid b { color: #475569; }
.gold-grid p { margin: 1px 0 0; white-space: pre-wrap; }
.section-add-head { display: flex; align-items: center; gap: 14px; }
.section-block { border: 1px solid #e8edf4; border-radius: 10px; padding: 14px 16px 12px; margin-top: 14px; background: #fff; }
.section-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.section-name-wrap { display: flex; align-items: center; gap: 9px; flex: 1; min-width: 0; }
.section-index { width: 24px; height: 24px; border-radius: 50%; background: #1677ff; color: #fff; display: inline-flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 600; flex-shrink: 0; }
.section-name-input { border: 1px solid transparent; background: transparent; border-radius: 4px; padding: 4px 6px; font-size: 14px; font-weight: 600; color: #1f2937; flex: 1; min-width: 0; outline: none; }
.section-name-input:hover, .section-name-input:focus { border-color: #b9d6f5; background: #fbfdff; }
.section-tools, .q-tools { display: flex; align-items: center; gap: 5px; flex-shrink: 0; }
.tool-btn { border: 1px solid #e6edf7; background: #fff; width: 26px; height: 26px; border-radius: 5px; color: #6b7a90; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; }
.tool-btn:hover:not(:disabled) { border-color: #1677ff; color: #1677ff; }
.tool-btn:disabled { opacity: .35; cursor: default; }
.tool-btn.danger:hover { border-color: #f56c6c; color: #f56c6c; }
.section-empty { text-align: center; color: #a0aec0; font-size: 12px; padding: 15px; margin-top: 10px; background: #fafbfc; border-radius: 6px; }
.q-item { display: flex; gap: 10px; align-items: flex-start; border-top: 1px solid #f0f3f8; padding: 13px 0 10px; margin-top: 10px; }
.q-num { width: 22px; height: 22px; border-radius: 5px; background: #eef4fc; color: #1677ff; font-size: 12px; font-weight: 600; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; margin-top: 1px; }
.q-content { flex: 1; min-width: 0; }
.q-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.q-type { font-size: 11px; color: #1677ff; background: #e6f4ff; padding: 2px 7px; border-radius: 10px; }
.q-score { font-size: 11px; color: #8c8c8c; }
.q-kp { font-size: 11px; color: #8c8c8c; }
.q-stem { font-size: 13px; color: #303133; line-height: 1.65; margin-top: 6px; white-space: pre-wrap; }
.section-foot { border-top: 1px dashed #e6edf7; padding-top: 10px; margin-top: 3px; }
.side-card { position: sticky; top: 100px; }
.overview-row { display: flex; justify-content: space-between; align-items: center; font-size: 12px; padding: 7px 0; border-bottom: 1px solid #f3f5f9; color: #8c8c8c; gap: 10px; }
.overview-row b { color: #303133; font-weight: 600; text-align: right; }
.overview-desc { font-size: 11px; color: #9ca3af; line-height: 1.6; margin-top: 8px; }
.type-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-top: 14px; }
.type-stat { background: #f7faff; border-radius: 6px; padding: 6px 4px; text-align: center; font-size: 11px; color: #1677ff; }
.type-stat b { display: block; font-size: 15px; margin-top: 2px; }
.type-stat.zero { color: #b5bfcc; background: #fafbfc; }
.side-tip { margin-top: 14px; font-size: 11px; color: #9ca3af; line-height: 1.65; background: #fafbfc; border-radius: 6px; padding: 8px 9px; }
.side-tip i { color: #f0b400; margin-right: 3px; }
.side-save { width: 100%; margin-top: 14px; }
.picker-toolbar { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; }
.picker-toolbar .input { flex: 1; }
.picker-count { font-size: 12px; color: #9ca3af; white-space: nowrap; }
.picker-foot-hint { margin-right: auto; font-size: 12px; color: #94a3b8; }
.sample-list { max-height: 55vh; overflow-y: auto; border: 1px solid #eef1f6; border-radius: 8px; }
.sample-option { display: flex; align-items: center; gap: 12px; padding: 11px 14px; border-bottom: 1px solid #f2f4f8; cursor: pointer; }
.sample-option:last-child { border-bottom: none; }
.sample-option:hover { background: #f8fbff; }
.sample-option.selected { background: #eff8ff; }
.sample-radio { color: #1677ff; font-size: 15px; width: 18px; text-align: center; }
.sample-info { flex: 1; min-width: 0; }
.sample-title { font-size: 13px; font-weight: 600; color: #1f2937; }
.sample-meta { font-size: 11px; color: #8c8c8c; margin-top: 4px; display: flex; align-items: center; gap: 6px; }
.sample-frames { font-size: 11px; color: #9ca3af; white-space: nowrap; }
.q-textarea { resize: vertical; line-height: 1.6; }
.q-form-row { display: flex; gap: 12px; }
.q-form-row .form-item { min-width: 0; }
.option-row { display: flex; align-items: center; gap: 8px; margin-bottom: 7px; }
.option-row input[type=radio], .option-row input[type=checkbox] { width: 16px; height: 16px; accent-color: #1677ff; flex-shrink: 0; }
.option-key { width: 20px; font-weight: 600; color: #606266; font-size: 12px; }
.option-text { flex: 1; }
.judge-options { display: flex; gap: 12px; }
.judge-option { display: flex; align-items: center; gap: 6px; border: 1px solid #e4e7ed; border-radius: 6px; padding: 8px 18px; cursor: pointer; font-size: 13px; font-weight: 500 !important; color: #606266; }
.judge-option.active { border-color: #1677ff; background: #e6f4ff; color: #1677ff; }
.judge-option input { accent-color: #1677ff; }
.q-modal { max-height: 88vh; overflow-y: auto; }
.empty-tip { text-align: center; padding: 32px 20px; color: #9ca3af; font-size: 13px; }
.loading-card { padding: 30px; }
@media (max-width: 1200px) { .ce-layout { grid-template-columns: 1fr; } .side-card { position: static; } .ce-form-grid { grid-template-columns: 1fr 1fr; } }
</style>

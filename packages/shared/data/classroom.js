// 课堂教学（随堂测评）— 共享数据、判分与演示数据
//
// 管理端（5002）与训练端（5001）是两个不同的 origin，不能共用 localStorage。
// 本地原型用 Vite 中间件 `/api/classroom` 读写同一个 JSON（见 scripts/classroom-persist.mjs）；
// 静态部署或接口不可用时降级到 localStorage。

const API = '/api/classroom'
const STORAGE_KEY = 'ai-sp-classroom-demo-v2'
export const isStaticProduction = () => {
  if (typeof window === 'undefined') return false
  const h = window.location.hostname
  return h !== 'localhost' && h !== '127.0.0.1'
}

export const QUESTION_TYPES = [
  { value: 'single', label: '单项选择题', short: '单选' },
  { value: 'multiple', label: '多项选择题', short: '多选' },
  { value: 'judge', label: '判断题', short: '判断' },
  { value: 'fill', label: '填空题', short: '填空' },
  { value: 'short', label: '简答题', short: '简答' },
  { value: 'report', label: '影像报告书写题', short: '报告' }
]
export const QUESTION_TYPE_MAP = Object.fromEntries(QUESTION_TYPES.map(t => [t.value, t]))

export const ACTIVITY_STATUS_TEXT = {
  draft: '草稿', ready: '待开始', ongoing: '进行中', ended: '已结束'
}
export const SECTION_STATUS_TEXT = { pending: '未开始', open: '进行中', closed: '已结束' }
export const SUBMIT_MODE_OPTIONS = [
  { value: 'section', label: '逐节提交', desc: '每小节单独提交，提交后锁定；按课堂进度逐节作答。' },
  { value: 'step', label: '分步提交', desc: '按步骤逐次提交，每一步完成后进入下一步。' },
  { value: 'whole', label: '整卷提交', desc: '全部题目完成后统一提交。' }
]
/** 演示默认口径：某知识点掌握度（得分率）低于 75% 判为薄弱 */
export const WEAK_KNOWLEDGE_THRESHOLD = 0.75

export function pad2(n) { return String(n).padStart(2, '0') }
export function formatDateTime(d = new Date()) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}
export function makeId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

export function emptyActivity() {
  return {
    id: '', title: '', students: [],
    reportSampleIds: [], reportSampleId: '', reportTitle: '',
    status: 'draft', submitMode: 'section', allowEditSubmitted: false,
    sections: [{ id: makeId('sec'), title: '第一小节', order: 1, status: 'pending', questionIds: [] }],
    questions: [], submissions: {},
    createdAt: '', updatedAt: '', startedAt: null, endedAt: null, currentSectionId: null
  }
}

export function activityOf(state, id) {
  return (state.activities || []).find(a => a.id === id) || null
}
export function memberById(activity, id) {
  return activity?.students?.find(m => m.id === id) || null
}

/** 在单个课堂活动内匹配学员（学员直接维护在活动上） */
export function studentOf(activity, { name = '', examNumber = '' } = {}) {
  return (activity?.students || []).find(m =>
    (name && m.name === name) || (examNumber && String(m.studentNo) === String(examNumber))
  ) || null
}

/** 训练端无登录：用演示账号姓名/学号匹配课堂活动中的学员 */
export function resolveStudent(state, identity = {}, activityId = '') {
  const list = (state?.activities || []).filter(a => !activityId || a.id === activityId)
  for (const activity of list) {
    const member = studentOf(activity, identity)
    if (member) return { activity, member }
  }
  return null
}

/** 一套题目对应一个影像报告：取当前报告的小节 / 题目 */
export function sectionsForReport(activity, reportSampleId = activity?.reportSampleId) {
  return (activity?.sections || []).filter(s => !s.reportSampleId || s.reportSampleId === reportSampleId)
}
export function questionsForReport(activity, reportSampleId = activity?.reportSampleId) {
  return (activity?.questions || []).filter(q => !q.reportSampleId || q.reportSampleId === reportSampleId)
}
export function sortedSections(activity, reportSampleId = activity?.reportSampleId) {
  return sectionsForReport(activity, reportSampleId).slice().sort((a, b) => (a.order || 0) - (b.order || 0))
}
export function sectionQuestions(activity, section) {
  const ids = section.questionIds || []
  return ids.map(id => (activity.questions || []).find(q => q.id === id)).filter(Boolean)
}
export function questionById(activity, id) {
  return (activity.questions || []).find(q => q.id === id) || null
}
export function findSectionOfQuestion(activity, qid) {
  return (activity.sections || []).find(sec => (sec.questionIds || []).includes(qid)) || null
}
export function nextPendingSection(activity) {
  return sortedSections(activity).find(sec => sec.status === 'pending') || null
}

/** 修改权限计算：活动级、小节级、题目级任一开放即可修改对应作答 */
export function editableQuestionIdsFor(activity, section) {
  if (!activity || !section) return []
  if (activity.allowEditSubmitted || section.allowEditSubmitted) return [...(section.questionIds || [])]
  return (section.questionIds || []).filter(id => !!questionById(activity, id)?.allowEditSubmitted)
}

// ── answer / grading ─────────────────────────────────────────────
export function isAnswerEmpty(v) {
  if (v === undefined || v === null) return true
  if (typeof v === 'string') return !v.trim()
  if (Array.isArray(v)) return v.length === 0
  return false
}

function normText(s) {
  return String(s == null ? '' : s).replace(/[\s，。；、,.;:：()（）【】\[\]“”"'《》<>_\-—–]/g, '').toLowerCase()
}

export function splitAccepted(answer) {
  return String(answer || '').split(/[|｜;；\/]/).map(s => s.trim()).filter(Boolean)
}

function deriveKeywords(reference) {
  const parts = String(reference || '').split(/[，。；、,.;\n]/).map(s => s.trim()).filter(s => s.length >= 2)
  return [...new Set(parts)].slice(0, 8)
}

/**
 * 本地演示判分：
 *  - 单选 / 判断：与答案一致得分；
 *  - 多选：全部选对得分，多选少选均不得分；
 *  - 填空：与参考答案（或可接受答案）去空白/标点后比较；
 *  - 简答 / 报告书写：按“评分关键词”命中比例估算，达到 minKeywords 即视为掌握该题。
 *    正式版此处替换为 AI 评分（按评分要点），接口保持 gradeQuestion 不变。
 */
export function gradeQuestion(question, value) {
  const max = Number(question?.score) || 0
  const type = question?.type || 'single'
  const empty = isAnswerEmpty(value)
  if (empty) return { score: 0, max, ratio: 0, correct: false, answered: false, detail: {} }

  if (type === 'single' || type === 'judge') {
    const ok = String(value) === String(question.answer)
    return { score: ok ? max : 0, max, ratio: ok ? 1 : 0, correct: ok, answered: true, detail: {} }
  }
  if (type === 'multiple') {
    const ans = new Set((question.answer || []).map(String))
    const got = new Set((value || []).map(String))
    const ok = ans.size === got.size && [...ans].every(v => got.has(v))
    return { score: ok ? max : 0, max, ratio: ok ? 1 : 0, correct: ok, answered: true, detail: {} }
  }
  if (type === 'fill') {
    const accepted = question.acceptAnswers?.length ? question.acceptAnswers : splitAccepted(question.answer)
    const ok = accepted.some(a => normText(a) === normText(value))
    return { score: ok ? max : 0, max, ratio: ok ? 1 : 0, correct: ok, answered: true, detail: {} }
  }
  // short / report
  const rawKeywords = (question.keywords?.length ? question.keywords : deriveKeywords(question.answer))
    .map(k => String(k).trim()).filter(Boolean)
  const kws = [...new Set(rawKeywords)]
  const answerNorm = normText(value)
  const matched = kws.filter(k => answerNorm.includes(normText(k)))
  const need = Math.max(1, Math.min(question.minKeywords || Math.ceil(kws.length * 0.5) || 1, kws.length || 1))
  const ratio = kws.length ? Math.min(1, matched.length / need) : 1
  const score = Math.round(max * ratio * 2) / 2
  return {
    score, max, ratio, correct: ratio >= 0.6, answered: true,
    detail: { matchedKeywords: matched, matchedCount: matched.length, requiredKeywords: need, keywordTotal: kws.length }
  }
}

export function formatAnswer(question, value) {
  if (isAnswerEmpty(value)) return '未作答'
  const type = question?.type
  if (type === 'single' || type === 'multiple') {
    const arr = Array.isArray(value) ? value : [value]
    return arr.map(k => {
      const opt = (question.options || []).find(o => String(o.key) === String(k))
      return opt ? `${opt.key}. ${opt.text}` : String(k)
    }).join('；')
  }
  if (type === 'judge') return value === true || value === 'true' ? '正确' : '错误'
  if (type === 'fill' || type === 'short' || type === 'report') return String(value)
  return String(value)
}

export function correctAnswerText(question) {
  const type = question?.type
  if (type === 'judge') return question.answer === true || question.answer === 'true' ? '正确' : '错误'
  if (type === 'single' || type === 'multiple') return formatAnswer(question, question.answer)
  return question.answer || ''
}

// ── submissions / summaries ─────────────────────────────────────
export function submissionsOf(activity) {
  return activity?.submissions || {}
}

export function submissionOf(activity, studentId) {
  return (activity?.submissions || {})[studentId] || null
}

export function submittedSectionIds(activity, studentId) {
  const sub = submissionOf(activity, studentId)
  if (!sub) return []
  const currentIds = new Set(sectionsForReport(activity).map(s => s.id))
  return Object.keys(sub.sectionSubmittedAt || {}).filter(id => currentIds.has(id))
}
export function isSectionSubmitted(activity, studentId, sectionId) {
  return submittedSectionIds(activity, studentId).includes(sectionId)
}

/** 计算某个学生在本活动所有已作答题目上的结果 */
export function evaluateSubmission(activity, submission) {
  const items = []
  let totalScore = 0, maxScore = 0, answeredMax = 0
  const kpMap = new Map()
  for (const q of questionsForReport(activity)) {
    const max = Number(q.score) || 0
    maxScore += max
    const raw = submission?.answers ? submission.answers[q.id] : undefined
    const g = gradeQuestion(q, raw)
    const item = { questionId: q.id, ...g }
    items.push(item)
    totalScore += g.score
    if (g.answered) {
      answeredMax += max
      const kp = q.knowledgePoint || '未标注知识点'
      if (!kpMap.has(kp)) kpMap.set(kp, { name: kp, score: 0, max: 0 })
      const e = kpMap.get(kp)
      e.score += g.score
      e.max += max
    }
  }
  const kps = [...kpMap.values()].map(x => ({ ...x, accuracy: x.max ? x.score / x.max : 0 }))
  const weakKps = kps.filter(k => k.accuracy < WEAK_KNOWLEDGE_THRESHOLD).map(k => k.name)
  return {
    items, totalScore: Math.round(totalScore * 10) / 10, maxScore,
    answeredMax, accuracy: answeredMax ? totalScore / answeredMax : 0,
    kps, weakKps
  }
}

export function sectionScore(activity, submission, section) {
  let score = 0, max = 0
  for (const q of sectionQuestions(activity, section)) {
    const g = gradeQuestion(q, submission?.answers ? submission.answers[q.id] : undefined)
    score += g.score; max += Number(q.score) || 0
  }
  return { score, max }
}

/**
 * 课堂学情汇总：交给教师端报告页使用。
 * 仅统计已提交学生的已作答题目；未开放/未提交的题目不计入正确率分母。
 */
export function summarizeActivity(activity) {
  const members = activity?.students || []
  const subs = submissionsOf(activity)
  const currentQuestions = questionsForReport(activity)
  const rows = []
  for (const m of members) {
    const sub = subs[m.id]
    if (!sub) continue
    const ev = evaluateSubmission(activity, sub)
    const hasAny = ev.items.some(i => i.answered)
    if (!hasAny) continue
    rows.push({
      studentId: m.id, name: m.name, studentNo: m.studentNo,
      submission: sub, ...ev,
      submittedAt: sub.submittedAt || '',
      sectionSubmitted: submittedSectionIds(activity, m.id)
    })
  }
  const submittedCount = rows.length
  const total = members.length
  const avgScore = submittedCount ? rows.reduce((s, r) => s + r.totalScore, 0) / submittedCount : 0
  const avgAccuracy = submittedCount ? rows.reduce((s, r) => s + r.accuracy, 0) / submittedCount : 0
  const maxScore = currentQuestions.reduce((s, q) => s + (Number(q.score) || 0), 0)

  const kpNames = [...new Set(currentQuestions.map(q => q.knowledgePoint || '未标注知识点'))]
  const knowledgePoints = kpNames.map(name => {
    const qs = currentQuestions.filter(q => (q.knowledgePoint || '未标注知识点') === name)
    let score = 0, max = 0, correctCount = 0, answeredCount = 0
    const weakStudents = []
    for (const r of rows) {
      let s = 0, m = 0, a = 0
      for (const q of qs) {
        const item = r.items.find(x => x.questionId === q.id)
        if (!item || !item.answered) continue
        s += item.score; m += item.max; a += item.ratio
        if (item.correct) correctCount += 1
        answeredCount += 1
      }
      score += s; max += m
      if (m > 0 && s / m < WEAK_KNOWLEDGE_THRESHOLD) {
        weakStudents.push({ studentId: r.studentId, name: r.name, accuracy: s / m })
      }
    }
    return {
      name, questionCount: qs.length, score, max,
      accuracy: max ? score / max : 0,
      answeredCount, correctCount,
      weak: max > 0 && score / max < WEAK_KNOWLEDGE_THRESHOLD,
      weakStudents
    }
  })

  const questions = currentQuestions.map((q, i) => {
    let score = 0, max = 0, answeredCount = 0, correctCount = 0, ratioSum = 0
    for (const r of rows) {
      const item = r.items.find(x => x.questionId === q.id)
      if (!item || !item.answered) continue
      score += item.score; max += item.max; answeredCount += 1; ratioSum += item.ratio
      if (item.correct) correctCount += 1
    }
    let optionStats = []
    if (q.type === 'multiple' && Array.isArray(q.options)) {
      const correctKeys = new Set((q.answer || []).map(String))
      const chosen = new Map((q.options || []).map(o => [String(o.key), 0]))
      for (const r of rows) {
        const item = r.items.find(x => x.questionId === q.id)
        if (!item || !item.answered) continue
        const picked = Array.isArray(r.submission?.answers?.[q.id]) ? r.submission.answers[q.id].map(String) : []
        for (const key of chosen.keys()) if (picked.includes(key)) chosen.set(key, chosen.get(key) + 1)
      }
      optionStats = (q.options || []).map(o => ({
        key: o.key, text: o.text, correct: correctKeys.has(String(o.key)),
        chosenCount: chosen.get(String(o.key)) || 0,
        chosenRate: answeredCount ? (chosen.get(String(o.key)) || 0) / answeredCount : 0
      }))
    }
    return {
      index: i + 1, id: q.id, type: q.type, score: q.score, stem: q.stem,
      knowledgePoint: q.knowledgePoint || '未标注知识点',
      optionStatGroup: q.optionStatGroup || '',
      optionStats,
      answeredCount, correctCount,
      accuracy: answeredCount ? ratioSum / answeredCount : 0,
      avgScore: answeredCount ? score / answeredCount : 0,
      weak: answeredCount > 0 && ratioSum / answeredCount < WEAK_KNOWLEDGE_THRESHOLD
    }
  })

  return {
    activityId: activity.id, totalStudents: total, submittedCount,
    participationRate: total ? submittedCount / total : 0,
    averageScore: Math.round(avgScore * 10) / 10,
    maxScore,
    averageAccuracy: avgAccuracy,
    rows: rows.sort((a, b) => a.totalScore - b.totalScore),
    knowledgePoints,
    questions,
    weakKnowledgePoints: knowledgePoints.filter(k => k.weak)
  }
}

/**
 * 课堂学情分析（本地规则生成，不调用大模型）：
 * · 按真实已提交作答汇总各知识点掌握情况；
 * · 对标注了 optionStatGroup 的多选题做选项级识别率分析（如高危斑块4个征象）；
 * · 无提交时返回 null，由报告页展示空态。
 */
export function buildLearningAnalysis(activity, summary) {
  if (!summary || !summary.submittedCount) return null
  const fmt = n => `${Math.round((n || 0) * 100)}%`
  const strong = (summary.knowledgePoints || []).filter(k => !k.weak && k.answeredCount > 0).sort((a, b) => b.accuracy - a.accuracy)
  const weak = (summary.knowledgePoints || []).filter(k => k.weak).sort((a, b) => a.accuracy - b.accuracy)
  const sectionCount = sectionsForReport(activity).length
  const firstParts = []
  firstParts.push(`通过${sectionCount}个小节的互动测评发现，`)
  if (strong.length) firstParts.push(`参评学生对${strong.map(k => k.name).join('、')}等基础知识掌握较好，`)
  firstParts.push(`整体平均正确率为${fmt(summary.averageAccuracy)}。`)
  if (weak.length) firstParts.push(`相对薄弱的知识点为${weak.map(k => `${k.name}（${fmt(k.accuracy)}）`).join('、')}。`)
  else firstParts.push('各知识点掌握较均衡，暂未发现明显薄弱知识点。')
  const paragraphs = [firstParts.join('')]

  const featureGroups = []
  for (const q of summary.questions || []) {
    if (!q.optionStatGroup || q.type !== 'multiple' || !q.answeredCount) continue
    const correctStats = (q.optionStats || []).filter(o => o.correct)
    if (!correctStats.length) continue
    const sorted = [...correctStats].sort((a, b) => a.chosenRate - b.chosenRate)
    const weakest = sorted[0]
    const averageRate = correctStats.reduce((s, o) => s + o.chosenRate, 0) / correctStats.length
    featureGroups.push({ label: q.optionStatGroup, questionId: q.id, answeredCount: q.answeredCount, averageRate, weakest, stats: correctStats })
    let text = `进一步分析${q.optionStatGroup}的识别情况：各征象平均识别率为${fmt(averageRate)}，其中${weakest.text}的识别率最低（${fmt(weakest.chosenRate)}）。`
    if (weakest.chosenRate < WEAK_KNOWLEDGE_THRESHOLD) text += '提示学生对该征象的影像特征及形成机制认识不足，建议结合典型影像重点讲评。'
    paragraphs.push(text)
  }
  return {
    paragraphs,
    strongKnowledgePoints: strong.map(k => k.name),
    weakKnowledgePoints: weak.map(k => k.name),
    featureGroups
  }
}

// ── local persistence ───────────────────────────────────────────
let cache = null
let staticBootResetDone = false

export function getClassroomCache() { return cache }

/** 兼容上一版「班级 → 活动」数据：把班级成员迁移为活动上的学员名单。 */
function normalizeClassroomState(data) {
  if (!data || !Array.isArray(data.activities)) return null
  const legacyClasses = Array.isArray(data.classes) ? data.classes : []
  for (const activity of data.activities) {
    if (!Array.isArray(activity.students)) {
      const legacy = legacyClasses.find(c => c.id === activity.classId)
      activity.students = legacy?.members ? JSON.parse(JSON.stringify(legacy.members)) : []
    }
    if (!Array.isArray(activity.reportSampleIds)) {
      activity.reportSampleIds = activity.reportSampleId ? [activity.reportSampleId] : []
    }
    if (!activity.reportSampleId || !activity.reportSampleIds.includes(activity.reportSampleId)) {
      activity.reportSampleId = activity.reportSampleIds[0] || ''
    }
    // 一套题目对应一个报告：旧数据的小节/题目尚无绑定时，归属活动当前报告。
    for (const sec of activity.sections || []) {
      if (!sec.reportSampleId) sec.reportSampleId = activity.reportSampleId
    }
    for (const q of activity.questions || []) {
      if (!q.reportSampleId) q.reportSampleId = activity.reportSampleId
    }
    delete activity.classId
  }
  return { version: 2, activities: data.activities }
}

export async function loadClassroomState({ force = false } = {}) {
  if (cache && !force) return cache
  let data = null
  if (!isStaticProduction()) {
    try {
      const res = await fetch(API, { cache: 'no-store' })
      if (res.ok) data = await res.json()
    } catch { /* fall through */ }
  } else if (!staticBootResetDone) {
    // 静态托管演示：每次刷新页面/重新打开静态页都从初始演示数据重新开始；
    // 仅本次页面生命周期内（单页路由切换与轮询）保留作答进度。
    staticBootResetDone = true
    try { localStorage.removeItem(STORAGE_KEY) } catch { /* ignore */ }
  }
  data = normalizeClassroomState(data)
  if (!data) {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (raw) data = normalizeClassroomState(JSON.parse(raw))
    } catch { data = null }
  }
  if (!data) data = createClassroomSeed()
  cache = data
  return cache
}

export async function saveClassroomState(state) {
  cache = state
  if (!isStaticProduction()) {
    try {
      const res = await fetch(API, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(state)
      })
      if (!res.ok) throw new Error(`保存接口返回 ${res.status}`)
      return state
    } catch (e) {
      if (/保存接口返回/.test(e?.message || '')) throw e
    }
  }
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)) } catch { /* ignore quota */ }
  return state
}

/**
 * 仅静态托管演示使用的学员自助推进：学员提交了当前开放小节、且后面还有待开放小节时，
 * 自动关闭已提交的小节并开放下一小节（有后端时仍由教师在管理端控制）。
 * 返回新开放的小节；没有推进则返回 null。
 */
export function advanceStaticDemoSection(activity, studentId) {
  if (!activity || activity.status !== 'ongoing' || !studentId) return null
  const ordered = sortedSections(activity)
  const open = ordered.find(s => s.status === 'open')
  if (!open || !submittedSectionIds(activity, studentId).includes(open.id)) return null
  const idx = ordered.findIndex(s => s.id === open.id)
  // 后面的小节可能已经预先标记为开放（静态演示种子），同样视为可推进的下一节。
  const next = ordered.slice(idx + 1).find(s => s.status === 'pending' || s.status === 'open')
  if (!next) return null
  open.status = 'closed'
  next.status = 'open'
  activity.currentSectionId = next.id
  activity.updatedAt = formatDateTime()
  return next
}

// ── 个性化课后练习（本地演示题库）────────────────────────────────
// 正式版由 AI 依据学生错题与薄弱知识点生成题目；本地演示用按知识点标注的巩固题库模拟推送。
const PRACTICE_BANK = {
  '检查方法选择': [
    {
      type: 'single', score: 10,
      stem: '为评估肺部肿块的强化特征及有无异常体循环供血动脉，首选的影像学检查方法是？',
      options: [{ key: 'A', text: '胸部CT平扫+增强' }, { key: 'B', text: '胸部DR正侧位' }, { key: 'C', text: '上腹部超声' }, { key: 'D', text: '头颅MR平扫' }],
      answer: 'A', analysis: '增强扫描可显示病灶强化特征及异常供血动脉，是评估肺部肿块的常用检查方法。'
    },
    {
      type: 'multiple', score: 10,
      stem: '与胸部CT平扫相比，胸部CT增强扫描的优势包括哪些？',
      options: [{ key: 'A', text: '可显示病灶的强化特征' }, { key: 'B', text: '有助于显示异常供血血管' }, { key: 'C', text: '有助于判断病灶内坏死或囊变' }, { key: 'D', text: '可完全替代病理诊断' }],
      answer: ['A', 'B', 'C'], analysis: '增强CT可提供病灶强化及血管信息，但影像学不能完全替代病理诊断。'
    },
    {
      type: 'judge', score: 5,
      stem: '判断：胸部CT平扫即可明确异常体循环供血动脉的起源和走行。',
      answer: false, analysis: '平扫通常不能清晰显示供血动脉来源，增强CT或血管造影对判断供血动脉更有帮助。'
    }
  ],
  '影像征象识别': [
    {
      type: 'single', score: 10,
      stem: '增强CT发现右肺下叶后底段紧贴膈面的团块，并见源自胸主动脉的供血动脉，最支持的诊断是？',
      options: [{ key: 'A', text: '肺隔离症' }, { key: 'B', text: '大叶性肺炎' }, { key: 'C', text: '肺结核球' }, { key: 'D', text: '周围型肺癌' }],
      answer: 'A', analysis: '下叶后底段紧贴膈面的团块并获得体循环供血动脉，是肺隔离症的典型提示。'
    },
    {
      type: 'multiple', score: 10,
      stem: '描述肺部肿块时，影像报告应包括哪些内容？',
      options: [{ key: 'A', text: '病灶所在的肺叶、肺段' }, { key: 'B', text: '大小、形态及边界' }, { key: 'C', text: '密度、强化及有无坏死/钙化' }, { key: 'D', text: '与周围血管、支气管的关系' }, { key: 'E', text: '患者配偶的职业' }],
      answer: ['A', 'B', 'C', 'D'], analysis: '影像描述围绕定位、形态、密度/强化和毗邻关系；E 项不属于影像所见。'
    },
    {
      type: 'fill', score: 10,
      stem: '肺隔离症的异常体循环供血动脉常起源于____。',
      answer: '胸主动脉', acceptAnswers: ['胸主动脉', '主动脉', '降主动脉'], analysis: '肺隔离症的异常体循环供血动脉多来自胸主动脉，也可来自腹主动脉等其他体循环动脉。'
    }
  ],
  '诊断与鉴别诊断': [
    {
      type: 'single', score: 10,
      stem: '肺隔离症最具有诊断提示价值的影像学征象是？',
      options: [{ key: 'A', text: '增强扫描发现病灶异常体循环供血动脉' }, { key: 'B', text: '病灶内部钙化' }, { key: 'C', text: '周围卫星灶' }, { key: 'D', text: '空洞形成' }],
      answer: 'A', analysis: '发现异常体循环供血动脉是肺隔离症最具特征性的影像学依据之一。'
    },
    {
      type: 'multiple', score: 10,
      stem: '下列关于肺隔离症的说法，正确的有哪些？',
      options: [{ key: 'A', text: '好发于下叶后基底段' }, { key: 'B', text: '可有体循环异常供血动脉' }, { key: 'C', text: '增强CT有助于显示供血动脉的来源' }, { key: 'D', text: '所有病例均表现为含气囊腔' }],
      answer: ['A', 'B', 'C'], analysis: '肺隔离症可表现为实性团块或囊实性病变，并非所有病例都表现为含气囊腔。'
    },
    {
      type: 'short', score: 15,
      stem: '请写出影像学支持肺隔离症的两个要点。',
      answer: '下叶后基底段紧贴膈面的团块，增强 CT 见到体循环供血动脉（多源自胸主动脉）。',
      keywords: ['下叶', '后基底段', '后底段', '紧贴膈面', '体循环供血动脉', '胸主动脉'],
      minKeywords: 3,
      analysis: '可从好发部位、形态及异常供血动脉三个方面作答。'
    }
  ],
  '报告书写规范': [
    {
      type: 'single', score: 10,
      stem: '影像诊断意见通常不包括下列哪项？',
      options: [{ key: 'A', text: '诊断倾向' }, { key: 'B', text: '主要影像学依据' }, { key: 'C', text: '进一步检查或处理建议' }, { key: 'D', text: '患者职业暴露史' }],
      answer: 'D', analysis: '诊断意见围绕影像诊断、依据及建议展开；职业暴露史属于病史内容。'
    },
    {
      type: 'multiple', score: 10,
      stem: '完整的影像诊断意见一般包括哪些要素？',
      options: [{ key: 'A', text: '诊断倾向（定位、定性）' }, { key: 'B', text: '主要影像学依据' }, { key: 'C', text: '进一步检查或处理建议' }, { key: 'D', text: '检查设备的采购价格' }],
      answer: ['A', 'B', 'C'], analysis: '诊断意见应给出定位、定性倾向及依据，并提出进一步检查或处理建议。'
    },
    {
      type: 'judge', score: 5,
      stem: '判断：影像诊断意见中应明确写出诊断倾向、主要依据以及进一步检查建议。',
      answer: true, analysis: '完整的诊断意见需包括定位、定性倾向、依据及建议。'
    }
  ]
}

export function buildPersonalizedPractice(activity, submission) {
  const ev = evaluateSubmission(activity, submission)
  const weak = ev.weakKps
  if (!weak.length) return { weakKps: [], questions: [] }
  const perKp = new Map(weak.map(k => [k, [...(PRACTICE_BANK[k] || [])]]))
  const picked = []
  const pool = []
  weak.forEach(k => { const arr = perKp.get(k) || []; if (arr.length) { picked.push({ ...arr.shift(), knowledgePoint: k }); pool.push(...arr.map(q => ({ ...q, knowledgePoint: k }))) } })
  for (const q of pool) { if (picked.length >= 3) break; picked.push(q) }
  return { weakKps: weak, questions: picked.slice(0, 3) }
}

// ── demo seed ────────────────────────────────────────────────────
function buildQuestionSet(prefix) {
  const p = (n) => `${prefix}-q${n}`
  return [
    {
      id: p(1), type: 'single', score: 10, knowledgePoint: '检查方法选择',
      stem: '本例需明确右肺下叶病变的形态、范围及其血供情况，首选的检查方法是？',
      options: [
        { key: 'A', text: '胸部CT平扫+增强' }, { key: 'B', text: '胸部DR正侧位' },
        { key: 'C', text: '上腹部超声' }, { key: 'D', text: '颅脑MR平扫' }
      ],
      answer: 'A',
      analysis: '胸部CT平扫可显示病变部位、形态及密度；增强扫描有助于显示病灶强化特征及有无异常体循环供血动脉，故为首选。'
    },
    {
      id: p(2), type: 'multiple', score: 10, knowledgePoint: '影像征象识别',
      stem: '阅读本例胸部CT时，应重点观察和描述的内容包括哪些？',
      options: [
        { key: 'A', text: '病灶所在肺叶、肺段及与膈面的关系' },
        { key: 'B', text: '病灶大小、形态、边界及长轴方向' },
        { key: 'C', text: '病灶密度、有无坏死/空洞/钙化及强化情况' },
        { key: 'D', text: '病灶与周围血管、支气管的关系' },
        { key: 'E', text: '患者职业暴露史' }
      ],
      answer: ['A', 'B', 'C', 'D'],
      analysis: '影像报告应围绕定位、形态、密度、强化及毗邻关系进行描述；职业暴露史属于病史采集内容，不是影像观察重点。'
    },
    {
      id: p(3), type: 'single', score: 15, knowledgePoint: '诊断与鉴别诊断',
      stem: '本例增强CT见右肺下叶后底段紧贴膈面的团块，边界较清，长轴指向内后方，并可见体循环供血动脉。最支持的诊断是？',
      options: [
        { key: 'A', text: '肺隔离症' }, { key: 'B', text: '大叶性肺炎' },
        { key: 'C', text: '肺结核球' }, { key: 'D', text: '周围型肺癌' }
      ],
      answer: 'A',
      analysis: '典型部位（下叶后底段、紧贴膈面）、形态特征及增强后见体循环供血动脉是肺隔离症的重要提示。'
    },
    {
      id: p(4), type: 'multiple', score: 10, knowledgePoint: '影像征象识别',
      stem: '下列哪些征象支持本例诊断为肺隔离症？',
      options: [
        { key: 'A', text: '右肺下叶后底段、紧贴膈面的团块' },
        { key: 'B', text: '病灶边界较清晰' },
        { key: 'C', text: '病灶长轴指向内后方' },
        { key: 'D', text: '增强扫描可见源自胸主动脉的体循环供血动脉' },
        { key: 'E', text: '肺门及纵隔淋巴结明显肿大' }
      ],
      answer: ['A', 'B', 'C', 'D'],
      analysis: '本例未见纵隔及肺门淋巴结明显增大，E 项不符合本例表现。'
    },
    {
      id: p(5), type: 'fill', score: 10, knowledgePoint: '影像征象识别',
      stem: '本例增强CT可见体循环供血动脉，其起源为____。',
      answer: '胸主动脉', acceptAnswers: ['胸主动脉', '主动脉'],
      analysis: '本例增强CT可见体循环供血动脉，源自胸主动脉，是肺隔离症的重要征象。'
    },
    {
      id: p(6), type: 'judge', score: 5, knowledgePoint: '影像征象识别',
      stem: '判断题：本例胸部CT显示病灶位于右肺下叶后底段，紧贴膈面。',
      answer: true,
      analysis: '符合本例影像所见定位。'
    },
    {
      id: p(7), type: 'short', score: 15, knowledgePoint: '诊断与鉴别诊断',
      stem: '请简述本例诊断为肺隔离症的主要影像学依据（至少列出两点）。',
      answer: '右肺下叶后底段紧贴膈面的团块，边界较清，长轴指向内后方；增强扫描见源自胸主动脉的体循环供血动脉。',
      keywords: ['右肺下叶', '后底段', '紧贴膈面', '边界较清', '长轴', '体循环供血动脉', '胸主动脉'],
      minKeywords: 3,
      analysis: '可从部位（右肺下叶后底段、紧贴膈面）、形态（边界较清、长轴指向内后方）及增强后异常体循环供血动脉三方面回答。'
    },
    {
      id: p(8), type: 'report', score: 25, knowledgePoint: '报告书写规范',
      stem: '请书写本例的诊断意见（包括诊断倾向、主要影像学依据及进一步检查建议）。',
      answer: '右肺下叶后底段团块，符合肺隔离症表现：定位为右肺下叶后底段，定性倾向为先天性肺发育异常（肺隔离症），依据包括典型部位（紧贴膈面）、形态特征（边界清、长轴内后向提示与胸主动脉关联）、增强可见体循环供血动脉；建议行主动脉造影以明确供血动脉起源与走行。',
      keywords: ['右肺下叶', '后底段', '肺隔离症', '先天性肺发育异常', '体循环供血动脉', '胸主动脉', '主动脉造影'],
      minKeywords: 4,
      analysis: '诊断意见应包括定位、定性倾向、主要依据及进一步检查建议：右肺下叶后底段团块，符合肺隔离症；依据包括紧贴膈面、边界较清、长轴指向内后方及增强见体循环供血动脉；建议行主动脉造影明确供血动脉起源与走行。'
    }
  ]
}

// 冠脉CTA课堂初版题集：围绕钙化积分结果设计（已被下方教创新赛题集替换，保留备查）
function buildCctaQuestionSet(prefix) {
  const p = (n) => `${prefix}-q${n}`
  return [
    {
      id: p(1), type: 'single', score: 10, knowledgePoint: '冠脉CTA检查技术',
      stem: '冠状动脉CTA检查中，为减少心脏搏动造成的运动伪影，常采用的关键技术是？',
      options: [
        { key: 'A', text: '心电门控技术' }, { key: 'B', text: '经颅多普勒超声' },
        { key: 'C', text: '腹部超声造影' }, { key: 'D', text: '肺功能检查' }
      ],
      answer: 'A',
      analysis: '心电门控可使图像采集与心动周期同步，从而减少冠状动脉运动伪影；检查时通常还会配合屏气、对比剂注射和多期相重建。'
    },
    {
      id: p(2), type: 'multiple', score: 10, knowledgePoint: '冠脉CTA图像评估',
      stem: '在冠脉CTA影像评估和报告书写中，通常应重点关注哪些内容？',
      options: [
        { key: 'A', text: '冠状动脉起源、走行及优势型' },
        { key: 'B', text: '管壁有无钙化斑块及非钙化斑块' },
        { key: 'C', text: '管腔有无狭窄及其程度' },
        { key: 'D', text: '心肌、心脏及邻近大血管情况' },
        { key: 'E', text: '患者职业暴露史' }
      ],
      answer: ['A', 'B', 'C', 'D'],
      analysis: '冠脉CTA评估包括冠状动脉起源与走行、斑块性质与负荷、管腔狭窄程度，以及心腔、心肌和邻近大血管情况；职业暴露史属于病史采集内容。'
    },
    {
      id: p(3), type: 'single', score: 15, knowledgePoint: '钙化积分与风险分层',
      stem: '病例一（CCTA-001，85岁男性）的冠状动脉钙化积分结果，下列哪项正确？',
      options: [
        { key: 'A', text: 'LAD 51.27分、RCA 85.61分，总积分136.88分，属中度钙化' },
        { key: 'B', text: '仅RCA钙化，总积分85.61分，属轻度钙化' },
        { key: 'C', text: 'LAD 159.51分、LCX 4.53分，总积分204.40分，属中度钙化' },
        { key: 'D', text: 'LAD、LCX、RCA均无钙化' }
      ],
      answer: 'A',
      analysis: '病例一LAD钙化积分51.27分（轻度）、RCA钙化积分85.61分（轻度），总积分136.88分，属中度钙化；LM及LCX为0分。C项为病例二的结果。'
    },
    {
      id: p(4), type: 'multiple', score: 10, knowledgePoint: '钙化积分与风险分层',
      stem: '关于病例二（CCTA-002，51岁男性）的钙化积分结果，下列哪些正确？',
      options: [
        { key: 'A', text: 'LAD 159.51分，中度钙化' },
        { key: 'B', text: 'LCX 4.53分，极少钙化' },
        { key: 'C', text: 'RCA 40.36分，轻度钙化' },
        { key: 'D', text: 'LM 0分，无钙化' },
        { key: 'E', text: '总积分204.40分，属重度钙化' }
      ],
      answer: ['A', 'B', 'C', 'D'],
      analysis: '病例二LAD、LCX、RCA分别呈中度、极少、轻度钙化，LM无钙化；总积分204.40分，属中度钙化，E项错误。'
    },
    {
      id: p(5), type: 'fill', score: 10, knowledgePoint: '钙化积分与血管定位',
      stem: '病例二（CCTA-002）钙化积分最高、达中度钙化的冠状动脉是____。',
      answer: '左前降支（LAD）',
      acceptAnswers: ['左前降支（LAD）', '左前降支(LAD)', '左前降支', '前降支', 'LAD'],
      analysis: '病例二LAD钙化积分159.51分，为中度钙化，是积分最高、钙化最明显的冠状动脉。'
    },
    {
      id: p(6), type: 'judge', score: 5, knowledgePoint: '钙化程度判断',
      stem: '判断题：病例一与病例二的冠状动脉总钙化积分均属中度钙化，且两例的左主干（LM）钙化积分均为0分。',
      answer: true,
      analysis: '病例一总积分136.88分、病例二总积分204.40分，均属中度钙化；两例LM均为0分。'
    },
    {
      id: p(7), type: 'short', score: 15, knowledgePoint: '冠脉钙化的临床意义',
      stem: '请简述冠状动脉钙化积分对冠脉CTA判读的临床意义（至少两点）。',
      answer: '钙化积分可反映冠状动脉粥样硬化的钙化负荷，辅助风险分层；提示钙化累及的部位和程度；但钙化积分不能直接等同于管腔狭窄程度，仍需结合冠脉CTA增强图像、薄层及多平面重组等综合评估。',
      keywords: ['钙化负荷', '粥样硬化', '风险分层', '危险分层', '管腔狭窄', '多平面重组', '不能直接'],
      minKeywords: 2,
      analysis: '可从钙化负荷/风险分层、受累血管提示、以及不能替代管腔狭窄评估等方面回答。'
    },
    {
      id: p(8), type: 'report', score: 25, knowledgePoint: '诊断意见与报告书写',
      stem: '请根据两例冠脉CTA钙化积分结果，分别写出病例一、病例二的诊断意见要点（包括主要受累血管、钙化程度及进一步建议）。',
      answer: '病例一（CCTA-001）：左前降支及右冠状动脉钙化，总钙化积分136.88分，属中度钙化，符合冠状动脉粥样硬化；建议结合冠脉CTA薄层及多平面重组图像进一步评估管腔。病例二（CCTA-002）：左前降支、左回旋支及右冠状动脉多发钙化，以左前降支为著，总钙化积分204.40分，属中度钙化，符合冠状动脉粥样硬化；建议结合临床及冠脉CTA管腔影像进一步评估。',
      keywords: ['左前降支', 'LAD', '右冠状动脉', 'RCA', '136.88', '204.40', '中度钙化', '冠状动脉粥样硬化'],
      minKeywords: 4,
      analysis: '两例均应写明受累血管、总钙化积分及钙化程度，并建议结合薄层/多平面重组或临床进一步评估管腔狭窄；病例一主要累及LAD、RCA，病例二累及LAD、LCX、RCA且以LAD为著。'
    }
  ]
}

// 2026-12-20 更新《题目设置-教创新赛》：3个小节、7题
function buildCctaCompetitionQuestionSet(prefix) {
  const p = (n) => `${prefix}-q${n}`
  return [
    {
      id: p(1), type: 'single', score: 10, knowledgePoint: '冠状动脉解剖定位',
      stem: '图中①所示血管是？',
      options: [
        { key: 'A', text: '左主干（LM）' }, { key: 'B', text: '左前降支（LAD）' },
        { key: 'C', text: '左回旋支（LCX）' }, { key: 'D', text: '右冠状动脉（RCA）' }
      ],
      answer: 'B',
      analysis: '题图标注①所示为左前降支（LAD）。左主干发出左前降支与左回旋支；右冠状动脉发自右冠窦。'
    },
    {
      id: p(2), type: 'single', score: 10, knowledgePoint: '冠状动脉解剖定位',
      stem: '观察该患者冠状动脉CTA图像，判断其冠状动脉优势型。',
      options: [
        { key: 'A', text: '右优势型' }, { key: 'B', text: '左优势型' },
        { key: 'C', text: '均衡型' }, { key: 'D', text: '无法判断' }
      ],
      answer: 'A',
      analysis: '该患者后降支及左室后支由右冠状动脉发出，呈右优势型。'
    },
    {
      id: p(3), type: 'single', score: 10, knowledgePoint: '冠状动脉解剖定位',
      stem: '如果病变位于第一对角支开口近侧的LAD，该病变属于哪一段？',
      options: [
        { key: 'A', text: '近段LAD' }, { key: 'B', text: '中段LAD' },
        { key: 'C', text: '远段LAD' }, { key: 'D', text: '左主干' }
      ],
      answer: 'A',
      analysis: '按本课程分段口径，位于第一对角支开口近侧的LAD病变属于近段LAD。'
    },
    {
      id: p(4), type: 'single', score: 15, knowledgePoint: '斑块性质判断',
      stem: '观察给出的冠状动脉CTA图像，判断箭头所示病变属于哪种斑块？',
      options: [
        { key: 'A', text: '钙化斑块（Calcified plaque）' },
        { key: 'B', text: '非钙化斑块（Non-calcified plaque）' },
        { key: 'C', text: '混合斑块（Mixed plaque）' },
        { key: 'D', text: '冠状动脉支架内再狭窄' }
      ],
      answer: 'C',
      analysis: '箭头所示病变同时含有钙化成分与非钙化成分，属于混合斑块。'
    },
    {
      id: p(5), type: 'multiple', score: 15, knowledgePoint: '斑块性质判断', optionStatGroup: '高危斑块征象',
      stem: '观察给出的冠状动脉CTA图像，你发现了哪些高危斑块的影像学特征？',
      options: [
        { key: 'A', text: '低衰减斑块（Low-attenuation plaque）' },
        { key: 'B', text: '正性重构（Positive remodeling）' },
        { key: 'C', text: '点状钙化（Spotty calcification）' },
        { key: 'D', text: '餐巾环征（Napkin-ring sign）' }
      ],
      answer: ['A', 'B', 'C', 'D'],
      analysis: '低衰减斑块、正性重构、点状钙化及餐巾环征均为冠状动脉CTA高危斑块征象，本题均为阳性。'
    },
    {
      id: p(6), type: 'single', score: 15, knowledgePoint: '狭窄程度分级',
      stem: '冠状动脉某处直径狭窄率为65%，按照本课程采用的分级标准，应归入哪一级？',
      options: [
        { key: 'A', text: '轻度狭窄' }, { key: 'B', text: '中度狭窄' },
        { key: 'C', text: '重度狭窄' }, { key: 'D', text: '闭塞' }
      ],
      answer: 'B',
      analysis: '按本课程分级标准，直径狭窄率50%–69%为中度狭窄，故65%归入中度狭窄。'
    },
    {
      id: p(7), type: 'single', score: 25, knowledgePoint: '狭窄程度分级',
      stem: '患者冠状动脉CTA经人工测量：参考管腔直径3.0 mm，最小管腔直径0.9 mm。AI辅助诊断系统报告：该处为轻度狭窄。请问AI的诊断结果是否正确？',
      options: [
        { key: 'A', text: '正确，属于轻度狭窄' }, { key: 'B', text: '不正确，属于中度狭窄' },
        { key: 'C', text: '不正确，属于重度狭窄' }, { key: 'D', text: '无法判断，需要重新测量' }
      ],
      answer: 'C',
      analysis: '直径狭窄率=（参考管腔直径−最小管腔直径）÷参考管腔直径×100%=（3.0−0.9）÷3.0×100%=70%，属于重度狭窄；AI报告“轻度”不正确，应选C。'
    }
  ]
}

// 学员目录：供「添加参课学员」弹窗检索、筛选使用；前 20 人与演示课堂的默认学员一致。
const SEED_STUDENT_NAMES = ['徐晨慧', '张梓墨', '李思远', '王可欣', '陈一鸣', '刘雨桐', '赵子涵', '周星辰', '吴佳宁', '郑晨曦', '孙嘉怡', '林浩然', '郭雨晨', '何欣怡', '高子轩', '马思雨', '罗文博', '梁语桐', '宋知远', '唐心怡']
const EXTRA_STUDENT_NAMES = ['赵文博', '钱雨欣', '孙铭泽', '李佳琪', '周雅静', '吴俊杰', '徐欣怡', '胡志远', '沈思琪', '陆子涵']
export const STUDENT_DIRECTORY = [
  ...SEED_STUDENT_NAMES.map((name, i) => {
    const no = String(i + 1).padStart(3, '0')
    return { id: `stu-${no}`, name, studentNo: no, grade: '2024级', major: '医学影像学', phone: '1380000' + String(1000 + i) }
  }),
  ...EXTRA_STUDENT_NAMES.map((name, i) => {
    const no = String(i + 21).padStart(3, '0')
    const meta = i < 4 ? ['2023级', '医学影像学'] : i < 7 ? ['2023级', '医学影像技术'] : ['2022级', '临床医学']
    return { id: `stu-${no}`, name, studentNo: no, grade: meta[0], major: meta[1], phone: '1380000' + String(1020 + i) }
  })
]

/**
 * CCTA 演示课堂的阶段性作答样例：20 名学员都有第一小节提交，
 * 其中 7 人已提交两节、9 人三节全交，4 人只完成第一节；
 * 默认学员徐晨慧只提交第一节，当前第二小节开放，托管静态站可继续提交第二、第三小节。
 * 各知识点正确率、个人得分/薄弱点和逐题统计都来自真实判分函数。
 */
function applyCctaDemoSubmissions(activity, members) {
  const q = activity.questions
  const secs = activity.sections
  const progressBy = [1, 2, 3, 1, 2, 3, 3, 2, 1, 3, 2, 3, 3, 1, 2, 3, 2, 3, 2, 3]
  const wrong1 = { 7: 'A', 16: 'D' }
  const wrong2 = { 4: 'B', 18: 'D' }
  const wrong3 = { 3: 'B', 8: 'C', 14: 'B' }
  const wrong4 = { 5: 'A', 19: 'B' }
  const wrong6 = { 12: 'C' }
  const wrong7 = { 9: 'B', 17: 'A' }
  const q5Picks = ['ABCD', 'ABC', 'ABD', 'AC', 'BCD', 'ABCD', 'AB', 'ABC', 'ABD', 'BCD', 'ABCD', 'ABC', 'A', 'ABCD', 'AC', 'BCD', 'ABCD', 'ABC', 'ABD', 'ABCD']
  const pad = n => String(n).padStart(2, '0')
  const stamp = (h, m) => `2026-12-20 ${h}:${pad(m)}`
  for (let i = 0; i < members.length; i++) {
    const progress = progressBy[i] || 1
    const answers = {}
    answers[q[0].id] = wrong1[i] || 'B'
    answers[q[1].id] = wrong2[i] || 'A'
    answers[q[2].id] = wrong3[i] || 'A'
    if (progress >= 2) {
      answers[q[3].id] = wrong4[i] || 'C'
      answers[q[4].id] = q5Picks[i].split('')
    }
    if (progress >= 3) {
      answers[q[5].id] = wrong6[i] || 'B'
      answers[q[6].id] = wrong7[i] || 'C'
    }
    const times = {}
    if (progress >= 1) times[secs[0].id] = stamp('16', 10 + i)
    if (progress >= 2) times[secs[1].id] = stamp('17', 5 + i)
    if (progress >= 3) times[secs[2].id] = stamp('18', 2 + i)
    const sid = members[i].id
    activity.submissions[sid] = {
      studentId: sid,
      answers,
      sectionSubmittedAt: times,
      startedAt: '2026-12-20 16:04',
      submittedAt: Object.values(times).pop() || '2026-12-20 16:04'
    }
  }
}

function buildSeed() {
  const members = STUDENT_DIRECTORY.slice(0, 20).map(m => ({ ...m }))

  const makeActivity = (id, title, sampleId, sampleTitle, status, sectionsStatus, currentSectionId, startedAt, endedAt, created, updated) => ({
    id, title, students: members.map(m => ({ ...m })), reportSampleIds: [sampleId], reportSampleId: sampleId, reportTitle: sampleTitle,
    status, submitMode: 'section', allowEditSubmitted: false,
    sections: [
      { id: `${id}-sec1`, title: '第一小节 · 检查方法与阅片要点', order: 1, status: sectionsStatus[0], questionIds: [`${id}-q1`, `${id}-q2`], reportSampleId: sampleId },
      { id: `${id}-sec2`, title: '第二小节 · 征象识别与定位定性', order: 2, status: sectionsStatus[1], questionIds: [`${id}-q3`, `${id}-q4`, `${id}-q5`], reportSampleId: sampleId },
      { id: `${id}-sec3`, title: '第三小节 · 诊断意见与报告表达', order: 3, status: sectionsStatus[2], questionIds: [`${id}-q6`, `${id}-q7`, `${id}-q8`], reportSampleId: sampleId }
    ],
    questions: buildQuestionSet(id).map(q => ({ ...q, reportSampleId: sampleId })), submissions: {},
    createdAt: created, updatedAt: updated, startedAt, endedAt, currentSectionId
  })

  const liveId = 'act-20261218-live'
  const endedId = 'act-20261218-ended'
  const live = makeActivity(liveId, '胸部CT读片 · 课堂教学', 'SEU-001', '胸部CT · 右下肺囊性病变待查', 'ready', ['pending', 'pending', 'pending'], null, null, null, '2026-12-18 09:30', '2026-12-18 09:30')
  const ended = makeActivity(endedId, '胸部CT读片 · 随堂测验（演示数据）', 'SEU-001', '胸部CT · 右下肺囊性病变待查', 'ended', ['closed', 'closed', 'closed'], null, '2026-12-18 08:30', '2026-12-18 09:20', '2026-12-18 08:00', '2026-12-18 09:20')

  // 蔡老师补充的三例冠脉CTA：教创新赛7题对应 CCTA-002；CCTA-001 / CCTA-003 目前只上传影像
  const cctaId = 'act-20261220-ccta'
  const ccta = makeActivity(cctaId, '冠状动脉CTA读片 · 课堂教学', 'CCTA-002', '冠状动脉CTA · LAD为主多发钙化', 'ongoing', ['closed', 'open', 'open'], `${cctaId}-sec2`, '2026-12-20 16:00', null, '2026-12-20 16:00', '2026-12-20 18:40')
  ccta.reportSampleIds = ['CCTA-001', 'CCTA-002', 'CCTA-003']
  ccta.questions = buildCctaCompetitionQuestionSet(cctaId).map(q => ({ ...q, reportSampleId: 'CCTA-002' }))
  ccta.sections[0].title = '第一小节 · 基础识别'
  ccta.sections[1].title = '第二小节 · 斑块定性'
  ccta.sections[2].title = '第三小节 · 狭窄定量'
  ccta.sections[0].questionIds = [`${cctaId}-q1`, `${cctaId}-q2`, `${cctaId}-q3`]
  ccta.sections[1].questionIds = [`${cctaId}-q4`, `${cctaId}-q5`]
  ccta.sections[2].questionIds = [`${cctaId}-q6`, `${cctaId}-q7`]
  applyCctaDemoSubmissions(ccta, members)

  const qs = ended.questions
  const shortGood = '右肺下叶后底段紧贴膈面团块，边界较清，增强可见源自胸主动脉的体循环供血动脉，符合肺隔离症。'
  const shortMid = '右肺下叶后底段团块，边界较清，增强见体循环供血动脉，考虑肺隔离症。'
  const shortPoor = '右肺下叶后底段见团块，建议进一步检查。'
  const reportGood = '诊断意见：右肺下叶后底段团块，符合肺隔离症表现，属先天性肺发育异常。依据：病灶紧贴膈面、边界较清、长轴指向内后方，增强可见源自胸主动脉的体循环供血动脉。建议行主动脉造影明确供血动脉起源与走行。'
  const reportMid = '右肺下叶后底段团块，符合肺隔离症表现。增强可见体循环供血动脉，建议行主动脉造影。'
  const reportPoor = '右肺下叶后底段占位，考虑肺隔离症可能，建议进一步检查。'
  const answersFor = (si) => {
    const n = si + 1
    const a = {}
    a[qs[0].id] = n % 8 === 7 ? 'B' : 'A'
    a[qs[1].id] = n % 3 === 0 ? ['A', 'B', 'C'] : ['A', 'B', 'C', 'D']
    a[qs[2].id] = n % 2 === 0 ? 'A' : 'B'
    a[qs[3].id] = n % 4 === 0 ? ['A', 'B', 'C'] : ['A', 'B', 'C', 'D']
    a[qs[4].id] = n % 5 === 0 ? '肺动脉' : '胸主动脉'
    a[qs[5].id] = n % 9 === 0 ? false : true
    if (n % 5 === 0) a[qs[6].id] = shortPoor
    else if (n % 3 === 0) a[qs[6].id] = shortMid
    else a[qs[6].id] = shortGood
    if (n % 4 === 0) a[qs[7].id] = reportPoor
    else if (n % 3 === 0) a[qs[7].id] = reportMid
    else a[qs[7].id] = reportGood
    return a
  }
  // 给当前演示账号留出可展示的薄弱点
  const cur = answersFor(0)
  cur[qs[2].id] = 'B'
  cur[qs[6].id] = shortMid
  cur[qs[7].id] = reportMid

  for (let si = 0; si < members.length; si++) {
    const answers = si === 0 ? cur : answersFor(si)
    const sid = members[si].id
    ended.submissions[sid] = {
      studentId: sid,
      answers,
      sectionSubmittedAt: {
        [ended.sections[0].id]: '2026-12-18 08:42',
        [ended.sections[1].id]: '2026-12-18 08:56',
        [ended.sections[2].id]: '2026-12-18 09:08'
      },
      startedAt: '2026-12-18 08:32', submittedAt: '2026-12-18 09:08'
    }
  }
  return { version: 2, activities: [ccta, live, ended] }
}

export function createClassroomSeed() {
  return JSON.parse(JSON.stringify(buildSeed()))
}

/**
 * 演示重来：清空本次课堂提交、权限与进度，并重新开放第一小节。
 * 保留活动内容、学员、题目、绑定影像和当前影像；供课后再次演示使用。
 */
export function restartClassroomForDemo(activity, now = formatDateTime()) {
  if (!activity) return null
  const ordered = sortedSections(activity)
  const first = ordered[0] || null
  activity.status = first ? 'ongoing' : 'ready'
  activity.startedAt = first ? now : null
  activity.endedAt = null
  activity.currentSectionId = first ? first.id : null
  activity.updatedAt = now
  activity.submitMode = 'section'
  activity.allowEditSubmitted = false
  activity.submissions = {}
  ;(activity.sections || []).forEach(sec => {
    sec.status = first && sec.id === first.id ? 'open' : 'pending'
    sec.allowEditSubmitted = false
  })
  ;(activity.questions || []).forEach(q => { q.allowEditSubmitted = false })
  return activity
}

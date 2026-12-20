<template>
  <div class="csa-overlay" @click.self="$emit('close')">
    <div class="csa-modal">
      <div class="csa-head">
        <div class="csa-head-left">
          <div class="csa-avatar">{{ member.name?.slice(0, 1) }}</div>
          <div>
            <div class="csa-title">{{ member.name }} · 学员答题详情</div>
            <div class="csa-sub">学号 {{ member.studentNo }} · 已提交 {{ submittedSections.length }} / {{ orderedSections.length }} 个小节</div>
          </div>
        </div>
        <button class="csa-close" title="关闭" @click="$emit('close')"><i class="fa-solid fa-xmark"></i></button>
      </div>

      <div class="csa-summary">
        <div class="csa-stat"><span>当前得分</span><b>{{ evaluation.totalScore }}<small> / {{ evaluation.maxScore }}</small></b></div>
        <div class="csa-stat"><span>作答正确率</span><b>{{ pct(evaluation.accuracy) }}</b></div>
        <div class="csa-stat csa-stat-wide">
          <span>薄弱知识点</span>
          <div v-if="evaluation.weakKps.length" class="csa-weak-list">
            <span v-for="kp in evaluation.weakKps" :key="kp" class="csa-weak-tag">{{ kp }}</span>
          </div>
          <b v-else class="csa-good">暂无</b>
        </div>
      </div>

      <div class="csa-body">
        <div v-for="(sec, si) in orderedSections" :key="sec.id" class="csa-section">
          <div class="csa-section-head">
            <div class="csa-section-title"><span class="csa-section-no">{{ si + 1 }}</span>{{ sec.title }}</div>
            <span v-if="submittedSections.includes(sec.id)" class="badge badge-success">已提交</span>
            <span v-else class="badge badge-info">未提交</span>
          </div>

          <template v-if="submittedSections.includes(sec.id)">
            <div v-for="(q, qi) in sectionQuestions(activity, sec)" :key="q.id" class="csa-question">
              <div class="csa-q-head">
                <span class="csa-q-no">{{ qi + 1 }}</span>
                <span class="csa-q-type">{{ QUESTION_TYPE_MAP[q.type]?.label }}</span>
                <span class="csa-q-kp"><i class="fa-solid fa-tag"></i> {{ q.knowledgePoint }}</span>
                <span class="csa-q-score">{{ itemOf(q.id)?.score ?? 0 }} / {{ q.score }} 分</span>
              </div>
              <div class="csa-q-stem">{{ q.stem }}</div>
              <div v-if="q.options?.length" class="csa-q-options">
                <div v-for="opt in q.options" :key="opt.key" class="csa-q-option" :class="{ picked: isPicked(q, opt.key), correct: isCorrectOption(q, opt.key) }">
                  <span class="csa-opt-key">{{ opt.key }}</span><span>{{ opt.text }}</span>
                  <span v-if="isPicked(q, opt.key)" class="csa-opt-mark pick">学员所选</span>
                  <span v-if="isCorrectOption(q, opt.key)" class="csa-opt-mark correct">正确答案</span>
                </div>
              </div>
              <div class="csa-answer-grid">
                <div class="csa-answer-box">
                  <div class="csa-answer-label">学员作答</div>
                  <div class="csa-answer-text">{{ formatAnswer(q, submission.answers?.[q.id]) }}</div>
                </div>
                <div class="csa-answer-box reference">
                  <div class="csa-answer-label">参考答案</div>
                  <div class="csa-answer-text">{{ correctAnswerText(q) }}</div>
                </div>
              </div>
              <div v-if="q.analysis" class="csa-analysis"><b>答案解析</b><span>{{ q.analysis }}</span></div>
            </div>
          </template>
          <div v-else class="csa-unsubmitted"><i class="fa-regular fa-clock"></i> 学员尚未提交本小节</div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import {
  QUESTION_TYPE_MAP, sortedSections, sectionQuestions, submittedSectionIds,
  evaluateSubmission, formatAnswer, correctAnswerText
} from '@ai-sp/shared/classroom'

const props = defineProps({
  activity: { type: Object, required: true },
  member: { type: Object, required: true },
  submission: { type: Object, required: true }
})
defineEmits(['close'])

const orderedSections = computed(() => sortedSections(props.activity))
const evaluation = computed(() => evaluateSubmission(props.activity, props.submission))
const submittedSections = computed(() => submittedSectionIds(props.activity, props.member.id))

function pct(n) { return `${Math.round((n || 0) * 100)}%` }
function itemOf(qid) { return evaluation.value.items.find(i => i.questionId === qid) || null }
function isPicked(q, key) {
  const v = props.submission.answers?.[q.id]
  return Array.isArray(v) ? v.map(String).includes(String(key)) : String(v) === String(key)
}
function isCorrectOption(q, key) {
  return Array.isArray(q.answer) ? q.answer.map(String).includes(String(key)) : String(q.answer) === String(key)
}
</script>

<style scoped>
.csa-overlay { position: fixed; inset: 0; z-index: 3000; background: rgba(15, 23, 42, .48); display: flex; align-items: center; justify-content: center; padding: 24px; }
.csa-modal { width: min(940px, 96vw); max-height: 92vh; background: #fff; border-radius: 14px; box-shadow: 0 20px 70px rgba(15, 23, 42, .25); display: flex; flex-direction: column; overflow: hidden; }
.csa-head { display: flex; justify-content: space-between; align-items: center; gap: 14px; padding: 18px 22px; border-bottom: 1px solid #edf1f6; background: #fafcff; }
.csa-head-left { display: flex; align-items: center; gap: 12px; min-width: 0; }
.csa-avatar { width: 40px; height: 40px; border-radius: 50%; background: #e6f0ff; color: #2563eb; display: flex; align-items: center; justify-content: center; font-size: 16px; font-weight: 650; flex-shrink: 0; }
.csa-title { font-size: 18px; font-weight: 650; color: #1f2937; }
.csa-sub { margin-top: 3px; font-size: 12px; color: #94a3b8; }
.csa-close { width: 32px; height: 32px; border: none; border-radius: 50%; background: #eef2f7; color: #64748b; cursor: pointer; font-size: 15px; }
.csa-close:hover { background: #e2e8f0; color: #1f2937; }
.csa-summary { display: flex; gap: 12px; padding: 14px 22px; border-bottom: 1px solid #edf1f6; background: #fff; }
.csa-stat { flex: 1; padding: 10px 14px; border-radius: 8px; background: #f8fafc; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.csa-stat span { font-size: 11px; color: #94a3b8; }
.csa-stat b { font-size: 20px; color: #1f2937; line-height: 1.2; }
.csa-stat b small { font-size: 12px; color: #94a3b8; font-weight: 400; }
.csa-stat-wide { flex: 2; }
.csa-weak-list { display: flex; gap: 5px; flex-wrap: wrap; }
.csa-weak-tag { display: inline-block; font-size: 11px; color: #b45309; background: #fff7e6; border: 1px solid #ffe7ba; padding: 2px 7px; border-radius: 10px; }
.csa-good { font-size: 13px !important; color: #16a34a !important; font-weight: 500 !important; }
.csa-body { flex: 1; overflow-y: auto; padding: 4px 22px 22px; }
.csa-section { margin-top: 16px; }
.csa-section-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding-bottom: 9px; border-bottom: 1px solid #eef2f7; }
.csa-section-title { font-size: 14px; font-weight: 650; color: #1f2937; display: flex; align-items: center; gap: 8px; }
.csa-section-no { width: 23px; height: 23px; border-radius: 50%; background: #eaf2ff; color: #2563eb; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; }
.csa-question { border: 1px solid #e9eef5; border-radius: 9px; padding: 12px 14px; margin-top: 11px; }
.csa-q-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.csa-q-no { width: 21px; height: 21px; border-radius: 5px; background: #eef6ff; color: #2563eb; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 650; }
.csa-q-type { font-size: 11px; color: #64748b; background: #f1f5f9; border-radius: 10px; padding: 2px 8px; }
.csa-q-kp { font-size: 11px; color: #94a3b8; }
.csa-q-kp i { margin-right: 3px; }
.csa-q-score { margin-left: auto; font-size: 12px; font-weight: 600; color: #303133; }
.csa-q-stem { margin-top: 8px; font-size: 13px; line-height: 1.8; color: #303133; white-space: pre-wrap; }
.csa-q-options { display: flex; flex-direction: column; gap: 4px; margin-top: 8px; }
.csa-q-option { display: flex; align-items: flex-start; gap: 6px; flex-wrap: wrap; padding: 3px 5px; border-radius: 5px; font-size: 12px; line-height: 1.7; color: #475569; }
.csa-q-option.picked { background: #eff8ff; color: #1d4ed8; }
.csa-q-option.correct { border-left: 2px solid #22c55e; }
.csa-opt-key { font-weight: 650; flex-shrink: 0; }
.csa-opt-mark { font-size: 10px; border-radius: 8px; padding: 1px 5px; white-space: nowrap; }
.csa-opt-mark.pick { background: #dbeafe; color: #1d4ed8; }
.csa-opt-mark.correct { background: #dcfce7; color: #15803d; }
.csa-answer-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 10px; }
.csa-answer-box { border-radius: 7px; padding: 8px 10px; background: #f8fafc; min-width: 0; }
.csa-answer-box.reference { background: #f0fdf4; }
.csa-answer-label { font-size: 11px; color: #94a3b8; margin-bottom: 3px; }
.csa-answer-box.reference .csa-answer-label { color: #6b9a7c; }
.csa-answer-text { font-size: 12.5px; line-height: 1.8; color: #334155; white-space: pre-wrap; word-break: break-word; }
.csa-answer-box.reference .csa-answer-text { color: #166534; }
.csa-analysis { margin-top: 8px; padding: 8px 10px; border-radius: 7px; background: #fafbfc; font-size: 12px; line-height: 1.8; color: #64748b; }
.csa-analysis b { display: inline-block; min-width: 62px; color: #94a3b8; font-weight: 500; }
.csa-unsubmitted { padding: 12px 14px; border-radius: 7px; background: #f8fafc; color: #94a3b8; font-size: 12px; margin-top: 11px; }
.csa-unsubmitted i { margin-right: 5px; }
@media (max-width: 700px) { .csa-summary { flex-wrap: wrap; } .csa-stat { flex: 1 1 45%; } .csa-answer-grid { grid-template-columns: 1fr; } }
</style>

import { createRouter, createWebHashHistory } from 'vue-router'
import TrainingLayout from '@/layouts/TrainingLayout.vue'
import { getLabCase } from '@ai-sp/shared/lab'

/** 旧链接兼容：只带病例号的检验工作台，默认进该病例的第一个报告 */
function firstLabPanel(caseId) {
  const c = getLabCase(caseId)
  return c && c.panels && c.panels[0] ? c.panels[0].id : 'cbc'
}

const routes = [
  {
    path: '/',
    component: TrainingLayout,
    children: [
      { path: '', name: 'home', component: () => import('@/views/HomeView.vue') },
      // 医工慧检首页：与「home」同一套训练功能，去掉影像报告入口、按人体系统推荐病例。
      // 两套首页靠页头 logo 切换（见 TrainingLayout），这里只是两个路由。
      { path: 'home-yigong', name: 'homeYigong', component: () => import('@/views/HomeViewYigong.vue') },
      { path: 'case-list/:specialty?', name: 'caseList', component: () => import('@/views/CaseList.vue') },
      { path: 'case-detail/:caseId', name: 'caseDetail', component: () => import('@/views/CaseDetail.vue') },
      { path: 'station-loading', name: 'stationLoading', component: () => import('@/views/StationLoading.vue') },
      { path: 'station-select', name: 'stationSelect', component: () => import('@/views/StationSelect.vue') },
      { path: 'history-taking', name: 'historyTaking', component: () => import('@/views/history-taking/HistoryTaking.vue') },
      { path: 'physical-exam', name: 'physicalExam', component: () => import('@/views/physical-exam/PhysicalExam.vue') },
      { path: 'treatment-plan', name: 'treatmentPlan', component: () => import('@/views/treatment-plan/TreatmentPlan.vue') },
      { path: 'medical-record', name: 'medicalRecord', component: () => import('@/views/medical-record/MedicalRecord.vue') },
      { path: 'case-analysis', name: 'caseAnalysis', component: () => import('@/views/case-analysis/CaseAnalysis.vue') },
      { path: 'humanistic-comm', name: 'humanisticComm', component: () => import('@/views/humanistic-comm/HumanisticComm.vue') },
      { path: 'ancillary-tests', name: 'ancillaryTests', component: () => import('@/views/ancillary-tests/AncillaryTests.vue') },
      { path: 'diagnosis', name: 'diagnosis', component: () => import('@/views/diagnosis/Diagnosis.vue') },
      { path: 'mental-exam', name: 'mentalExam', component: () => import('@/views/mental-exam/MentalExam.vue') },
      { path: 'preliminary-diag', redirect: { name: 'diagnosis' } },
      { path: 'score-report', name: 'scoreReport', component: () => import('@/views/ScoreReport.vue') },
      // 新功能页面
      { path: 'mdt-cases', name: 'mdtCaseList', component: () => import('@/views/MDTCaseList.vue') },
      { path: 'mdt-discussion/:caseId?', name: 'mdtDiscussion', component: () => import('@/views/MDTDiscussion.vue') },
      { path: 'mdt-premeeting/:caseId?', name: 'mdtPreMeeting', component: () => import('@/views/MDTPreMeeting.vue') },
      { path: 'mdt-raw-record', name: 'mdtRawRecord', component: () => import('@/views/MDTRawRecord.vue') },
      { path: 'mdt-records', name: 'mdtRecords', component: () => import('@/views/MDTRecordView.vue') },
      { path: 'adaptive-learning', name: 'adaptiveLearning', component: () => import('@/views/AdaptiveLearning.vue') },
      { path: 'vr-lab', name: 'vrLab', component: () => import('@/views/VRLab.vue') },
      { path: 'mentor/:category', name: 'mentorCases', component: () => import('@/views/MentorCaseView.vue') },
      // 影像报告书写训练（E2）—— 遵 PRD §6.1 学生侧页面清单拆为独立路由
      // 模块首页与训练列表页已合并：入口直接进列表页；训练记录也并进该页
      { path: 'report-writing', redirect: { name: 'reportWritingTrain' } },
      { path: 'report-writing/train', name: 'reportWritingTrain', component: () => import('@/views/report-writing/ReportWritingTrainList.vue') },
      { path: 'report-writing/train/:caseId', name: 'reportWritingWorkbench', component: () => import('@/views/report-writing/ReportWritingWorkbench.vue') },
      // 训练记录已并入列表页，旧深链重定向过去
      { path: 'report-writing/records', redirect: { name: 'reportWritingTrain', query: { tab: 'records' } } },
      // 考核侧：老师派发后学生在此看到「我的考核任务」，进入考试室作答
      { path: 'report-writing/exam-tasks', name: 'reportWritingExamTasks', component: () => import('@/views/report-writing/ReportWritingExamTasks.vue') },
      { path: 'report-writing/exam', name: 'reportWritingExam', component: () => import('@/views/report-writing/ReportWritingExam.vue') },
      // 检验报告解读训练：一次训练只解读一个报告，所以工作台定位到「病例 + 报告」两级
      { path: 'lab-report', redirect: { name: 'labReportTrain' } },
      { path: 'lab-report/train', name: 'labReportTrain', component: () => import('@/views/lab-report/LabReportTrainList.vue') },
      { path: 'lab-report/train/:caseId/:panelId', name: 'labReportWorkbench', component: () => import('@/views/lab-report/LabReportWorkbench.vue') },
      // 旧链接只写到病例一级（一个病例含多个报告），落到该病例的第一个报告
      { path: 'lab-report/train/:caseId', redirect: to => ({ name: 'labReportWorkbench', params: { caseId: to.params.caseId, panelId: firstLabPanel(to.params.caseId) } }) },
      // 形态学与图谱判读训练（与报告解读同一模块，客观题形态）
      { path: 'lab-report/morphology', name: 'labMorphTrain', component: () => import('@/views/lab-report/LabMorphTrainList.vue') },
      { path: 'lab-report/morphology/:setId', name: 'labMorphQuiz', component: () => import('@/views/lab-report/LabMorphQuiz.vue') },
      { path: 'mooc/:module', name: 'moocModule', component: () => import('@/views/MoocModuleView.vue') },
      { path: 'exam-center', name: 'examCenter', component: () => import('@/views/ExamCenter.vue') },
      // 课堂教学（随堂测评，教师端在管理端 5002 组织课堂）
      { path: 'classroom', name: 'classroomHome', component: () => import('@/views/classroom/ClassroomHome.vue') },
      { path: 'classroom/:id', name: 'classroomQuiz', component: () => import('@/views/classroom/ClassroomQuiz.vue') },
      { path: 'classroom/:id/result', name: 'classroomResult', component: () => import('@/views/classroom/ClassroomResult.vue') },
    ]
  }
]

const router = createRouter({
  history: createWebHashHistory(),
  routes
})

export default router

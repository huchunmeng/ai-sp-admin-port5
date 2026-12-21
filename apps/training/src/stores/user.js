import { defineStore } from 'pinia'
import { ref } from 'vue'
import { STUDENT_DIRECTORY } from '@ai-sp/shared/classroom'

// 录课演示时会有多个学生同时打开训练端：每次进入/刷新页面随机分一个演示学员，
// 避免所有人的学号都固定为 43323101。只从初始状态还没完成全部小节的同学里选，
// 保证随机到的账号进入课堂后仍有可提交的后续小节。
const CLASSROOM_DEMO_NOS = ['001', '002', '004', '005', '008', '009', '011', '014', '015', '017', '019']
const DEMO_ROSTER = CLASSROOM_DEMO_NOS.map(no => STUDENT_DIRECTORY.find(m => m.studentNo === no)).filter(Boolean)
function randomClassroomStudent() {
  if (!DEMO_ROSTER.length) return { name: '43323101', studentNo: '001' }
  const buf = new Uint32Array(1)
  crypto.getRandomValues(buf)
  return DEMO_ROSTER[buf[0] % DEMO_ROSTER.length]
}

export const useUserStore = defineStore('user', () => {
  // 原型演示：无需登录；每次页面生命周期随机分配一个演示学员身份，单页路由间保持一致。
  const initialStudent = randomClassroomStudent()
  const name = ref(initialStudent.name)
  const institution = ref('东南大学附属中大医院')
  const isLoggedIn = ref(true)
  /**
   * 学号 —— 考核侧靠它认人：
   *   · 老师派发时按学号生成名单（服务端据此校验"这场考没派给我"）
   *   · 会话按 (taskId, 学号) 分开，所以同一场考试不同考生互不干扰
   * 随课堂演示学员一起随机；同一页面内导航保持不变，刷新/重新进入会重新随机。
   */
  const examNumber = ref(initialStudent.studentNo)

  function login(n, inst) {
    name.value = n
    institution.value = inst
    isLoggedIn.value = true
  }

  function logout() {
    isLoggedIn.value = false
  }

  return { name, institution, examNumber, isLoggedIn, login, logout }
})

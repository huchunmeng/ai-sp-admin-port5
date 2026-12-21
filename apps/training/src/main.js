import { createApp } from 'vue'
import { createPinia } from 'pinia'
import router from './router'
import App from './App.vue'
import { warmHostedCctaImages } from '@ai-sp/shared/imaging-ui'
import './styles/variables.css'
import './styles/global.css'

const app = createApp(App)
app.use(createPinia())
app.use(router)
app.mount('#app')

// 生产/托管站点：进入站点即后台预热 CCTA 影像（CCTA-002 优先），
// 不需要等进入训练或投屏教学页；图片存 IndexedDB，刷新后从本机恢复。
if (!import.meta.env.DEV) {
  const startWarmup = () => { warmHostedCctaImages().catch(() => {}) }
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(startWarmup, { timeout: 2000 })
  else setTimeout(startWarmup, 800)
}

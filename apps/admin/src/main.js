import { createApp } from 'vue'
import { createPinia } from 'pinia'
import router from './router'
import App from './App.vue'
import { hydrateTemplate } from './views/imaging-samples/templateStore'
import { warmHostedCctaImages } from '@ai-sp/shared/imaging-ui'

import './styles/variables.css'
import './styles/global.css'

// 装载本机保存的评分表模板 / 难度标定（本期无服务端，只在本机管理端生效）
 hydrateTemplate()

const app = createApp(App)
app.use(createPinia())
app.use(router)
app.mount('#app')

// 生产/托管站点：进入后台即开始预热 CCTA 影像，投屏教学前已加载好。
if (!import.meta.env.DEV) {
  const startWarmup = () => { warmHostedCctaImages().catch(() => {}) }
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(startWarmup, { timeout: 2000 })
  else setTimeout(startWarmup, 800)
}

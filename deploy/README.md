# 在线演示部署（deploy/）

把 `ai-sp-admin-port5` 五端打包成一个同源入口 + 一条公网隧道，用于对外演示。
不依赖帽子云等外部平台，全部跑在本机。

## 一条命令起停

```powershell
pwsh -File deploy/start-demo.ps1     # 拉起 4 个服务 + 公网隧道，末尾打印访问地址
pwsh -File deploy/start-demo.ps1 -NoTunnel   # 只跑本地 http://localhost:8080
pwsh -File deploy/stop-demo.ps1      # 全部停掉
```

隧道地址每次重启都会变，最新地址写在 `deploy/.current-url.txt`，也会打印在启动日志里。
需要固定域名时改用 `-Tunnel cloudflared`（Cloudflare 快速隧道，干净但常被限流 429），
或沿用帽子云：推 gitee 后在那五个站点重新构建。

## 入口与端口

| 入口 | 内容 | 后端 |
|------|------|------|
| `/` | 五端导航页 | gateway 8080 |
| `/admin/` | 管理端（病例库 / 考站 / 评分表 / AI 生成） | 同上 |
| `/training/` | 训练端（学生问诊训练 · SP 对话） | 同上 |
| `/exam/` | 考试端（考站终端 / 评阅 / 成绩） | 同上 |
| `/app-training/` | 手机训练端 | 同上 |
| `/ops/` | 运营平台 | 同上 |

进程与端口：`gateway 8080`、`prod-server 3200`（病例/评注/设置/提示词/LLM 代理）、
`sp-api 5100`（SP 对话 / TTS / 训练记录）、`exam-api 5110`（限时考核与异步评阅）。
日志在 `deploy/logs/`。

网关按前缀反代，与各端 vite dev 的 proxy 保持一致：

```
/api/sp  /api/score-sheet  /api/training  /api/training-records  → 5100
/api/exam                                                       → 5110
其余 /api  /data  /images  /videos                               → 3200
```

> 注：`prod-server` 自带的 `/api/sp` 代理会丢掉 `/api/sp` 前缀（转发成 `/health`），
> 所以网关把 `/api/sp` 直连 sp-api，绕开这个坑。

## 目录里的东西

| 文件 | 作用 |
|------|------|
| `gateway.mjs` | 同源入口：五端静态 + 入口导航页 + API 反代 + WebSocket 透传 |
| `start-demo.ps1` / `stop-demo.ps1` | 一键起停（密钥从 `services/sp-api/.env`、`apps/admin/.env.local` 读取后注入进程，不改文件） |
| `refresh-snapshot.ps1` | 重新构建五端后，刷新 `deploy/dist` 快照并改写跨端跳转地址 |
| `smoke-test.mjs` | 真浏览器冒烟：五端逐个打开、收集报错、截图（`node deploy/smoke-test.mjs [地址]`） |
| `dist/` | 五端精简快照（只含 index.html / assets / fontawesome / config / logo，约 8MB） |
| `screenshots/`、`screenshots-public/` | 冒烟测试截图（本地 / 公网） |

`apps/*/dist` 里带 770MB 的 data、images、videos，没必要复制；图片视频由 prod-server
从 `apps/admin/public` 直接读，`/data` 也是读同一份源目录，管理端改病例即时生效。

## 改了代码之后

```powershell
npm run build:admin      # 或 build:training / build:exam / build:app-training / build:ops
pwsh -File deploy/refresh-snapshot.ps1
pwsh -File deploy/start-demo.ps1
node deploy/smoke-test.mjs http://localhost:8080
```

## 这个演示环境的边界

- **依赖本机开机联网**：机器睡眠、断网、重启后隧道会断，地址作废，重跑 start 脚本即可。
- **无登录鉴权**：拿到链接的人都能进管理端改数据，只适合临时演示，别长期挂着。
- **AI 对话是真实模型调用**：SP 对话、AI 病例生成会消耗 `.env` 里那把 DashScope 密钥的额度。
- **数据落本地仓库**：演示中的病例编辑、批注写进 `apps/admin/public/data` 和 `data/`，
  演示完 `git status` 看一下，别把演示数据提交上去。

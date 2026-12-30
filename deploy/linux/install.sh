#!/usr/bin/env bash
# AI-SP 演示环境 · Linux 服务器一键部署
# 用法：在仓库根目录执行  sudo bash deploy/linux/install.sh
# 可选环境变量：APP_DIR / NODE_VERSION / NODE_MIRROR / NPM_REGISTRY / RUN_USER
set -euo pipefail

APP_DIR=${APP_DIR:-/opt/aisp-demo}
NODE_VERSION=${NODE_VERSION:-22.14.0}
NODE_MIRROR=${NODE_MIRROR:-https://npmmirror.com/mirrors/node}
NPM_REGISTRY=${NPM_REGISTRY:-https://registry.npmmirror.com}
RUN_USER=${RUN_USER:-root}
GW_PORT=${GW_PORT:-8080}
API_PORT=${API_PORT:-3200}
SP_PORT=${SP_PORT:-5100}
EXAM_PORT=${EXAM_PORT:-5110}

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

say() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m[警告] %s\033[0m\n' "$*"; }

say "1/7 检查 Node.js"
need_node=1
if command -v node >/dev/null 2>&1; then
  major=$(node -p 'process.versions.node.split(".")[0]')
  if [ "$major" -ge 20 ]; then
    need_node=0
    echo "已安装 Node $(node -v)，跳过"
  else
    warn "现有 Node $(node -v) 低于 20，将安装 v$NODE_VERSION"
  fi
fi
if [ "$need_node" = "1" ]; then
  case "$(uname -m)" in
    aarch64|arm64) arch=arm64 ;;
    *) arch=x64 ;;
  esac
  tmp=$(mktemp -d)
  echo "下载 $NODE_MIRROR/v$NODE_VERSION/node-v$NODE_VERSION-linux-$arch.tar.xz"
  curl -fsSL "$NODE_MIRROR/v$NODE_VERSION/node-v$NODE_VERSION-linux-$arch.tar.xz" -o "$tmp/node.tar.xz"
  tar -xJf "$tmp/node.tar.xz" -C /usr/local --strip-components=1
  rm -rf "$tmp"
  echo "已安装 Node $(node -v)"
fi

say "2/7 创建目录 $APP_DIR"
mkdir -p "$APP_DIR"/{logs,public}
mkdir -p "$APP_DIR/services"
mkdir -p "$APP_DIR/deploy"

say "3/7 复制运行文件"
for svc in prod-server sp-api exam-api; do
  rsync -a --delete --exclude node_modules --exclude .env "$REPO_ROOT/services/$svc" "$APP_DIR/services/"
done
# 病例生成用的提示词模板（prod-server 按 ROOT/services/ai-generator/prompts 读取）
mkdir -p "$APP_DIR/services/ai-generator"
rsync -a --delete "$REPO_ROOT/services/ai-generator/prompts" "$APP_DIR/services/ai-generator/"
rsync -a --delete "$REPO_ROOT/deploy/dist/" "$APP_DIR/deploy/dist/"
cp -f "$REPO_ROOT/deploy/gateway.mjs" "$APP_DIR/deploy/gateway.mjs"
cp -f "$REPO_ROOT/deploy/linux/start-all.sh" "$APP_DIR/start-all.sh"
chmod +x "$APP_DIR/start-all.sh"
echo "已复制 3 个服务 + 提示词模板 + 五端静态快照"

say "4/7 安装运行依赖"
npm install --prefix "$APP_DIR" express@4 --omit=dev --no-fund --no-audit --registry="$NPM_REGISTRY" >/dev/null
for svc in prod-server sp-api exam-api; do
  npm install --prefix "$APP_DIR/services/$svc" --omit=dev --no-fund --no-audit --registry="$NPM_REGISTRY" >/dev/null
  echo "  $svc 依赖就绪"
done

say "5/7 生成配置 $APP_DIR/demo.env"
if [ -f "$APP_DIR/demo.env" ]; then
  echo "已存在，保留不动（改完记得 systemctl restart aisp-*）"
else
  cat > "$APP_DIR/demo.env" <<'EOF'
# SP 对话 / AI 病例生成用的模型密钥（必填才能用 AI 功能）
LLM_API_KEY=
LLM_API_URL=https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions
LLM_MODEL=qwen-plus
AI_GENERATE_API_KEY=
AI_GENERATE_API_URL=https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions
AI_GENERATE_MODEL=qwen-plus
VITE_ENABLE_AI_GENERATE=true
EOF
  chmod 600 "$APP_DIR/demo.env"
  warn "请在 $APP_DIR/demo.env 填入 LLM_API_KEY / AI_GENERATE_API_KEY，否则 AI 对话走降级模式"
fi

say "6/7 检查数据目录"
if [ -d "$APP_DIR/public/data/cases" ] && [ -n "$(ls -A "$APP_DIR/public/data/cases" 2>/dev/null | head -1)" ]; then
  echo "病例数据已就位：$(ls "$APP_DIR/public/data/cases" | wc -l) 个文件"
else
  warn "public/data 还是空的，把这几个目录传上去（见 deploy/linux/README.md 数据同步）："
  echo "    $REPO_ROOT/apps/admin/public/data    -> $APP_DIR/public/data"
  echo "    $REPO_ROOT/apps/admin/public/images  -> $APP_DIR/public/images"
  echo "    $REPO_ROOT/apps/admin/public/videos  -> $APP_DIR/public/videos"
fi

say "7/7 注册 systemd 服务"
write_unit() {
  local name=$1; local desc=$2; local workdir=$3; shift 3
  local envs=""
  for e in "$@"; do envs+="Environment=$e"$'\n'; done
  cat > "/etc/systemd/system/aisp-$name.service" <<EOF
[Unit]
Description=$desc
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$RUN_USER
WorkingDirectory=$workdir
EnvironmentFile=$APP_DIR/demo.env
${envs}ExecStart=$(command -v node) src/index.js
Restart=always
RestartSec=3
StandardOutput=append:$APP_DIR/logs/$name.log
StandardError=append:$APP_DIR/logs/$name.err.log

[Install]
WantedBy=multi-user.target
EOF
}

if command -v systemctl >/dev/null 2>&1 && [ -d /run/systemd/system ]; then
  write_unit sp-api      "AI-SP demo · sp-api"      "$APP_DIR/services/sp-api"      "PORT=$SP_PORT"
  write_unit exam-api    "AI-SP demo · exam-api"    "$APP_DIR/services/exam-api"    "EXAM_API_PORT=$EXAM_PORT"
  write_unit prod-server "AI-SP demo · prod-server" "$APP_DIR/services/prod-server" "PORT=$API_PORT" "SP_API_PORT=$SP_PORT" "DATA_DIR=$APP_DIR/public"

  # 网关入口（不是 services 目录下的服务，单独写）
  cat > /etc/systemd/system/aisp-gateway.service <<EOF
[Unit]
Description=AI-SP demo · gateway (五端同源入口)
After=network-online.target aisp-prod-server.service aisp-sp-api.service aisp-exam-api.service
Wants=network-online.target

[Service]
Type=simple
User=$RUN_USER
WorkingDirectory=$APP_DIR
EnvironmentFile=$APP_DIR/demo.env
Environment=PORT=$GW_PORT
Environment=API_PORT=$API_PORT
Environment=SP_PORT=$SP_PORT
Environment=EXAM_PORT=$EXAM_PORT
ExecStart=$(command -v node) deploy/gateway.mjs
Restart=always
RestartSec=3
StandardOutput=append:$APP_DIR/logs/gateway.log
StandardError=append:$APP_DIR/logs/gateway.err.log

[Install]
WantedBy=multi-user.target
EOF

  systemctl daemon-reload
  systemctl enable --now aisp-sp-api aisp-exam-api aisp-prod-server aisp-gateway >/dev/null
  sleep 2
  for u in sp-api exam-api prod-server gateway; do
    printf '  %-12s %s\n' "aisp-$u" "$(systemctl is-active aisp-$u)"
  done
else
  warn "没有 systemd，改用 nohup 常驻（容器环境）。用 $APP_DIR/start-all.sh 启动"
  bash "$APP_DIR/start-all.sh"
fi

IP=$(curl -s -m 3 https://api.ipify.org || echo '<服务器IP>')
say "部署完成"
cat <<EOF
  入口     http://$IP:$GW_PORT/
  管理端   http://$IP:$GW_PORT/admin/
  训练端   http://$IP:$GW_PORT/training/
  考试端   http://$IP:$GW_PORT/exam/
  手机端   http://$IP:$GW_PORT/app-training/
  运营端   http://$IP:$GW_PORT/ops/

  记得在云控制台【安全组/防火墙】放行 TCP $GW_PORT，并确认系统防火墙：
    ufw allow $GW_PORT/tcp        # Ubuntu
    firewall-cmd --add-port=$GW_PORT/tcp --permanent && firewall-cmd --reload   # CentOS
  
  查看状态：systemctl status aisp-gateway
  查看日志：tail -f $APP_DIR/logs/gateway.log
EOF

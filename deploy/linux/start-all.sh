#!/usr/bin/env bash
# 不起 systemd 时的兜底启动脚本（容器、测试机、临时验证）
# 用法：bash start-all.sh [stop]
set -uo pipefail

APP_DIR=${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)}
GW_PORT=${PORT:-8080}
API_PORT=${API_PORT:-3200}
SP_PORT=${SP_PORT:-5100}
EXAM_PORT=${EXAM_PORT:-5110}
LOG_DIR="$APP_DIR/logs"
PID_DIR="$APP_DIR/logs/pids"
mkdir -p "$LOG_DIR" "$PID_DIR"

if [ -f "$APP_DIR/demo.env" ]; then
  set -a; . "$APP_DIR/demo.env"; set +a
fi

start_one() {
  local name=$1; shift
  local dir=$1; shift
  ( cd "$dir" && env "$@" nohup node src/index.js >> "$LOG_DIR/$name.log" 2>> "$LOG_DIR/$name.err.log" & echo $! > "$PID_DIR/$name.pid" )
}

stop_all() {
  for f in "$PID_DIR"/*.pid; do
    [ -e "$f" ] || continue
    pid=$(cat "$f")
    kill "$pid" 2>/dev/null && echo "已停止 $(basename "$f" .pid) ($pid)"
    rm -f "$f"
  done
}

if [ "${1:-}" = "stop" ]; then stop_all; exit 0; fi

stop_all
start_one sp-api      "$APP_DIR/services/sp-api"      PORT=$SP_PORT
start_one exam-api    "$APP_DIR/services/exam-api"    EXAM_API_PORT=$EXAM_PORT
start_one prod-server "$APP_DIR/services/prod-server" PORT=$API_PORT SP_API_PORT=$SP_PORT
( cd "$APP_DIR" && env PORT=$GW_PORT API_PORT=$API_PORT SP_PORT=$SP_PORT EXAM_PORT=$EXAM_PORT \
    nohup node deploy/gateway.mjs >> "$LOG_DIR/gateway.log" 2>> "$LOG_DIR/gateway.err.log" & echo $! > "$PID_DIR/gateway.pid" )

sleep 3
echo "--- 端口监听 ---"
ss -lntp 2>/dev/null | grep -E ":($GW_PORT|$API_PORT|$SP_PORT|$EXAM_PORT)" || netstat -lnt 2>/dev/null | grep -E ":($GW_PORT|$API_PORT|$SP_PORT|$EXAM_PORT)"
echo "--- 健康检查 ---"
curl -s -o /dev/null -w "  gateway  /healthz  %{http_code}\n" "http://127.0.0.1:$GW_PORT/healthz"
curl -s -o /dev/null -w "  sp-api   /api/sp/health  %{http_code}\n" "http://127.0.0.1:$GW_PORT/api/sp/health"
curl -s -o /dev/null -w "  cases    /api/cases  %{http_code}\n" "http://127.0.0.1:$GW_PORT/api/cases"
echo "入口：http://<服务器IP>:$GW_PORT/"

#requires -Version 7.0
<#
.SYNOPSIS
  启动 AI-SP 五端在线演示（本地服务 + 公网隧道）。

.DESCRIPTION
  拉起四个进程：sp-api(5100) / exam-api(5110) / prod-server(3200) / gateway(8080)，
  再开一条公网隧道把 8080 暴露成 HTTPS 地址。各端入口：
    /admin  /training  /exam  /app-training  /ops

.PARAMETER Port
  网关端口，默认 8080。

.PARAMETER NoTunnel
  只跑本地，不开公网隧道。

.PARAMETER Tunnel
  隧道方式：tunnelmole（默认）| cloudflared（Cloudflare 快速隧道，可能被限流 429）。

.EXAMPLE
  pwsh -File deploy/start-demo.ps1
  pwsh -File deploy/start-demo.ps1 -NoTunnel
#>
param(
  [int]$Port = 8080,
  [int]$ApiPort = 3200,
  [int]$SpPort = 5100,
  [int]$ExamPort = 5110,
  [ValidateSet('tunnelmole', 'cloudflared')]
  [string]$Tunnel = 'tunnelmole',
  [switch]$NoTunnel
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path $PSScriptRoot -Parent
$LogDir = Join-Path $PSScriptRoot 'logs'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

function Read-EnvValue([string]$Path, [string]$Key) {
  if (-not (Test-Path $Path)) { return '' }
  foreach ($line in Get-Content -LiteralPath $Path) {
    if ($line -match "^\s*$([regex]::Escape($Key))\s*=\s*(.+?)\s*$") { return $Matches[1].Trim('"').Trim("'") }
  }
  return ''
}

function Stop-Port([int]$P) {
  $conn = Get-NetTCPConnection -LocalPort $P -State Listen -ErrorAction SilentlyContinue
  foreach ($c in $conn) { try { Stop-Process -Id $c.OwningProcess -Force -ErrorAction Stop; "  已停止占用 $P 的进程 $($c.OwningProcess)" } catch {} }
}

function Start-Svc([string]$Name, [string]$Exe, [string[]]$ArgList, [string]$WorkDir) {
  $out = Join-Path $LogDir "$Name.log"
  $err = Join-Path $LogDir "$Name.err.log"
  Remove-Item $out, $err -ErrorAction SilentlyContinue
  Start-Process -FilePath $Exe -ArgumentList $ArgList -WorkingDirectory $WorkDir `
    -RedirectStandardOutput $out -RedirectStandardError $err -WindowStyle Hidden | Out-Null
  "  启动 $Name（日志 deploy/logs/$Name.log）"
}

"== 1/4 清理旧进程 =="
foreach ($p in $Port, $ApiPort, $SpPort, $ExamPort) { Stop-Port $p }
Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
  Where-Object { $_.CommandLine -match 'tunnelmole' } |
  ForEach-Object { try { Stop-Process -Id $_.ProcessId -Force } catch {} }
Start-Sleep -Seconds 1

"== 2/4 启动后端 =="
# 复用仓库内已有的密钥配置，只在本进程内注入，不改动任何 .env 文件
$spEnv = Join-Path $Root 'services/sp-api/.env'
$adminEnv = Join-Path $Root 'apps/admin/.env.local'
$env:SP_API_PORT = "$SpPort"
$env:EXAM_API_PORT = "$ExamPort"
$env:LLM_API_KEY = Read-EnvValue $spEnv 'LLM_API_KEY'
$env:LLM_API_URL = Read-EnvValue $spEnv 'LLM_API_URL'
$env:LLM_MODEL = Read-EnvValue $spEnv 'LLM_MODEL'
$env:AI_GENERATE_API_KEY = Read-EnvValue $adminEnv 'AI_GENERATE_API_KEY'
$env:AI_GENERATE_API_URL = Read-EnvValue $adminEnv 'AI_GENERATE_API_URL'
$env:AI_GENERATE_MODEL = Read-EnvValue $adminEnv 'AI_GENERATE_MODEL'
$env:VITE_ENABLE_AI_GENERATE = 'true'

# 每个服务用自己的端口（sp-api 读 .env 里的 PORT，这里显式覆盖成参数值）
$env:PORT = "$SpPort"
Start-Svc 'sp-api' 'node' @('--env-file=.env', 'src/index.js') (Join-Path $Root 'services/sp-api')
Start-Svc 'exam-api' 'node' @('src/index.js') (Join-Path $Root 'services/exam-api')
$env:PORT = "$ApiPort"
$env:SP_API_PORT = "$SpPort"
Start-Svc 'prod-server' 'node' @('src/index.js') (Join-Path $Root 'services/prod-server')
Start-Sleep -Seconds 3
"== 3/4 启动五端入口网关 =="
$env:PORT = "$Port"; $env:API_PORT = "$ApiPort"; $env:SP_PORT = "$SpPort"; $env:EXAM_PORT = "$ExamPort"
Start-Svc 'gateway' 'node' @('deploy/gateway.mjs') $Root
Start-Sleep -Seconds 3

$services = @(
  @{ P = $SpPort; N = 'sp-api' },
  @{ P = $ExamPort; N = 'exam-api' },
  @{ P = $ApiPort; N = 'prod-server' },
  @{ P = $Port; N = 'gateway' }
)
for ($i = 0; $i -lt 10; $i++) {
  if (-not ($services | Where-Object { -not (Get-NetTCPConnection -LocalPort $_.P -State Listen -ErrorAction SilentlyContinue) })) { break }
  Start-Sleep -Seconds 2
}
foreach ($t in $services) {
  $ok = Get-NetTCPConnection -LocalPort $t.P -State Listen -ErrorAction SilentlyContinue
  "  {0,-12} :{1} {2}" -f $t.N, $t.P, $(if ($ok) { 'OK' } else { '未监听，请看 deploy/logs/' + $t.N + '.err.log' })
}

"== 4/4 公网隧道 =="
$urlFile = Join-Path $PSScriptRoot '.current-url.txt'
if ($NoTunnel) {
  "  已跳过（-NoTunnel）。本地入口：http://localhost:$Port/"
  "http://localhost:$Port/" | Set-Content -LiteralPath $urlFile -Encoding utf8
  return
}

$tunnelLog = Join-Path $LogDir 'tunnel.log'
Remove-Item $tunnelLog -ErrorAction SilentlyContinue

if ($Tunnel -eq 'cloudflared') {
  $exe = Join-Path $env:LOCALAPPDATA 'aisp-demo\cloudflared.exe'
  if (-not (Test-Path $exe)) {
    "  未找到 cloudflared，正在下载到 $exe …"
    New-Item -ItemType Directory -Force -Path (Split-Path $exe) | Out-Null
    curl.exe -L --fail --max-time 300 -o $exe 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe' | Out-Null
  }
  Start-Process -FilePath $exe -ArgumentList 'tunnel', '--url', "http://localhost:$Port", '--no-autoupdate' `
    -RedirectStandardOutput $tunnelLog -RedirectStandardError (Join-Path $LogDir 'tunnel.err.log') -WindowStyle Hidden | Out-Null
  $pattern = 'https://[a-z0-9-]+\.trycloudflare\.com'
} else {
  # tunnelmole 装在用户目录（不污染仓库依赖），缺失时就地安装
  $tmDir = Join-Path $env:LOCALAPPDATA 'aisp-demo'
  $tmBin = Join-Path $tmDir 'node_modules\tunnelmole\dist\bin\tunnelmole.js'
  if (-not (Test-Path $tmBin)) {
    "  首次运行，正在安装隧道组件到 $tmDir …"
    New-Item -ItemType Directory -Force -Path $tmDir | Out-Null
    npm install --prefix $tmDir tunnelmole --no-fund --no-audit --registry=https://registry.npmmirror.com | Out-Null
  }
  Start-Process -FilePath 'node' -ArgumentList $tmBin, "$Port" -WorkingDirectory $tmDir `
    -RedirectStandardOutput $tunnelLog -RedirectStandardError (Join-Path $LogDir 'tunnel.err.log') -WindowStyle Hidden | Out-Null
  $pattern = 'https://[a-z0-9-]+\.tunnelmole\.net'
}

$url = ''
for ($i = 0; $i -lt 40; $i++) {
  Start-Sleep -Seconds 3
  $hit = Select-String -LiteralPath $tunnelLog, (Join-Path $LogDir 'tunnel.err.log') -Pattern $pattern -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($hit) { $url = $hit.Matches[0].Value; break }
  if (Select-String -LiteralPath (Join-Path $LogDir 'tunnel.err.log') -Pattern '429|failed|error' -ErrorAction SilentlyContinue) { break }
}

if ($url) {
  $url | Set-Content -LiteralPath $urlFile -Encoding utf8
  "  公网地址：$url"
  "    管理端     $url/admin/"
  "    训练端     $url/training/"
  "    考试端     $url/exam/"
  "    手机训练端 $url/app-training/"
  "    运营平台   $url/ops/"
  "  （地址写入了 deploy/.current-url.txt；隧道重启后地址会变）"
} else {
  "  隧道未能建立，详情见 deploy/logs/tunnel.err.log。本地仍可访问 http://localhost:$Port/"
}

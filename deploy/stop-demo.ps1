#requires -Version 7.0
<#
.SYNOPSIS
  停止 AI-SP 在线演示：网关、prod-server、sp-api、exam-api 与公网隧道。
#>
param([int]$Port = 8080, [int]$ApiPort = 3200, [int]$SpPort = 5100, [int]$ExamPort = 5110)

foreach ($p in $Port, $ApiPort, $SpPort, $ExamPort) {
  $conn = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue
  foreach ($c in $conn) {
    try { Stop-Process -Id $c.OwningProcess -Force -ErrorAction Stop; "已停止端口 $p 上的进程 $($c.OwningProcess)" } catch {}
  }
}

Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
  Where-Object { $_.CommandLine -match 'tunnelmole' } |
  ForEach-Object { try { Stop-Process -Id $_.ProcessId -Force; "已停止隧道进程 $($_.ProcessId)" } catch {} }

Get-Process cloudflared -ErrorAction SilentlyContinue | ForEach-Object { try { Stop-Process -Id $_.Id -Force; "已停止 cloudflared $($_.Id)" } catch {} }

Remove-Item (Join-Path $PSScriptRoot '.current-url.txt') -ErrorAction SilentlyContinue
"演示环境已停止。"

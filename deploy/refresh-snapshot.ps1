#requires -Version 7.0
<#
.SYNOPSIS
  把五端最新构建产物刷新进 deploy/dist 演示快照（含跨端跳转地址改写）。

.DESCRIPTION
  apps/*/dist 是各端自己的构建输出（git 忽略），部署演示时我们在 deploy/dist 放一份"精简快照"：
  只保留 index.html / assets / fontawesome / config / logo，图片视频走 /images /videos 反代，
  避免把 770MB 的 data 目录复制一遍。复制后把打包进 JS 的旧部署域名（maozi.io）
  改成同源相对路径，跨端跳转才不会跳出演示环境。

  改了代码后：先 npm run build:admin 等重新构建，再执行本脚本。
#>
param([switch]$SkipPatch)

$ErrorActionPreference = 'Stop'
$Root = Split-Path $PSScriptRoot -Parent
$Dest = Join-Path $PSScriptRoot 'dist'

foreach ($a in 'admin', 'training', 'exam', 'app-training', 'ops') {
  $src = Join-Path $Root "apps/$a/dist"
  if (-not (Test-Path $src)) { "跳过 $a（没有 dist，先构建）"; continue }
  $d = Join-Path $Dest $a
  New-Item -ItemType Directory -Force -Path $d | Out-Null
  foreach ($f in 'index.html', 'logo-seu.png') {
    if (Test-Path (Join-Path $src $f)) { Copy-Item (Join-Path $src $f) (Join-Path $d $f) -Force }
  }
  foreach ($dir in 'assets', 'fontawesome', 'config') {
    if (Test-Path (Join-Path $src $dir)) { robocopy (Join-Path $src $dir) (Join-Path $d $dir) /MIR /NFL /NDL /NJH /NJS /NP | Out-Null }
  }
  "已刷新 $a"
}

if (-not $SkipPatch) {
  $map = @{
    'https://p5admin-q5h4z019a.maozi.io/'          = '/admin/'
    'https://p5training-q5h4z019a.maozi.io/'       = '/training/'
    'https://aispexam-q5h4z019a.maozi.io/'         = '/exam/'
    'https://aispops-q5h4z019a.maozi.io/'          = '/ops/'
    'https://aisptrainingphone-q5h4z019a.maozi.io/' = '/app-training/'
  }
  $enc = New-Object System.Text.UTF8Encoding($false)
  $n = 0
  Get-ChildItem -Path (Join-Path $Dest '*\assets') -Filter *.js -Recurse -ErrorAction SilentlyContinue | ForEach-Object {
    $t = $enc.GetString([IO.File]::ReadAllBytes($_.FullName)); $o = $t
    foreach ($k in $map.Keys) { $t = $t.Replace($k, $map[$k]) }
    if ($t -ne $o) { [IO.File]::WriteAllText($_.FullName, $t, $enc); $n++ }
  }
  "跨端跳转地址改写：$n 个文件"
}

"完成。重启网关后生效：pwsh -File deploy/start-demo.ps1"

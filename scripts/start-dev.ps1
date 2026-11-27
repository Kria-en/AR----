# 校园AR寻宝 · 一键启动（开发/演示）
# 用法：
#   .\scripts\start-dev.ps1            # 启动后端 + 前端（HTTP）
#   .\scripts\start-dev.ps1 -Https     # 手机局域网演示：前端启用 HTTPS 自签证书
#   .\scripts\start-dev.ps1 -SkipSeed  # 跳过演示数据写入
param(
  [switch]$Https,
  [switch]$SkipSeed
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

function Test-Port([int]$port) {
  return (Test-NetConnection -ComputerName 127.0.0.1 -Port $port -WarningAction SilentlyContinue).TcpTestSucceeded
}

Write-Host "项目目录：$root" -ForegroundColor Cyan

if (-not (Test-Port 27017)) {
  Write-Host "[!] MongoDB (27017) 未运行。请先启动 mongod，或修改 backend/.env 的 MONGODB_URI。" -ForegroundColor Yellow
  exit 1
}

if (Test-Port 3000) {
  Write-Host "[!] 3000 端口已被占用：可能后端已在运行，将不再启动新的后端。" -ForegroundColor Yellow
} else {
  Start-Process pwsh -ArgumentList @('-NoExit', '-Command', "Set-Location '$root\backend'; npm start")
  Write-Host "[+] 后端已在新窗口启动：http://localhost:3000" -ForegroundColor Green
}

if (-not $SkipSeed) {
  Write-Host "[+] 写入演示数据（幂等）…" -ForegroundColor Green
  Push-Location "$root\backend"
  try {
    npm run seed
  } finally {
    Pop-Location
  }
}

$frontendCommand = "Set-Location '$root\frontend'; "
if ($Https) {
  $frontendCommand += '$env:HTTPS = "true"; '
}
$frontendCommand += 'npm run dev'
Start-Process pwsh -ArgumentList @('-NoExit', '-Command', $frontendCommand)

Write-Host "[+] 前端已在新窗口启动（默认 http://localhost:5174）" -ForegroundColor Green
Write-Host "    演示账号：demo / demo123；管理员：admin / admin123" -ForegroundColor Cyan
if ($Https) {
  Write-Host "    HTTPS 模式：手机首次访问需在浏览器里信任自签证书，否则摄像头会被拒绝。" -ForegroundColor Yellow
}

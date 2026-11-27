# 本地生产化检查：后端单测 -> 前端单测 -> 生产构建 -> preview 冒烟
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

Write-Host "[1/4] 后端单测" -ForegroundColor Cyan
Push-Location "$root\backend"
try {
  npm test
  if ($LASTEXITCODE -ne 0) { throw '后端单测失败' }
} finally {
  Pop-Location
}

Write-Host "[2/4] 前端单测" -ForegroundColor Cyan
Push-Location "$root\frontend"
try {
  npm test
  if ($LASTEXITCODE -ne 0) { throw '前端单测失败' }
} finally {
  Pop-Location
}

Write-Host "[3/4] 前端生产构建" -ForegroundColor Cyan
Push-Location "$root\frontend"
try {
  npm run build
  if ($LASTEXITCODE -ne 0) { throw '前端构建失败' }
} finally {
  Pop-Location
}

Write-Host "[4/4] preview 冒烟" -ForegroundColor Cyan
$preview = Start-Process -FilePath "npm.cmd" -ArgumentList @('run', 'preview') -WorkingDirectory "$root\frontend" -PassThru -WindowStyle Hidden
try {
  Start-Sleep -Seconds 4
  $response = Invoke-WebRequest -Uri 'http://localhost:4173/' -UseBasicParsing -TimeoutSec 8
  Write-Host "[+] preview 返回 HTTP $($response.StatusCode)" -ForegroundColor Green
} finally {
  if ($preview -and -not $preview.HasExited) { Stop-Process -Id $preview.Id -Force -ErrorAction SilentlyContinue }
}

Write-Host "本地生产化检查完成" -ForegroundColor Green

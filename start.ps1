# start.ps1 — jalankan ScanWH API (versi PowerShell dari start-api.cmd).
# Pakai: klik kanan > Run with PowerShell, atau:
#   powershell -NoProfile -ExecutionPolicy Bypass -File .\start.ps1
$ErrorActionPreference = 'Stop'

$root = $PSScriptRoot
Set-Location -LiteralPath $root

# Node portable dari installer lebih diprioritaskan daripada node di PATH.
$nodeExe = Join-Path $root '.runtime\node\node.exe'
if (-not (Test-Path -LiteralPath $nodeExe)) {
  $nodeCmd = Get-Command node.exe -ErrorAction SilentlyContinue
  if (-not $nodeCmd) {
    Write-Host '[X] Node.js tidak ditemukan (.runtime\node\node.exe atau node di PATH).' -ForegroundColor Red
    exit 1
  }
  $nodeExe = $nodeCmd.Source
}

$server = Join-Path $root 'src\server.js'
if (-not (Test-Path -LiteralPath $server)) {
  Write-Host "[X] File tidak ditemukan: $server" -ForegroundColor Red
  exit 1
}

$logDir = Join-Path $root 'logs'
if (-not (Test-Path -LiteralPath $logDir)) {
  New-Item -ItemType Directory -Path $logDir -Force | Out-Null
}
$log = Join-Path $logDir 'api.log'

$stamp = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
Add-Content -LiteralPath $log -Value "[$stamp] Menjalankan ScanWH API ($nodeExe)..."

# Server berjalan di depan (blocking). Redirection lewat cmd supaya format log
# sama dengan start-api.cmd (ANSI, bukan UTF-16) dan stderr node tidak dianggap
# error PowerShell.
$ErrorActionPreference = 'Continue'
& cmd.exe /d /c "`"$nodeExe`" `"$server`" >> `"$log`" 2>&1"
exit $LASTEXITCODE

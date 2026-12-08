# stat.ps1 - cek apakah server/service ScanWH API berjalan dan sehat.
# Pakai: powershell -NoProfile -ExecutionPolicy Bypass -File .\stat.ps1
# Exit code: 0 = berjalan & sehat, 1 = tidak berjalan / tidak sehat.
$ErrorActionPreference = 'Stop'

$root = [System.IO.Path]::GetFullPath($PSScriptRoot).TrimEnd('\')
$server = [System.IO.Path]::GetFullPath((Join-Path $root 'src\server.js'))

# Port dari .env (fallback 8080).
$port = 8080
$envFile = Join-Path $root '.env'
if (Test-Path -LiteralPath $envFile) {
  $line = Get-Content -LiteralPath $envFile |
    Where-Object { $_ -match '^\s*PORT\s*=' } |
    Select-Object -Last 1
  if ($line -and $line -match '^\s*PORT\s*=\s*(\d+)') { $port = [int]$Matches[1] }
}

$healthy = $true

try {
  $processes = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
    Where-Object {
      $_.CommandLine -and
      $_.CommandLine.IndexOf($server, [System.StringComparison]::OrdinalIgnoreCase) -ge 0
    })
} catch {
  $processes = @()
  Write-Host "Gagal membaca daftar proses: $($_.Exception.Message)" -ForegroundColor Red
  $healthy = $false
}

if ($processes.Count -gt 0) {
  foreach ($process in $processes) {
    Write-Host "API berjalan (PID $($process.ProcessId))." -ForegroundColor Green
  }
} else {
  Write-Host 'API tidak berjalan.' -ForegroundColor Yellow
  $healthy = $false
}

$listening = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
if ($listening) {
  Write-Host "Port $port sedang listen." -ForegroundColor Green
} else {
  Write-Host "Port $port tidak listen." -ForegroundColor Yellow
  $healthy = $false
}

try {
  $health = Invoke-RestMethod -Uri "http://127.0.0.1:$port/api/health" -TimeoutSec 5
  $color = if ($health.ok -eq $true -and $health.database -eq 'connected') { 'Green' } else { 'Red' }
  Write-Host ("Health: ok={0}, database={1}, time={2}" -f $health.ok, $health.database, $health.time) -ForegroundColor $color
  if ($health.ok -ne $true -or $health.database -ne 'connected') { $healthy = $false }
} catch {
  Write-Host "Health check gagal: $($_.Exception.Message)" -ForegroundColor Red
  $healthy = $false
}

if (-not $healthy) {
  $log = Join-Path $root 'logs\api.log'
  if (Test-Path -LiteralPath $log) {
    Write-Host "--- $log (10 baris terakhir) ---" -ForegroundColor Yellow
    Get-Content -LiteralPath $log -Tail 10 | ForEach-Object { Write-Host "    $_" }
  }
  exit 1
}

Write-Host 'Server API aktif dan terhubung ke database.' -ForegroundColor Green
exit 0

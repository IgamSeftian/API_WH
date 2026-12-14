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
  $processes = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object {
    $cmd = $_.CommandLine
    if (-not $cmd) { return $false }
    # Path absolut (start.ps1) atau relatif `node src/server.js` (npm start).
    $cmd.IndexOf($server, [System.StringComparison]::OrdinalIgnoreCase) -ge 0 -or
      $cmd -match '(^|[\s"])src[\\/]server\.js'
  })
} catch {
  $processes = @()
  Write-Host "Gagal membaca daftar proses: $($_.Exception.Message)" -ForegroundColor Red
  $healthy = $false
}

$listening = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
$owner = $null
if ($listening.Count -gt 0) {
  $owner = Get-CimInstance Win32_Process -Filter "ProcessId=$([int]$listening[0].OwningProcess)" -ErrorAction SilentlyContinue
}

if ($processes.Count -gt 0) {
  foreach ($process in $processes) {
    Write-Host "API berjalan (PID $($process.ProcessId))." -ForegroundColor Green
  }
} elseif ($owner -and $owner.Name -eq 'node.exe') {
  Write-Host "API berjalan di port $port (PID $($owner.ProcessId))." -ForegroundColor Green
} else {
  Write-Host 'API tidak berjalan.' -ForegroundColor Yellow
  $healthy = $false
}

if ($listening.Count -gt 0) {
  if ($owner -and $owner.Name -ne 'node.exe') {
    Write-Host "Port $port dipakai proses non-node (PID $($owner.ProcessId), $($owner.Name))." -ForegroundColor Red
    $healthy = $false
  } else {
    Write-Host "Port $port sedang listen." -ForegroundColor Green
  }
} else {
  Write-Host "Port $port tidak listen." -ForegroundColor Yellow
  $healthy = $false
}

$healthUrl = "http://127.0.0.1:$port/api/health"
try {
  $health = Invoke-RestMethod -Uri $healthUrl -TimeoutSec 5
  $color = if ($health.ok -eq $true -and $health.database -eq 'connected') { 'Green' } else { 'Red' }
  Write-Host ("Health: ok={0}, database={1}, time={2}" -f $health.ok, $health.database, $health.time) -ForegroundColor $color
  if ($health.ok -ne $true -or $health.database -ne 'connected') { $healthy = $false }
} catch {
  # Bila API memang tidak listen, pesan di atas sudah cukup; jangan tambah error membingungkan.
  if ($listening.Count -eq 0) {
    Write-Host "Health check dilewati: API tidak listen di port $port." -ForegroundColor Yellow
  } else {
    # Port listen tapi health gagal: coba sekali lagi sebelum menyatakan gagal.
    Start-Sleep -Milliseconds 800
    try {
      $health = Invoke-RestMethod -Uri $healthUrl -TimeoutSec 5
      $color = if ($health.ok -eq $true -and $health.database -eq 'connected') { 'Green' } else { 'Red' }
      Write-Host ("Health: ok={0}, database={1}, time={2}" -f $health.ok, $health.database, $health.time) -ForegroundColor $color
      if ($health.ok -ne $true -or $health.database -ne 'connected') { $healthy = $false }
    } catch {
      Write-Host "Health check gagal ($healthUrl): $($_.Exception.Message)" -ForegroundColor Red
      $healthy = $false
    }
  }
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

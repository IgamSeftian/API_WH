# start.ps1 - jalankan ScanWH API di background lalu kembali ke prompt PowerShell.
# Pakai: powershell -NoProfile -ExecutionPolicy Bypass -File .\start.ps1
# Cek status: .\stat.ps1   Hentikan: .\stop.ps1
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

# Port dari .env (fallback 8080) untuk pesan URL.
$port = 8080
$envFile = Join-Path $root '.env'
if (Test-Path -LiteralPath $envFile) {
  $line = Get-Content -LiteralPath $envFile |
    Where-Object { $_ -match '^\s*PORT\s*=' } |
    Select-Object -Last 1
  if ($line -and $line -match '^\s*PORT\s*=\s*(\d+)') { $port = [int]$Matches[1] }
}

# Jangan start dua kali.
$running = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object {
  $_.CommandLine -and
  $_.CommandLine.IndexOf($server, [System.StringComparison]::OrdinalIgnoreCase) -ge 0
})
if ($running.Count -gt 0) {
  Write-Host "API sudah berjalan (PID $($running[0].ProcessId)). Tidak start ulang." -ForegroundColor Yellow
  Write-Host 'Cek status: .\stat.ps1'
  exit 0
}

# Instance lain bisa sudah memakai port ini (mis. dijalankan lewat `npm start`
# sehingga command line-nya relatif `node src/server.js`, bukan path absolut).
$listening = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
if ($listening.Count -gt 0) {
  $ownerPid = $listening[0].OwningProcess
  $healthy = $false
  try {
    $health = Invoke-RestMethod -Uri "http://127.0.0.1:$port/api/health" -TimeoutSec 5
    $healthy = $health.ok -eq $true
  } catch {
    $healthy = $false
  }
  if ($healthy) {
    Write-Host "API sudah berjalan di port $port (PID $ownerPid). Tidak start ulang." -ForegroundColor Yellow
    Write-Host 'Cek status: .\stat.ps1'
    exit 0
  }
  Write-Host "[X] Port $port sudah dipakai proses lain (PID $ownerPid) dan health check gagal." -ForegroundColor Red
  Write-Host 'Hentikan proses itu dulu (.\stop.ps1 atau taskkill) atau ganti PORT di .env.'
  exit 1
}

$stamp = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
Add-Content -LiteralPath $log -Value "[$stamp] Menjalankan ScanWH API ($nodeExe)..."

# Jalankan di background: cmd menulis log append (format sama dengan start-api.cmd),
# lalu skrip ini langsung kembali ke prompt.
# Kutip ganda di awal/akhir wajib agar cmd tidak memotong kutip path yang berisi spasi.
$arguments = '/d', '/c', ('""{0}" "{1}" >> "{2}" 2>&1"' -f $nodeExe, $server, $log)
$process = Start-Process -FilePath 'cmd.exe' -ArgumentList $arguments -WindowStyle Hidden -PassThru
Start-Sleep -Seconds 3

if ($process.HasExited) {
  Write-Host "[X] ScanWH API gagal berjalan (exit code $($process.ExitCode)). 10 baris terakhir $log :" -ForegroundColor Red
  Get-Content -LiteralPath $log -Tail 10 | ForEach-Object { Write-Host "    $_" }
  exit 1
}

$apiProcess = Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object {
  $_.CommandLine -and
  $_.CommandLine.IndexOf($server, [System.StringComparison]::OrdinalIgnoreCase) -ge 0
} | Select-Object -First 1
$pidInfo = if ($apiProcess) { "PID $($apiProcess.ProcessId)" } else { "PID $($process.Id)" }

Write-Host "ScanWH API berjalan di background ($pidInfo)." -ForegroundColor Green
Write-Host "URL        : http://127.0.0.1:$port/api/container"
Write-Host "Log        : $log"
Write-Host 'Cek status : .\stat.ps1'
Write-Host 'Hentikan   : .\stop.ps1'
exit 0

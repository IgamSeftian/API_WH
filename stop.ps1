# Hentikan ScanWH API yang dijalankan dari folder proyek ini.
# Pakai: powershell -NoProfile -ExecutionPolicy Bypass -File .\stop.ps1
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

$targets = @{}
try {
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" | ForEach-Object {
    $cmd = $_.CommandLine
    if (-not $cmd) { return }
    # Path absolut (start.ps1) atau relatif `node src/server.js` (npm start).
    $isOurs = $cmd.IndexOf($server, [System.StringComparison]::OrdinalIgnoreCase) -ge 0 -or
      $cmd -match '(^|[\s"])src[\\/]server\.js'
    if ($isOurs) { $targets[[int]$_.ProcessId] = $cmd.Trim() }
  }
} catch {
  Write-Host "Gagal mencari proses API: $($_.Exception.Message)" -ForegroundColor Red
  exit 1
}

# Proses pemilik port API (mis. dijalankan dengan cara lain) ikut dihentikan
# selama memang proses node.
$listening = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
if ($listening.Count -gt 0) {
  $ownerPid = [int]$listening[0].OwningProcess
  $owner = Get-CimInstance Win32_Process -Filter "ProcessId=$ownerPid" -ErrorAction SilentlyContinue
  if ($owner -and $owner.Name -eq 'node.exe') {
    $targets[$ownerPid] = $owner.CommandLine
  } else {
    Write-Host "Port $port dipakai proses non-node (PID $ownerPid). Tidak dihentikan." -ForegroundColor Yellow
  }
}

if ($targets.Count -eq 0) {
  Write-Host 'API tidak berjalan.' -ForegroundColor Yellow
  exit 0
}

foreach ($procId in $targets.Keys) {
  try {
    Stop-Process -Id $procId -ErrorAction Stop
    Write-Host "API dihentikan (PID $procId)." -ForegroundColor Green
  } catch {
    Write-Host "Gagal menghentikan API (PID $procId): $($_.Exception.Message)" -ForegroundColor Red
    exit 1
  }
}

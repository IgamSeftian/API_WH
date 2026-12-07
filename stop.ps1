# Hentikan ScanWH API yang dijalankan dari folder proyek ini.
# Pakai: powershell -NoProfile -ExecutionPolicy Bypass -File .\stop.ps1
$ErrorActionPreference = 'Stop'

$root = [System.IO.Path]::GetFullPath($PSScriptRoot).TrimEnd('\')
$server = [System.IO.Path]::GetFullPath((Join-Path $root 'src\server.js'))

try {
  $processes = Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
    Where-Object {
      $_.CommandLine -and
      $_.CommandLine.IndexOf($server, [System.StringComparison]::OrdinalIgnoreCase) -ge 0
    }
} catch {
  Write-Host "Gagal mencari proses API: $($_.Exception.Message)" -ForegroundColor Red
  exit 1
}

if (-not $processes) {
  Write-Host 'API tidak berjalan.' -ForegroundColor Yellow
  exit 0
}

foreach ($process in $processes) {
  try {
    Stop-Process -Id $process.ProcessId -ErrorAction Stop
    Write-Host "API dihentikan (PID $($process.ProcessId))." -ForegroundColor Green
  } catch {
    Write-Host "Gagal menghentikan API (PID $($process.ProcessId)): $($_.Exception.Message)" -ForegroundColor Red
    exit 1
  }
}

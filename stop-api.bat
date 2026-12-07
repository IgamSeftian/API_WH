@echo off
setlocal EnableExtensions
set "APIWH_TARGET=%~dp0"

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$t = $env:APIWH_TARGET.TrimEnd('\');" ^
  "$p = Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($t + '\src\server.js') };" ^
  "if ($p) { $p | ForEach-Object { Stop-Process -Id $_.ProcessId -Force; Write-Host 'API dihentikan (PID' $_.ProcessId ')' } } else { Write-Host 'API tidak berjalan.' }"

@echo off
setlocal EnableExtensions EnableDelayedExpansion
title ScanWH API - Installer

set "HERE=%~dp0"
set "TARGET=%LOCALAPPDATA%\Programs\ScanWH API"
if defined APIWH_TARGET set "TARGET=%APIWH_TARGET%"
if "%TARGET:~-1%"=="\" set "TARGET=%TARGET:~0,-1%"
set "APIWH_TARGET=%TARGET%"
set "APIWH_PORT=8080"

echo ============================================================
echo   ScanWH API - Pemasangan
echo ============================================================
echo Lokasi instalasi : %TARGET%
echo.

if not exist "%HERE%payload.zip" goto :missing
if not exist "%HERE%node.zip" goto :missing

rem Hentikan instance lama yang berjalan dari folder target.
powershell -NoProfile -ExecutionPolicy Bypass -Command "$t=$env:APIWH_TARGET.TrimEnd('\'); Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($t + '\src\server.js') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }" >nul 2>&1

echo [1/5] Menyalin aplikasi...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; if (-not (Test-Path -LiteralPath $env:APIWH_TARGET)) { New-Item -ItemType Directory -Path $env:APIWH_TARGET -Force | Out-Null }; Expand-Archive -LiteralPath '%HERE%payload.zip' -DestinationPath $env:APIWH_TARGET -Force"
if errorlevel 1 goto :fail

echo [2/5] Memasang Node.js portable...
if exist "%TARGET%\.runtime\node\node.exe" goto :node_ready
if exist "%TARGET%\.runtime\node-tmp" rmdir /s /q "%TARGET%\.runtime\node-tmp"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; Expand-Archive -LiteralPath '%HERE%node.zip' -DestinationPath (Join-Path $env:APIWH_TARGET '.runtime\node-tmp') -Force"
if errorlevel 1 goto :fail
for /d %%D in ("%TARGET%\.runtime\node-tmp\*") do move "%%D" "%TARGET%\.runtime\node" >nul
rmdir /s /q "%TARGET%\.runtime\node-tmp" 2>nul
:node_ready
if not exist "%TARGET%\.runtime\node\node.exe" goto :fail

echo [3/5] Menyiapkan konfigurasi...
if exist "%TARGET%\.env" goto :env_ready
if exist "%TARGET%\.env.default" copy /y "%TARGET%\.env.default" "%TARGET%\.env" >nul
:env_ready
if not exist "%TARGET%\.env" echo [!] .env tidak ditemukan. Salin .env.example menjadi .env lalu jalankan lagi.

for /f "tokens=2 delims==" %%P in ('findstr /b /c:"PORT=" "%TARGET%\.env" 2^>nul') do set "APIWH_PORT=%%P"

echo [4/5] Membuat shortcut dan auto-start...
if defined APIWH_NO_AUTOSTART goto :skip_shortcuts
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ws=New-Object -ComObject WScript.Shell; $t=$env:APIWH_TARGET; $s=$ws.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'ScanWH API.lnk')); $s.TargetPath=(Join-Path $t 'start-api.cmd'); $s.WorkingDirectory=$t; $s.WindowStyle=7; $s.Description='ScanWH API'; $s.Save(); $s2=$ws.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Startup')) 'ScanWH API.lnk')); $s2.TargetPath=(Join-Path $t 'start-api.cmd'); $s2.WorkingDirectory=$t; $s2.WindowStyle=7; $s2.Description='ScanWH API'; $s2.Save()"
if errorlevel 1 echo [!] Gagal membuat shortcut (tidak fatal).
:skip_shortcuts

echo [5/5] Menjalankan API...
if defined APIWH_NO_AUTOSTART goto :done
start "" /min "%TARGET%\start-api.cmd"
powershell -NoProfile -ExecutionPolicy Bypass -Command "for($i=0;$i -lt 30;$i++){ try { $r=Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 ('http://127.0.0.1:' + $env:APIWH_PORT + '/api/health'); if ($r.StatusCode -eq 200) { Write-Host '      API merespons di port' $env:APIWH_PORT; break } } catch {}; Start-Sleep -Milliseconds 800 }"
if not defined APIWH_SILENT start "" "http://127.0.0.1:%APIWH_PORT%/"

:done
echo.
echo ============================================================
echo   Selesai. ScanWH API terpasang di:
echo   %TARGET%
echo.
echo   Buka halaman data : http://127.0.0.1:%APIWH_PORT%/
echo   Log server        : %TARGET%\logs\api.log
echo   Hentikan API      : %TARGET%\stop-api.bat
echo   Uninstall         : %TARGET%\uninstall.bat
echo ============================================================
if not defined APIWH_SILENT pause
exit /b 0

:missing
echo [X] File installer tidak lengkap (payload.zip / node.zip tidak ditemukan).
if not defined APIWH_SILENT pause
exit /b 1

:fail
echo.
echo [X] Pemasangan gagal. Periksa pesan di atas.
if not defined APIWH_SILENT pause
exit /b 1

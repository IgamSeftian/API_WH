@echo off
setlocal EnableExtensions
title Uninstall ScanWH API

set "TARGET=%~dp0"
if "%TARGET:~-1%"=="\" set "TARGET=%TARGET:~0,-1%"
set "APIWH_TARGET=%TARGET%"

echo ============================================================
echo   Uninstall ScanWH API
echo ============================================================
echo Folder: %TARGET%
choice /c YN /n /m "Hapus instalasi ini? [Y/N] "
if errorlevel 2 exit /b 0

powershell -NoProfile -ExecutionPolicy Bypass -Command "$t=$env:APIWH_TARGET.TrimEnd('\'); Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($t + '\src\server.js') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }" >nul 2>&1
powershell -NoProfile -ExecutionPolicy Bypass -Command "@((Join-Path ([Environment]::GetFolderPath('Desktop')) 'ScanWH API.lnk'),(Join-Path ([Environment]::GetFolderPath('Startup')) 'ScanWH API.lnk')) | ForEach-Object { if (Test-Path -LiteralPath $_) { Remove-Item -LiteralPath $_ -Force } }" >nul 2>&1

set "CLEAN=%TEMP%\scanwh_api_cleanup.bat"
> "%CLEAN%" echo @echo off
>> "%CLEAN%" echo timeout /t 2 /nobreak ^>nul
>> "%CLEAN%" echo rmdir /s /q "%TARGET%"
>> "%CLEAN%" echo del /f /q "%%~f0"
start "" /min "%CLEAN%"

echo.
echo Shortcut dihapus, API dihentikan. Folder akan dihapus otomatis.
timeout /t 3 /nobreak >nul

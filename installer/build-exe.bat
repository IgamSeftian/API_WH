@echo off
setlocal EnableExtensions
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0build-exe.ps1" %*
if errorlevel 1 goto :fail
echo.
pause
exit /b 0

:fail
echo.
echo [X] Build gagal.
pause
exit /b 1

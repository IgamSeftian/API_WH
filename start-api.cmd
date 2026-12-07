@echo off
setlocal EnableExtensions
cd /d "%~dp0"

set "NODE_EXE=node"
if exist "%~dp0.runtime\node\node.exe" set "NODE_EXE=%~dp0.runtime\node\node.exe"

if not exist "%~dp0logs" mkdir "%~dp0logs"

echo [%date% %time%] Menjalankan ScanWH API... >> "%~dp0logs\api.log"
"%NODE_EXE%" "%~dp0src\server.js" >> "%~dp0logs\api.log" 2>&1

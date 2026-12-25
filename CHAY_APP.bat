@echo off
setlocal DisableDelayedExpansion
powershell.exe -NoProfile -STA -ExecutionPolicy Bypass -File "%~dp0scripts\start-docker.ps1" %*
set "ver2Result=%ERRORLEVEL%"
if not "%ver2Result%"=="0" pause
exit /b %ver2Result%

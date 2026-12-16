@echo off
setlocal
title MunkyLabs
where node.exe >nul 2>&1
if errorlevel 1 (
  echo MunkyLabs needs Node.js 22.18 or newer. Install Node.js and reopen this launcher.
  goto failed
)
node.exe "%~dp0scripts\studio.mjs" %*
if errorlevel 1 goto failed
exit /b 0
:failed
if "%~1"=="" pause
exit /b 1

@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 18 or later to use the editor. The offline HTML previews need only a browser.
  pause
  exit /b 1
)
node serve.mjs --open
if errorlevel 1 pause

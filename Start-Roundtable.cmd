@echo off
setlocal
cd /d "%~dp0"
set "NODE_BIN=node.exe"
where node.exe >nul 2>nul
if errorlevel 1 set "NODE_BIN=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
"%NODE_BIN%" -e "const [a,b]=process.versions.node.split('.').map(Number); if(a < 20 || (a === 20 && b < 11)) process.exit(1)" >nul 2>nul
if errorlevel 1 (
  echo Node.js 20.11 or newer is required. Please install Node.js and try again.
  pause
  exit /b 1
)
echo Starting Roundtable on this computer. Keep this window open.
echo Press Ctrl+C to stop.
if /i "%~1"=="--no-open" (
  "%NODE_BIN%" server.mjs
) else (
  "%NODE_BIN%" server.mjs --open
)
if errorlevel 1 pause
endlocal

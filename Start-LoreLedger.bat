@echo off
cd /d "%~dp0"
if not exist "node_modules" (
  echo First-time setup: installing LoreLedger dependencies...
  call npm install
)
call npm run build
echo Starting LoreLedger in your browser...
node dist\src\cli\index.js serve
pause

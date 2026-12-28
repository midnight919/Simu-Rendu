@echo off
cd /d "%~dp0"
if not exist "node_modules" (
  echo Installation des dependances...
  call npm install
)

rem Si une instance tourne deja, on ouvre simplement le navigateur
powershell -NoProfile -Command "try { Invoke-WebRequest -Uri 'http://127.0.0.1:5173' -UseBasicParsing -TimeoutSec 2 | Out-Null; exit 0 } catch { exit 1 }"
if %ERRORLEVEL%==0 (
  echo Simu Rendu est deja lance, ouverture du navigateur...
  start "" "http://127.0.0.1:5173"
  exit /b 0
)

echo Lancement de Simu Rendu dans le navigateur...
call npm run dev -- --host 127.0.0.1 --port 5173 --bypass-lock --open
pause

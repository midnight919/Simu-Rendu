@echo off
cd /d "%~dp0"
if exist "Simu Rendu.exe" (
  start "" "%~dp0Simu Rendu.exe"
  exit /b 0
)
if exist "release\SimuRendu-Portable-1.0.0.exe" (
  start "" "%~dp0release\SimuRendu-Portable-1.0.0.exe"
  exit /b 0
)
if not exist "node_modules" (
  echo Installation des dependances...
  call npm install
  if errorlevel 1 goto :eof
)
if not exist "dist\index.html" (
  echo Compilation de l'application...
  call npm run build
  if errorlevel 1 goto :eof
)
echo Lancement de Simu Rendu...
start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0"

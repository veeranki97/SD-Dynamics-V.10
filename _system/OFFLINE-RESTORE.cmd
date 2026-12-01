@echo off
REM Offline restore — run from _system folder. Example:
REM   OFFLINE-RESTORE.cmd 2026-11-27
setlocal
set DATE=%~1
if "%DATE%"=="" set DATE=2026-11-27
cd /d "%~dp0"
if not exist "server.js" (
  echo Put this .cmd inside the _system folder and run it from there.
  pause
  exit /b 1
)
if not exist "data\backups\%DATE%" (
  echo Backup folder data\backups\%DATE% not found.
  dir /b data\backups
  pause
  exit /b 1
)
echo Stopping node...
taskkill /F /IM node.exe >nul 2>&1
timeout /t 2 /nobreak >nul
if exist "data\sd-dynamics.sqlite-shm" del /f /q "data\sd-dynamics.sqlite-shm"
if exist "data\sd-dynamics.sqlite-wal" del /f /q "data\sd-dynamics.sqlite-wal"
echo Copying backup %DATE% ...
REM copy sqlite main file if present
if exist "data\backups\%DATE%\sd-dynamics.sqlite" copy /y "data\backups\%DATE%\sd-dynamics.sqlite" "data\sd-dynamics.sqlite"
REM copy common JSON folders
for %%D in (bills clients profiles expenses purchases receipts recurring workorders purchaseorders journals products templates accounts budgets meta.json master-data.json profile.json) do (
  if exist "data\backups\%DATE%\%%D" (
    if exist "data\%%D\" (
      xcopy /E /Y /I "data\backups\%DATE%\%%D" "data\%%D\" >nul
    ) else if exist "data\backups\%DATE%\%%D\" (
      xcopy /E /Y /I "data\backups\%DATE%\%%D" "data\%%D\" >nul
    ) else (
      copy /y "data\backups\%DATE%\%%D" "data\%%D" >nul
    )
  )
)
if not exist "data\profile.json" if exist "data\backups\%DATE%\profile.json" copy /y "data\backups\%DATE%\profile.json" "data\profile.json"
echo Starting server with SD_SQLITE_REIMPORT=1
set SD_SQLITE_REIMPORT=1
node server.js

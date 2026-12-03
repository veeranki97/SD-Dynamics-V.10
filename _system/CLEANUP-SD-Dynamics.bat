@echo off
setlocal EnableExtensions
REM ============================================================
REM  SD Dynamics — SAFE CLEANUP (does NOT touch data or source)
REM  Run from:  ...\SD-Dynamics-V.10-1.1.0\   OR   repo root
REM  Close the app (Stop Server) before running.
REM ============================================================

cd /d "%~dp0"
echo.
echo Working directory: %CD%
echo.

REM Detect layout: repo root has _system\, or we are already in _system
set "ROOT=%CD%"
if exist "%CD%\_system\server.js" (
  set "SYS=%CD%\_system"
) else if exist "%CD%\server.js" (
  set "SYS=%CD%"
  for %%I in ("%CD%\..") do set "ROOT=%%~fI"
) else (
  echo ERROR: Could not find _system\server.js or server.js
  echo Put this BAT in the folder that contains _system, or inside _system.
  pause
  exit /b 1
)

echo Repo/root: %ROOT%
echo App folder: %SYS%
echo.
echo This will DELETE clutter only. Your data\ folder is NEVER deleted.
echo Press Ctrl+C to cancel, or
pause

echo.
echo [1/6] Nested release-templates copies (duplicate scripts)...
if exist "%SYS%\release-templates\_system-scripts\release-templates" (
  rmdir /s /q "%SYS%\release-templates\_system-scripts\release-templates"
  echo   Removed nested release-templates\_system-scripts\release-templates
) else ( echo   OK — none )

echo [2/6] Scratch / one-off files...
for %%F in (
  "%ROOT%\freegstbill-backup-*.json"
  "%SYS%\EnterpriseCore.gs"
  "%SYS%\PinLockGate-snippet.jsx"
  "%SYS%\patch-mail-routes.mjs"
  "%SYS%\.stackblitzrc.json"
  "%SYS%\legacy"
) do (
  if exist %%F (
    del /f /q %%F 2>nul
    echo   Deleted %%F
  )
)
if exist "%SYS%\scripts\app_jsx_b64" (
  rmdir /s /q "%SYS%\scripts\app_jsx_b64" 2>nul
  echo   Deleted scripts\app_jsx_b64
)
if exist "%SYS%\scripts\restore_App_jsx.py" (
  del /f /q "%SYS%\scripts\restore_App_jsx.py"
  echo   Deleted scripts\restore_App_jsx.py
)

echo [3/6] Empty nested extract folder at repo root...
if exist "%ROOT%\SD-Dynamics-V.10-1.1.0" (
  dir /b "%ROOT%\SD-Dynamics-V.10-1.1.0" 2>nul | findstr /r "." >nul
  if errorlevel 1 (
    rmdir "%ROOT%\SD-Dynamics-V.10-1.1.0" 2>nul
    echo   Removed empty SD-Dynamics-V.10-1.1.0
  ) else (
    echo   SKIP nested SD-Dynamics-V.10-1.1.0 — not empty ^(check manually^)
  )
)

echo [4/6] Logs and editor junk...
del /f /q "%SYS%\*.log" 2>nul
del /f /q "%SYS%\data\errors.log" 2>nul
del /f /q "%SYS%\data\port.txt" 2>nul
if exist "%SYS%\.vs" rmdir /s /q "%SYS%\.vs"
if exist "%ROOT%\.vs" rmdir /s /q "%ROOT%\.vs"
echo   Logs / .vs cleaned if present

echo [5/6] Optional: old PDF trash ^(does not touch invoices database^)
REM Uncomment next 2 lines if you want to clear Saved Invoices copies:
REM if exist "%SYS%\Saved Invoices" rmdir /s /q "%SYS%\Saved Invoices"
REM if exist "%SYS%\Trash" rmdir /s /q "%SYS%\Trash"

echo [6/6] DONE — data\ was not touched.
echo.
echo KEEP using one folder only. Typical path:
echo   ...\SD-Dynamics-V.10-1.1.0\_system\
echo.
echo To free more space later ^(rebuild required^):
echo   rmdir /s /q node_modules
echo   rmdir /s /q dist
echo   npm install
echo   npm run build
echo.
pause

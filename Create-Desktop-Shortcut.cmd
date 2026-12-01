@echo off
REM Creates a Desktop icon that opens SD Dynamics - WINDOWS.hta
setlocal
set ROOT=%~dp0
if not exist "%ROOT%SD Dynamics - WINDOWS.hta" (
  echo Place this file next to "SD Dynamics - WINDOWS.hta" and run it again.
  pause
  exit /b 1
)
set HTA=%ROOT%SD Dynamics - WINDOWS.hta
set ICO=%ROOT%_system\app-icon.ico
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$w=New-Object -ComObject WScript.Shell; $d=[Environment]::GetFolderPath('Desktop'); $s=$w.CreateShortcut((Join-Path $d 'SD Dynamics.lnk')); $s.TargetPath='%~dp0SD Dynamics - WINDOWS.hta'; $s.WorkingDirectory='%~dp0'; if (Test-Path '%~dp0_system\app-icon.ico') { $s.IconLocation='%~dp0_system\app-icon.ico' }; $s.Description='SD Dynamics ERP'; $s.Save(); Write-Host 'Desktop shortcut created: SD Dynamics.lnk'"
echo.
echo Done. Use the Desktop icon "SD Dynamics" to open the app.
pause

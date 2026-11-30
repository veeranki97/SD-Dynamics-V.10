# OFFLINE restore - do NOT use the UI Restore button while server is running.
# Run from:  ...\SD-Dynamics-V.10-1.1.0\_system
# Usage:
#   powershell -NoProfile -ExecutionPolicy Bypass -File .\OFFLINE-RESTORE.ps1
#   powershell -NoProfile -ExecutionPolicy Bypass -File .\OFFLINE-RESTORE.ps1 -Date 2026-11-27

param(
  [string]$Date = "2026-11-27"
)

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
if (-not $root) { $root = (Get-Location).Path }
if (-not (Test-Path (Join-Path $root "server.js"))) {
  $root = (Get-Location).Path
}
$data = Join-Path $root "data"
$bak  = Join-Path $data ("backups\" + $Date)

Write-Host "=== OFFLINE RESTORE from $bak ==="

if (-not (Test-Path $bak)) {
  Write-Host "Backup folder not found. Available:"
  $bakRoot = Join-Path $data "backups"
  if (Test-Path $bakRoot) {
    Get-ChildItem $bakRoot -Directory | ForEach-Object { Write-Host ("  " + $_.Name) }
  } else {
    Write-Host "  (no data\backups folder)"
  }
  exit 1
}

Write-Host "Stopping node (OK if not running)..."
# Must not stop the script when node is already stopped
$ErrorActionPreference = "Continue"
cmd /c "taskkill /F /IM node.exe >nul 2>&1"
$ErrorActionPreference = "Stop"
Start-Sleep -Seconds 2

# Remove live SQLite lock files
foreach ($f in @("sd-dynamics.sqlite-shm", "sd-dynamics.sqlite-wal")) {
  $p = Join-Path $data $f
  if (Test-Path $p) {
    try {
      Remove-Item $p -Force
      Write-Host "Removed $f"
    } catch {
      Write-Host "Could not remove $f : $_"
    }
  }
}

# Snapshot current data (safety)
$snapName = "pre-offline-" + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$snap = Join-Path $data $snapName
Write-Host "Snapshot current data -> $snap"
New-Item -ItemType Directory -Path $snap -Force | Out-Null
Get-ChildItem $data -Force | Where-Object {
  ($_.Name -ne "backups") -and ($_.Name -ne "port.txt") -and ($_.Name -ne "errors.log") -and ($_.Name -notlike "pre-*")
} | ForEach-Object {
  Copy-Item $_.FullName (Join-Path $snap $_.Name) -Recurse -Force -ErrorAction SilentlyContinue
}

# Copy backup contents into data
Write-Host "Copying backup files..."
Get-ChildItem $bak -Force | ForEach-Object {
  $name = $_.Name
  if ($name -match 'sqlite-(shm|wal)$') {
    Write-Host "  skip $name"
    return
  }
  if (($name -eq "backups") -or ($name -eq "port.txt") -or ($name -eq "errors.log")) {
    return
  }
  $dest = Join-Path $data $name
  if ($_.PSIsContainer) {
    if (Test-Path $dest) {
      Remove-Item $dest -Recurse -Force -ErrorAction SilentlyContinue
    }
    Copy-Item $_.FullName $dest -Recurse -Force
    Write-Host "  dir  $name"
  } else {
    Copy-Item $_.FullName $dest -Force
    Write-Host "  file $name"
  }
}

# Ensure profile.json exists
$prof = Join-Path $data "profile.json"
if (-not (Test-Path $prof)) {
  $fromBak = Join-Path $bak "profile.json"
  if (Test-Path $fromBak) {
    Copy-Item $fromBak $prof -Force
    Write-Host "Restored profile.json from backup root"
  } else {
    $profilesDir = Join-Path $data "profiles"
    $any = $null
    if (Test-Path $profilesDir) {
      $any = Get-ChildItem $profilesDir -Filter *.json -ErrorAction SilentlyContinue | Select-Object -First 1
    }
    if ($any) {
      Copy-Item $any.FullName $prof -Force
      Write-Host ("Created profile.json from " + $any.Name)
    } else {
      Write-Host "WARNING: no profile.json - set company in Settings after start"
    }
  }
}

Write-Host ""
Write-Host "Restore copy done."
Write-Host "Starting server once with SD_SQLITE_REIMPORT=1 ..."
Write-Host "Watch for: [sqlite] Primary store ready (migrated N)"
Write-Host "Then Ctrl+C and start via HTA as usual."
Write-Host ""

$env:SD_SQLITE_REIMPORT = "1"
Set-Location $root
node server.js

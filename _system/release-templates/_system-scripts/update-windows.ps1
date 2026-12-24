# SD Dynamics - Windows 1-Click GitHub Release Updater
# Pulls the latest release ZIP from veeranki97/SD-Dynamics-V.10,
# backs up data/, applies code + pre-built dist/ safely, keeps data/ 100% untouched,
# and automatically restarts SD-Dynamics.exe.

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try { $Host.UI.RawUI.WindowTitle = 'SD Dynamics - Updater' } catch {}

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
if ((Split-Path -Leaf $ScriptDir) -eq '_system-scripts') {
  $SystemDir = Split-Path -Parent $ScriptDir
} else {
  $SystemDir = $ScriptDir
}
$RootDir = Split-Path -Parent $SystemDir

Write-Host ''
Write-Host '  ============================================================'
Write-Host '   SD Dynamics - Auto Updater (GitHub Releases)'
Write-Host '  ============================================================'
Write-Host "  App folder: $SystemDir"
Write-Host ''

# --- Step 1: Safety backup of data/ BEFORE anything ---
$dataDir = Join-Path $SystemDir 'data'
if (Test-Path $dataDir) {
  $backupsHome = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'SDDynamics Backups'
  if (-not (Test-Path $backupsHome)) { New-Item -ItemType Directory -Path $backupsHome | Out-Null }
  $stamp = Get-Date -Format 'yyyy-MM-dd_HH-mm-ss'
  $preUpdateBackup = Join-Path $backupsHome "pre-update-$stamp.zip"
  Write-Host "  [1/5] Backing up data to: $preUpdateBackup"
  try {
    Compress-Archive -Path "$dataDir\*" -DestinationPath $preUpdateBackup -Force -ErrorAction Stop
  } catch {
    Write-Host "  Note: Backup warning ($($_.Exception.Message)) - continuing safely (data/ is never deleted)." -ForegroundColor Yellow
  }
}

# --- Step 2: Check latest GitHub Release ---
Write-Host '  [2/5] Checking latest release from GitHub...'
try {
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  $api = Invoke-RestMethod -Uri 'https://api.github.com/repos/veeranki97/SD-Dynamics-V.10/releases/latest' -Headers @{ 'User-Agent' = 'SDDynamics-Updater' } -TimeoutSec 15
  $tag = $api.tag_name
  $zipAsset = $api.assets | Where-Object { $_.name -like '*update*.zip' -or $_.name -like '*.zip' } | Select-Object -First 1
  if (-not $zipAsset) {
    Write-Host "  ERROR: Release $tag has no .zip update asset uploaded yet." -ForegroundColor Red
    Write-Host '  Upload SD-Dynamics-vX.X.X-update.zip to the GitHub Release and try again.' -ForegroundColor Yellow
    Start-Sleep -Seconds 6
    exit 1
  }
  $zipUrl = $zipAsset.browser_download_url
  Write-Host "  Found release $tag ($($zipAsset.name))" -ForegroundColor Cyan
} catch {
  Write-Host "  ERROR: Could not reach GitHub: $($_.Exception.Message)" -ForegroundColor Red
  Start-Sleep -Seconds 6
  exit 1
}

# --- Step 3: Download + extract to staging ---
$tmp = Join-Path $env:TEMP "sddynamics-update-$([Guid]::NewGuid().ToString('N').Substring(0,8))"
New-Item -ItemType Directory -Path $tmp | Out-Null
$zipPath = Join-Path $tmp 'update.zip'
Write-Host '  [3/5] Downloading update package...'
Invoke-WebRequest -Uri $zipUrl -OutFile $zipPath -UseBasicParsing
Write-Host '        Extracting...'
Expand-Archive -Path $zipPath -DestinationPath $tmp -Force

# Detect ZIP layout cleanly
if (Test-Path (Join-Path $tmp '_system\server.js')) {
  $sourceRoot = $tmp
  $newSystem  = Join-Path $tmp '_system'
} elseif (Test-Path (Join-Path $tmp 'server.js')) {
  $sourceRoot = $tmp
  $newSystem  = $tmp
} else {
  $topDirs = @(Get-ChildItem -Path $tmp -Directory)
  $found = $null
  foreach ($d in $topDirs) {
    if (Test-Path (Join-Path $d.FullName '_system\server.js')) {
      $sourceRoot = $d.FullName
      $newSystem  = Join-Path $d.FullName '_system'
      $found = $true
      break
    } elseif (Test-Path (Join-Path $d.FullName 'server.js')) {
      $sourceRoot = $d.FullName
      $newSystem  = $d.FullName
      $found = $true
      break
    }
  }
  if (-not $found) {
    Write-Host '  ERROR: Update ZIP does not contain server.js / dist.' -ForegroundColor Red
    Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 6
    exit 1
  }
}

# Check if dependencies changed before stopping server
$oldDeps = ''
$newDeps = ''
try {
  $oldPkg = Get-Content (Join-Path $SystemDir 'package.json') -Raw | ConvertFrom-Json
  $oldDeps = ($oldPkg.dependencies | ConvertTo-Json -Compress)
} catch {}
try {
  $newPkg = Get-Content (Join-Path $newSystem 'package.json') -Raw | ConvertFrom-Json
  $newDeps = ($newPkg.dependencies | ConvertTo-Json -Compress)
} catch {}
$depsChanged = ($oldDeps -ne '' -and $newDeps -ne '' -and $oldDeps -ne $newDeps)

# --- Step 4: Stop running SD Dynamics server.js & tray launcher cleanly ---
Write-Host '  [4/5] Stopping running server & applying files (data/ untouched)...'
try {
  $sysNorm = [IO.Path]::GetFullPath($SystemDir).TrimEnd('\').ToLowerInvariant()
  $exeNorm = [IO.Path]::GetFullPath((Join-Path $RootDir 'SD-Dynamics.exe')).ToLowerInvariant()
  # Stop tray launcher matching THIS install folder so SD-Dynamics.exe can be updated cleanly
  $trayProcs = Get-CimInstance Win32_Process -Filter "Name='SD-Dynamics.exe'" -ErrorAction SilentlyContinue
  foreach ($tp in $trayProcs) {
    $tpPath = ''
    try { if ($tp.ExecutablePath) { $tpPath = [IO.Path]::GetFullPath($tp.ExecutablePath).ToLowerInvariant() } } catch {}
    if (-not $tpPath -or $tpPath -eq $exeNorm) {
      Stop-Process -Id $tp.ProcessId -Force -ErrorAction SilentlyContinue
    }
  }
  # Stop ONLY node.exe serving THIS SD Dynamics install (never unrelated apps like Free GST Billing)
  $procs = Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue
  foreach ($p in $procs) {
    $cmd = [string]$p.CommandLine
    $cmdLower = $cmd.ToLowerInvariant()
    if ($cmdLower -match 'server\.js' -and ($cmdLower.Contains($sysNorm) -or $cmdLower.Contains('sd dynamics') -or $cmdLower.Contains('sd-dynamics'))) {
      Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
    }
  }
  # Close any old Edge/Chrome --app window pointing at THIS app's port so restart doesn't leave a duplicate stale window open
  $portFile = Join-Path $SystemDir 'data\port.txt'
  if (Test-Path $portFile) {
    $appPort = (Get-Content $portFile -Raw).Trim()
    if ($appPort -match '^\d+$') {
      $urlNeedle = "127.0.0.1:$appPort"
      $browserProcs = Get-CimInstance Win32_Process -Filter "Name='msedge.exe' OR Name='chrome.exe'" -ErrorAction SilentlyContinue
      foreach ($bp in $browserProcs) {
        $bcmd = [string]$bp.CommandLine
        if ($bcmd -match '--app=' -and $bcmd.Contains($urlNeedle)) {
          Stop-Process -Id $bp.ProcessId -Force -ErrorAction SilentlyContinue
        }
      }
      # Also close any merged Edge/Chrome window whose title belongs to SD Dynamics
      Get-Process -Name msedge,chrome -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -like '*SD Dynamics*' } | ForEach-Object {
        try { $_.CloseMainWindow() | Out-Null } catch {}
      }
    }
  }
} catch {}
Start-Sleep -Seconds 1

# Refresh root launcher files safely (only overwrite SD-Dynamics.exe if not locked)
Get-ChildItem -Path $sourceRoot -File | Where-Object { $_.Name -match '^(SD-Dynamics\.exe|SD Dynamics - WINDOWS\.hta)$' } | ForEach-Object {
  try {
    Copy-Item -Path $_.FullName -Destination (Join-Path $RootDir $_.Name) -Force -ErrorAction Stop
  } catch {
    Write-Host "  Note: Could not replace $($_.Name) (in use) - continuing safely." -ForegroundColor Yellow
  }
}

# Copy updated files EXCEPT data/ and node_modules/
Get-ChildItem -Path $newSystem -Force | Where-Object { $_.Name -ne 'data' -and $_.Name -ne 'node_modules' } | ForEach-Object {
  $dest = Join-Path $SystemDir $_.Name
  if ($_.PSIsContainer) {
    if (Test-Path $dest) { Remove-Item $dest -Recurse -Force -ErrorAction SilentlyContinue }
    Copy-Item -Path $_.FullName -Destination $dest -Recurse -Force
  } else {
    Copy-Item -Path $_.FullName -Destination $dest -Force
  }
}

# Only run npm install if dependencies actually changed
if ($depsChanged) {
  Write-Host '  Installing new dependencies (package.json changed)...'
  Push-Location $SystemDir
  npm install --omit=dev --no-audit --no-fund --loglevel=error
  Pop-Location
}

# Cleanup staging
Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue

Write-Host ''
Write-Host "  [5/5] [OK] Updated cleanly to $tag!" -ForegroundColor Green
Write-Host '  Restarting SD Dynamics...'
Start-Sleep -Seconds 1

$launcherExe = Join-Path $RootDir 'SD-Dynamics.exe'
if (Test-Path $launcherExe) {
  Start-Process -FilePath $launcherExe -WorkingDirectory $RootDir
} else {
  Write-Host '  Open SD Dynamics from your Desktop icon.'
  Start-Sleep -Seconds 4
}

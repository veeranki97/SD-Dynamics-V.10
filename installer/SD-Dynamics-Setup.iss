; Inno Setup 6 script to build SD-Dynamics-Windows-Setup.exe
; Matches the lightweight local Node.js + Express architecture (no Electron bloat!).
; Build steps:
;   1. Install Inno Setup 6: https://jrsoftware.org/isdl.php (or: winget install JRSoftware.InnoSetup)
;   2. Build frontend:       cd _system && npm run build
;   3. Compile installer:    "C:\Program Files (x86)\Inno Setup 6\ISCC.exe" installer\SD-Dynamics-Setup.iss

#define MyAppName "SD Dynamics"
#define MyAppVersion "2.5.15"
#define MyAppPublisher "SD Dynamics"
#define MyAppLauncher "SD-Dynamics.exe"

[Setup]
AppId={{8F9B3C2A-6D4E-4C1B-9A2D-5E7F8A1C3B20}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={localappdata}\Programs\{#MyAppName}
DefaultGroupName={#MyAppName}
PrivilegesRequired=lowest
OutputDir=dist-exe
OutputBaseFilename=SD-Dynamics-Windows-Setup-{#MyAppVersion}
SetupIconFile=..\_system\app-icon.ico
UninstallDisplayIcon={app}\_system\app-icon.ico
Compression=lzma2/fast
SolidCompression=no
WizardStyle=modern
DisableProgramGroupPage=yes

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a &desktop shortcut"; GroupDescription: "Additional icons:"

[Files]
; App launcher & core files (excludes live user data so upgrades NEVER overwrite accounting data!)
Source: "SD-Dynamics.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\SD Dynamics - WINDOWS.hta"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\_system\server.js"; DestDir: "{app}\_system"; Flags: ignoreversion
Source: "..\_system\app-icon.ico"; DestDir: "{app}\_system"; Flags: ignoreversion
Source: "..\_system\package.json"; DestDir: "{app}\_system"; Flags: ignoreversion
Source: "..\_system\dist\*"; DestDir: "{app}\_system\dist"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\_system\src\db\*"; DestDir: "{app}\_system\src\db"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\_system\src\middleware\*"; DestDir: "{app}\_system\src\middleware"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\_system\src\utils.js"; DestDir: "{app}\_system\src"; Flags: ignoreversion
Source: "..\_system\src\mailRoutes.js"; DestDir: "{app}\_system\src"; Flags: ignoreversion
Source: "..\_system\src\utils\*"; DestDir: "{app}\_system\src\utils"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\_system\release-templates\_system-scripts\*-windows.ps1"; DestDir: "{app}\_system\_system-scripts"; Flags: ignoreversion
#if FileExists("..\_system\portable-node\node.exe")
Source: "..\_system\portable-node\node.exe"; DestDir: "{app}\node"; Flags: ignoreversion
#endif
Source: "..\_system\node_modules\*"; DestDir: "{app}\_system\node_modules"; Flags: ignoreversion recursesubdirs createallsubdirs; Excludes: "tesseract.js*,tesseract.js-core*,lucide-react*,jspdf*,html2canvas*,@img*,playwright*,@esbuild*,esbuild*,@babel*,workbox-*,react*,xlsx*,zod*,chart.js*,codepage*,sharp*,vite*,@vitejs*,eslint*,@eslint*,rollup*,@rollup*,@types*,globals*,*.map,*.d.ts"

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppLauncher}"; IconFilename: "{app}\_system\app-icon.ico"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppLauncher}"; IconFilename: "{app}\_system\app-icon.ico"; Tasks: desktopicon

[Run]
Filename: "{app}\{#MyAppLauncher}"; Description: "Launch {#MyAppName}"; Flags: nowait postinstall skipifsilent

[Code]
function IsNodeInstalled(): Boolean;
var
  ResultCode: Integer;
begin
  Result :=
    FileExists(ExpandConstant('{pf}\nodejs\node.exe')) or
    FileExists(ExpandConstant('{pf32}\nodejs\node.exe')) or
    FileExists(ExpandConstant('{localappdata}\Programs\nodejs\node.exe')) or
    (Exec(ExpandConstant('{cmd}'), '/C where node >nul 2>&1', '', SW_HIDE, ewWaitUntilTerminated, ResultCode) and (ResultCode = 0));
end;

function InitializeSetup(): Boolean;
var
  ErrCode: Integer;
begin
  Result := True;
#if FileExists("..\_system\portable-node\node.exe")
  // Portable Node is bundled inside this Setup — no system Node.js required!
  Exit;
#endif
  if not IsNodeInstalled() then
  begin
    if MsgBox(
      'Node.js (LTS) was not detected on this computer.' + #13#10 + #13#10 +
      'SD Dynamics requires Node.js LTS to run its local offline server.' + #13#10 +
      'Click YES to open the official Node.js download page (https://nodejs.org/) now, or NO to finish installing SD Dynamics first.',
      mbConfirmation, MB_YESNO) = IDYES then
    begin
      ShellExec('open', 'https://nodejs.org/', '', '', SW_SHOWNORMAL, ewNoWait, ErrCode);
    end;
  end;
end;

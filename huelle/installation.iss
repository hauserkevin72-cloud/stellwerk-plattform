; Installationsdatei für Windows (Inno Setup). Installiert nur für den angemeldeten Benutzer, ohne Administratorrechte.
; Aufruf: iscc /DVersion=0.4.0 huelle\installation.iss
[Setup]
AppId={{6D0D6C1E-3E0B-4E55-9B7C-5F0E2B7A41C9}
AppName=Stellbezirk
AppVersion={#Version}
AppPublisher=Stellbezirk
DefaultDirName={localappdata}\Programs\Stellbezirk
DefaultGroupName=Stellbezirk
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
OutputDir=..\paket
OutputBaseFilename=Stellbezirk-Setup
SetupIconFile=icons\icon.ico
UninstallDisplayIcon={app}\stellwerk.exe
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes

[Languages]
Name: "de"; MessagesFile: "compiler:Languages\German.isl"

[Tasks]
Name: "desktop"; Description: "{cm:CreateDesktopIcon}"; Flags: unchecked

[InstallDelete]
Type: filesandordirs; Name: "{app}\server"

[Files]
Source: "..\paket\Stellwerk\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion

[Icons]
Name: "{group}\Stellbezirk"; Filename: "{app}\stellwerk.exe"
Name: "{autodesktop}\Stellbezirk"; Filename: "{app}\stellwerk.exe"; Tasks: desktop

[Run]
Filename: "{app}\stellwerk.exe"; Description: "{cm:LaunchProgram,Stellbezirk}"; Flags: nowait postinstall skipifsilent

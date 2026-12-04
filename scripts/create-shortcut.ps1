param(
  [switch]$IncludeStartMenu
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$MainJs = Join-Path $ProjectRoot 'dist\electron\main.js'
$LauncherJs = Join-Path $ProjectRoot 'dist\electron\launcher.js'
$RuntimeElectronExe = Join-Path $ProjectRoot 'runtime\electron\electron.exe'
$DevElectronExe = Join-Path $ProjectRoot 'node_modules\electron\dist\electron.exe'
$ElectronExe = if (Test-Path $RuntimeElectronExe) { $RuntimeElectronExe } elseif (Test-Path $DevElectronExe) { $DevElectronExe } else { $null }

if (-not (Test-Path $MainJs)) {
  Write-Warning "Overlay not built yet at $MainJs. Run 'npm run build' before using the shortcut."
}

$ConfigDir = Join-Path $env:USERPROFILE '.agy-splash'
$ConfigPath = Join-Path $ConfigDir 'config.json'
if (-not (Test-Path $ConfigDir)) {
  New-Item -ItemType Directory -Path $ConfigDir -Force | Out-Null
}

$VbsPath = Join-Path $ConfigDir 'launch-antigravity.vbs'
if ($ElectronExe -and (Test-Path $MainJs)) {
  $VbsContent = @"
Set shell = CreateObject("WScript.Shell")
shell.CurrentDirectory = "$ProjectRoot"
shell.Run """$ElectronExe"" ""$MainJs"" --launch-agy", 1, False
"@
} else {
  $NodeCmd = Get-Command node -ErrorAction SilentlyContinue
  if (-not $NodeCmd) {
    throw 'Neither Electron runtime nor Node.js executable was found.'
  }
  $NodeExe = $NodeCmd.Source
  $VbsContent = @"
Set shell = CreateObject("WScript.Shell")
shell.CurrentDirectory = "$ProjectRoot"
shell.Run """$NodeExe"" ""$LauncherJs""", 0, False
"@
}
[System.IO.File]::WriteAllText($VbsPath, $VbsContent, [System.Text.UTF8Encoding]::new($false))

function Resolve-AntigravityExe {
  if (Test-Path $ConfigPath) {
    try {
      $cfg = Get-Content -Path $ConfigPath -Raw -Encoding UTF8 | ConvertFrom-Json
      if ($cfg.antigravityExePath -and (Test-Path $cfg.antigravityExePath)) {
        return $cfg.antigravityExePath
      }
    } catch {
      # Ignore invalid config JSON
    }
  }

  $candidates = @(
    (Join-Path $env:LOCALAPPDATA 'Programs\antigravity\Antigravity.exe'),
    (Join-Path $env:LOCALAPPDATA 'Programs\Antigravity\Antigravity.exe'),
    (Join-Path $env:LOCALAPPDATA 'Antigravity\Antigravity.exe'),
    (Join-Path $env:ProgramFiles 'Antigravity\Antigravity.exe')
  )
  foreach ($candidate in $candidates) {
    if ($candidate -and (Test-Path $candidate)) {
      return $candidate
    }
  }
  return $null
}

$IconExe = Resolve-AntigravityExe
$WshShell = New-Object -ComObject WScript.Shell

function New-SplashShortcut([string]$ShortcutPath) {
  $dir = Split-Path -Parent $ShortcutPath
  if (-not (Test-Path $dir)) {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
  }
  $shortcut = $WshShell.CreateShortcut($ShortcutPath)
  $shortcut.TargetPath = "$env:SystemRoot\System32\wscript.exe"
  $shortcut.Arguments = "//B //Nologo `"$VbsPath`""
  $shortcut.WorkingDirectory = $ProjectRoot
  $shortcut.Description = 'Launch Antigravity with animated splash screen'
  if ($IconExe) {
    $shortcut.IconLocation = "$IconExe,0"
  }
  $shortcut.Save()
}

$DesktopDir = [Environment]::GetFolderPath('Desktop')
$DesktopShortcut = Join-Path $DesktopDir 'Antigravity (Splash).lnk'
New-SplashShortcut -ShortcutPath $DesktopShortcut

$created = @($DesktopShortcut)

if ($IncludeStartMenu) {
  $StartMenuDir = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
  $StartMenuShortcut = Join-Path $StartMenuDir 'Antigravity (Splash).lnk'
  New-SplashShortcut -ShortcutPath $StartMenuShortcut
  $created += $StartMenuShortcut
}

Write-Output (@{
  success = $true
  vbsPath = $VbsPath
  iconExe = $IconExe
  shortcuts = $created
} | ConvertTo-Json -Compress)

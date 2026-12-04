param(
  [switch]$RemoveConfig
)

$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$PluginDestDir = Join-Path $env:USERPROFILE '.gemini\config\plugins\agy-splash'
$DesktopShortcut = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Antigravity (Splash).lnk'
$ConfigDir = Join-Path $env:USERPROFILE '.agy-splash'

Write-Host '=== AGY Splash Uninstaller ===' -ForegroundColor Cyan

$watcherScript = Join-Path $ProjectRoot 'scripts\manage-watcher.ps1'
if (Test-Path $watcherScript) {
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $watcherScript -Action disable | Out-Null
  Write-Host '[OK] Stopped background watcher and removed startup entry.' -ForegroundColor Green
}

if (Test-Path $DesktopShortcut) {
  Remove-Item -Path $DesktopShortcut -Force
  Write-Host '[OK] Removed desktop shortcut.' -ForegroundColor Green
}

if (Test-Path $PluginDestDir) {
  Remove-Item -Path $PluginDestDir -Recurse -Force
  Write-Host '[OK] Removed AGY plugin directory.' -ForegroundColor Green
}

if ($RemoveConfig -and (Test-Path $ConfigDir)) {
  Remove-Item -Path $ConfigDir -Recurse -Force
  Write-Host '[OK] Removed ~/.agy-splash configuration directory.' -ForegroundColor Green
} else {
  Write-Host '[INFO] User configuration preserved at ~/.agy-splash/config.json' -ForegroundColor Gray
}

Write-Host 'Uninstall complete.' -ForegroundColor Cyan

param(
  [switch]$EnableWatcher,
  [switch]$CreateShortcut,
  [switch]$Silent
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$PluginSrcDir = Join-Path $ProjectRoot 'plugin-template'
$PluginDestDir = Join-Path $env:USERPROFILE '.gemini\config\plugins\agy-splash'

Write-Host '=== AGY Splash Portable Installer ===' -ForegroundColor Cyan
Write-Host "Source: $ProjectRoot"
Write-Host "Plugin: $PluginDestDir"

New-Item -ItemType Directory -Path $PluginDestDir -Force | Out-Null

if (Test-Path $PluginSrcDir) {
  Copy-Item -Path (Join-Path $PluginSrcDir '*') -Destination $PluginDestDir -Recurse -Force
}

$distMcpServer = Join-Path $ProjectRoot 'dist\mcp\server.js'
$distMcpStudio = Join-Path $ProjectRoot 'dist\mcp\studio.html'
if (-not (Test-Path $distMcpServer) -or -not (Test-Path $distMcpStudio)) {
  throw 'Missing built dist/mcp artifacts.'
}

New-Item -ItemType Directory -Path (Join-Path $PluginDestDir 'dist\mcp') -Force | Out-Null
Copy-Item -Path $distMcpServer -Destination (Join-Path $PluginDestDir 'dist\mcp\server.js') -Force
Copy-Item -Path $distMcpStudio -Destination (Join-Path $PluginDestDir 'dist\mcp\studio.html') -Force
Copy-Item -Path $distMcpServer -Destination (Join-Path $PluginDestDir 'dist\server.js') -Force
Copy-Item -Path $distMcpStudio -Destination (Join-Path $PluginDestDir 'dist\studio.html') -Force

$meta = [ordered]@{
  name = 'agy-splash'
  projectRoot = $ProjectRoot
  launcherPath = (Join-Path $ProjectRoot 'dist\electron\launcher.js')
  watcherPath = (Join-Path $ProjectRoot 'dist\electron\watcher.js')
  createShortcutScript = (Join-Path $ProjectRoot 'scripts\create-shortcut.ps1')
  manageWatcherScript = (Join-Path $ProjectRoot 'scripts\manage-watcher.ps1')
  installedAt = ([DateTime]::UtcNow.ToString('o'))
}
$metaJson = ($meta | ConvertTo-Json -Depth 5) + "`n"
[System.IO.File]::WriteAllText(
  (Join-Path $PluginDestDir 'plugin-meta.json'),
  $metaJson,
  [System.Text.UTF8Encoding]::new($false)
)

Write-Host '[OK] Installed AGY Splash plugin.' -ForegroundColor Green

$doWatcher = $EnableWatcher.IsPresent
$doShortcut = $CreateShortcut.IsPresent

if (-not $Silent) {
  if (-not $doWatcher) {
    $ans = Read-Host 'Enable background cold-start watcher (auto-play when clicking official Antigravity icon)? [Y/n]'
    if ([string]::IsNullOrWhiteSpace($ans) -or $ans -match '^[Yy]') {
      $doWatcher = $true
    }
  }
  if (-not $doShortcut) {
    $ans2 = Read-Host 'Create desktop shortcut "Antigravity (Splash)"? [y/N]'
    if ($ans2 -match '^[Yy]') {
      $doShortcut = $true
    }
  }
}

if ($doWatcher) {
  Write-Host 'Enabling background watcher...' -ForegroundColor Yellow
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $ProjectRoot 'scripts\manage-watcher.ps1') -Action enable
  Write-Host '[OK] Background watcher enabled.' -ForegroundColor Green
}

if ($doShortcut) {
  Write-Host 'Creating desktop shortcut...' -ForegroundColor Yellow
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $ProjectRoot 'scripts\create-shortcut.ps1')
  Write-Host '[OK] Desktop shortcut created.' -ForegroundColor Green
}

Write-Host ''
Write-Host 'Done! Restart Antigravity to use AGY Splash Studio & startup animation.' -ForegroundColor Cyan

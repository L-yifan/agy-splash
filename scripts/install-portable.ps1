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

# ---------------------------------------------------------------------------
# Graphics self-test
#
# Some security suites deny creation of Electron's GPU subprocess for executables
# installed under AppData. Chromium then aborts with
# "GPU process isn't usable. Goodbye." before any window exists — the watcher dies
# unnoticed and the splash silently never appears. Probing up front and falling
# back to software rendering keeps the app working instead of failing invisibly.
# ---------------------------------------------------------------------------
$ConfigDir = Join-Path $env:USERPROFILE '.agy-splash'
$ConfigPath = Join-Path $ConfigDir 'config.json'
$MainJs = Join-Path $ProjectRoot 'dist\electron\main.js'
$RuntimeExe = Join-Path $ProjectRoot 'runtime\electron\electron.exe'
$DevExe = Join-Path $ProjectRoot 'node_modules\electron\dist\electron.exe'
$ProbeExe = if (Test-Path $RuntimeExe) { $RuntimeExe } elseif (Test-Path $DevExe) { $DevExe } else { $null }

function Set-ConfigValue([string]$Name, $Value) {
  if (-not (Test-Path $ConfigDir)) {
    New-Item -ItemType Directory -Path $ConfigDir -Force | Out-Null
  }
  $data = @{}
  if (Test-Path $ConfigPath) {
    try {
      $parsed = Get-Content -Path $ConfigPath -Raw -Encoding UTF8 | ConvertFrom-Json
      if ($parsed) {
        foreach ($prop in $parsed.PSObject.Properties) {
          $data[$prop.Name] = $prop.Value
        }
      }
    } catch {
      $data = @{}
    }
  }
  $data[$Name] = $Value
  $json = ($data | ConvertTo-Json -Depth 10) + "`n"
  [System.IO.File]::WriteAllText($ConfigPath, $json, [System.Text.UTF8Encoding]::new($false))
}

function Get-ConfigSoftwareRendering {
  if (-not (Test-Path $ConfigPath)) { return $false }
  try {
    $parsed = Get-Content -Path $ConfigPath -Raw -Encoding UTF8 | ConvertFrom-Json
    return ($parsed.softwareRendering -eq $true)
  } catch {
    return $false
  }
}

function Invoke-GraphicsSelfTest([bool]$Software) {
  if (-not $ProbeExe -or -not (Test-Path $MainJs)) { return $null }

  $argList = @("`"$MainJs`"", '--selftest')
  if ($Software) { $argList += '--software-render' }

  $outFile = Join-Path $env:TEMP ("agy-selftest-" + [Guid]::NewGuid().ToString('N') + ".json")
  $errFile = "$outFile.err"

  # electron.exe is a winexe: PowerShell's `&` does NOT wait for GUI-subsystem
  # processes, so output/exit code would never be observed. Start-Process -Wait
  # is required. Also strip Node-mode variables some IDE terminals export —
  # with ELECTRON_RUN_AS_NODE set, electron.exe behaves as plain Node and cannot
  # load its own `electron` module.
  $prevRunAsNode = [Environment]::GetEnvironmentVariable('ELECTRON_RUN_AS_NODE')
  $prevNodeOptions = [Environment]::GetEnvironmentVariable('NODE_OPTIONS')
  [Environment]::SetEnvironmentVariable('ELECTRON_RUN_AS_NODE', $null)
  [Environment]::SetEnvironmentVariable('NODE_OPTIONS', $null)

  $exitCode = -1
  try {
    $proc = Start-Process -FilePath $ProbeExe -ArgumentList $argList `
      -WorkingDirectory $ProjectRoot -RedirectStandardOutput $outFile `
      -RedirectStandardError $errFile -NoNewWindow -Wait -PassThru
    $exitCode = $proc.ExitCode
  } catch {
    $exitCode = -1
  } finally {
    [Environment]::SetEnvironmentVariable('ELECTRON_RUN_AS_NODE', $prevRunAsNode)
    [Environment]::SetEnvironmentVariable('NODE_OPTIONS', $prevNodeOptions)
  }

  $line = $null
  try {
    if ((Test-Path $outFile) -and ($exitCode -eq 0)) {
      $line = @((Get-Content -Path $outFile -Raw -ErrorAction SilentlyContinue) -split "`r?`n" |
        Where-Object { $_ -match '"selftest"' }) | Select-Object -Last 1
    }
    if (-not $line) { return $null }
    return ($line | ConvertFrom-Json)
  } catch {
    return $null
  } finally {
    Remove-Item $outFile, $errFile -Force -ErrorAction SilentlyContinue
  }
}

if ($ProbeExe -and (Test-Path $MainJs)) {
  Write-Host 'Probing graphics capability...' -ForegroundColor Yellow

  # Always probe hardware first (idempotent): a previous failed attempt may have
  # persisted softwareRendering=true, and we must not keep degrading silently.
  $probe = Invoke-GraphicsSelfTest -Software $false

  if ($null -ne $probe -and $probe.ok) {
    if (Get-ConfigSoftwareRendering) {
      Set-ConfigValue 'softwareRendering' $false
      Write-Host '[OK] 硬件加速可用，已清除之前的软件渲染标记' -ForegroundColor Green
    }
    Write-Host "[OK] 图形能力正常 / graphics OK (gpu_compositing=$($probe.gpuCompositing))" -ForegroundColor Green
  } else {
    Write-Host '[WARN] GPU 子进程无法创建，改用软件渲染重试...' -ForegroundColor Yellow
    Write-Host '[WARN] GPU subprocess unavailable, retrying with software rendering...' -ForegroundColor Yellow
    Set-ConfigValue 'softwareRendering' $true
    $probe = Invoke-GraphicsSelfTest -Software $true
    if ($null -eq $probe) {
      throw ('图形子系统不可用：即使强制软件渲染也无法启动 Electron。请把安装目录移到 AppData 之外（例如 D:\Apps\agy-splash）后重试。' +
        [Environment]::NewLine +
        'Graphics subsystem unusable even with software rendering; install outside AppData (e.g. D:\Apps\agy-splash).')
    }
    Write-Host '[OK] 已启用软件渲染并写入 config.json (softwareRendering=true)' -ForegroundColor Green
  }
}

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
  if ($LASTEXITCODE -ne 0) {
    throw ('后台监听注册失败，原因见上方输出与 ' + (Join-Path $ConfigDir 'daemon.log') +
      [Environment]::NewLine +
      'Watcher registration failed; see the output above and ~/.agy-splash/daemon.log.')
  }
  Write-Host '[OK] Background watcher enabled.' -ForegroundColor Green
}

if ($doShortcut) {
  Write-Host 'Creating desktop shortcut...' -ForegroundColor Yellow
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $ProjectRoot 'scripts\create-shortcut.ps1')
  Write-Host '[OK] Desktop shortcut created.' -ForegroundColor Green
}

Write-Host ''
Write-Host 'Done! Restart Antigravity to use AGY Splash Studio & startup animation.' -ForegroundColor Cyan

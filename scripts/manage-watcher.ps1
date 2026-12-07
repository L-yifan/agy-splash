param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('enable', 'disable', 'status')]
  [string]$Action,
  # Persist `softwareRendering: true` before arming. Use when the GPU subprocess
  # cannot be created (security suite blocking, typically under AppData).
  [switch]$SoftwareRender
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$MainJs = Join-Path $ProjectRoot 'dist\electron\main.js'
$RuntimeElectronExe = Join-Path $ProjectRoot 'runtime\electron\electron.exe'
$DevElectronExe = Join-Path $ProjectRoot 'node_modules\electron\dist\electron.exe'
$ElectronExe = if (Test-Path $RuntimeElectronExe) { $RuntimeElectronExe } else { $DevElectronExe }
$ConfigDir = Join-Path $env:USERPROFILE '.agy-splash'
$ConfigPath = Join-Path $ConfigDir 'config.json'
$WatcherPidPath = Join-Path $ConfigDir 'watcher.pid'
$StartupDir = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Startup'
$StartupVbs = Join-Path $StartupDir 'agy-splash-watcher.vbs'

function Get-WatcherProcesses {
  $found = @()
  try {
    # Match new hot-standby Electron daemon (--watcher-daemon) AND any legacy node watcher.js
    $procs = Get-CimInstance Win32_Process -Filter "Name = 'electron.exe' OR Name = 'node.exe'" -ErrorAction SilentlyContinue
    $found = @($procs | Where-Object {
      $_.CommandLine -and (
        ($_.Name -ieq 'electron.exe' -and $_.CommandLine -like '*--watcher-daemon*' -and $_.CommandLine -notlike '*--type=*') -or
        ($_.Name -ieq 'node.exe' -and (
          $_.CommandLine -like '*dist\electron\watcher.js*' -or
          $_.CommandLine -like '*dist/electron/watcher.js*'
        ))
      )
    })
  } catch {
    $found = @()
  }
  return $found
}

function Set-ConfigValue([string]$Name, $Value) {
  if (-not (Test-Path $ConfigDir)) {
    New-Item -ItemType Directory -Path $ConfigDir -Force | Out-Null
  }

  $data = @{}
  if (Test-Path $ConfigPath) {
    try {
      $raw = Get-Content -Path $ConfigPath -Raw -Encoding UTF8
      $parsed = $raw | ConvertFrom-Json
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

function Set-ConfigWatcherEnabled([bool]$Enabled) {
  Set-ConfigValue 'watcherEnabled' $Enabled
}

function Set-ConfigSoftwareRendering([bool]$Enabled) {
  Set-ConfigValue 'softwareRendering' $Enabled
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

function Get-WatcherStatus {
  $procs = @(Get-WatcherProcesses)
  $running = $procs.Count -gt 0
  $pidVal = if ($running) { [int]$procs[0].ProcessId } else { $null }
  $enabled = Test-Path $StartupVbs

  return [ordered]@{
    enabled = [bool]$enabled
    running = [bool]$running
    pid = $pidVal
    softwareRendering = (Get-ConfigSoftwareRendering)
  }
}

function Stop-AllWatchers {
  $procs = @(Get-WatcherProcesses)
  foreach ($proc in $procs) {
    try {
      & "$env:SystemRoot\System32\taskkill.exe" /PID $proc.ProcessId /T /F 2>$null | Out-Null
    } catch {
      # Ignore already exited process
    }
  }
  if (Test-Path $WatcherPidPath) {
    try {
      $pidNum = [int](Get-Content -Path $WatcherPidPath -Raw -Encoding UTF8).Trim()
      if ($pidNum -gt 0) {
        & "$env:SystemRoot\System32\taskkill.exe" /PID $pidNum /T /F 2>$null | Out-Null
      }
    } catch {
      # Ignore
    }
    Remove-Item -Path $WatcherPidPath -Force -ErrorAction SilentlyContinue
  }
}

switch ($Action) {
  'enable' {
    if (-not (Test-Path $MainJs)) {
      throw "Overlay not built yet at $MainJs. Run 'npm run build' first."
    }
    if (-not (Test-Path $ElectronExe)) {
      throw "Electron binary not found at $ElectronExe. Run 'npm install' first."
    }

    if (-not (Test-Path $StartupDir)) {
      New-Item -ItemType Directory -Path $StartupDir -Force | Out-Null
    }

    if ($SoftwareRender) {
      Set-ConfigSoftwareRendering -Enabled $true
    }

    # Ensure config flag is true BEFORE daemon boots so it immediately arms
    Set-ConfigWatcherEnabled -Enabled $true

    # Stop any legacy node watcher or stale daemon before starting fresh hot-standby Electron daemon
    Stop-AllWatchers
    Start-Sleep -Milliseconds 150

    $ExtraArgs = if (Get-ConfigSoftwareRendering) { ' --software-render' } else { '' }

    $VbsContent = @"
Set shell = CreateObject("WScript.Shell")
shell.CurrentDirectory = "$ProjectRoot"
shell.Run """$ElectronExe"" ""$MainJs"" --watcher-daemon$ExtraArgs", 1, False
"@
    [System.IO.File]::WriteAllText($StartupVbs, $VbsContent, [System.Text.UTF8Encoding]::new($false))

    # Launch via explorer.exe so the hot-standby Electron daemon runs under the desktop shell,
    # completely detached from Antigravity / terminal Job Objects (survives closing Antigravity!).
    Start-Process -FilePath "$env:SystemRoot\explorer.exe" -ArgumentList "`"$StartupVbs`""
    for ($i = 0; $i -lt 20; $i++) {
      Start-Sleep -Milliseconds 150
      $st = Get-WatcherStatus
      if ($st.running) {
        break
      }
    }

    $finalStatus = Get-WatcherStatus
    if (-not $finalStatus.running) {
      # Never report success for a daemon that died on launch: the user otherwise
      # gets "installed successfully" plus a splash animation that never appears.
      $guidance = @(
        '守护进程启动后立即退出 / Watcher daemon exited right after launch.',
        '',
        '最常见原因：GPU 子进程无法创建（安全软件拦截子进程创建，尤其在程序装于 AppData 下时）。',
        'Most likely cause: the GPU subprocess could not be created (a security suite',
        'blocking child-process creation, most common when installed under AppData).',
        '',
        "日志 / log: $(Join-Path $ConfigDir 'daemon.log')",
        '',
        '用软件渲染重试 / retry with software rendering:',
        "  powershell -NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -Action enable -SoftwareRender",
        '',
        '或把安装目录移到 AppData 之外重装 / or reinstall outside AppData, e.g. D:\Apps\agy-splash'
      )
      throw ($guidance -join [Environment]::NewLine)
    }

    Write-Output ($finalStatus | ConvertTo-Json -Compress)
  }

  'disable' {
    Stop-AllWatchers

    if (Test-Path $StartupVbs) {
      Remove-Item -Path $StartupVbs -Force -ErrorAction SilentlyContinue
    }

    Set-ConfigWatcherEnabled -Enabled $false
    Write-Output (Get-WatcherStatus | ConvertTo-Json -Compress)
  }

  'status' {
    Write-Output (Get-WatcherStatus | ConvertTo-Json -Compress)
  }
}

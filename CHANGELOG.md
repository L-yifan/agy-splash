# Changelog

All notable changes to **AGY Splash** are documented in this file.

## [1.0.2] - 2026-12-07

Fixes the graphics self-test shipped in 1.0.1. **Use this release instead of 1.0.1** — the
1.0.1 installer reports "图形子系统不可用 / graphics subsystem unusable" on every machine,
including healthy ones.

### Fixed
- **The self-test never observed its own result.** `electron.exe` is a `winexe`, and
  PowerShell's `&` operator does not wait for GUI-subsystem processes — stdout and the exit
  code were never captured, so the probe always "failed" and installation aborted. The probe
  now uses `Start-Process -Wait` with file redirection.
- **Node-mode environment leaked into the probe.** Terminals that export
  `ELECTRON_RUN_AS_NODE` / `NODE_OPTIONS` (common in VS Code / Antigravity integrated
  terminals) make `electron.exe` behave as plain Node, where `require('electron')` fails with
  `MODULE_NOT_FOUND`. Both variables are now cleared for the duration of the probe and
  restored afterwards.
- **A stale `softwareRendering: true` was never cleared.** Probing now always tests hardware
  first and resets the flag when hardware compositing is available, so one failed attempt can
  no longer degrade rendering permanently. `--selftest` also ignores the persisted flag and
  always reports real capability.

### Added
- `daemon.log` records `SELFTEST ok=… gpu_compositing=…` so the probe verdict is auditable.

## [1.0.1] - 2026-12-07

### Fixed
- **Silent daemon death when the GPU subprocess cannot be created.** On some machines Electron aborts with `FATAL: GPU process isn't usable. Goodbye.` (exit code `0x80000003`) before any window exists. Because the watcher daemon is a `winexe`, stderr went nowhere and `daemon.log` stopped at `DAEMON_ARMED` — the splash then never appeared, with no error shown anywhere, while the installer still reported success. Reproduced on a system where security suites (360 / Defender / Huorong) deny child-process creation for executables installed under `AppData`; the very same binaries run fine from a non-AppData path.
  - New `--selftest` reports rendering capability as a single JSON line; new `--software-render` and `config.json: softwareRendering` fall back to `disable-gpu`.
  - `install-portable.ps1` probes graphics before enabling the watcher and switches to software rendering automatically when hardware compositing is unavailable.
  - `manage-watcher.ps1 -Action enable` now **fails loudly** instead of printing `running:false`; the new `-SoftwareRender` switch forces the fallback.
  - The GUI installer surfaces the underlying error and actionable guidance instead of a blanket "安装完成".
- **Invisible crashes.** `daemon.log` now records `SELFTEST`, `UNCAUGHT`, `UNHANDLED_REJECTION` and `FATAL` entries.
- The success dialog no longer promises a splash animation when the background watcher was not enabled (use the desktop shortcut instead).

### Added
- `manage-watcher.ps1 -SoftwareRender`, and `status` output now includes `softwareRendering`.

## [1.0.0] - 2026-12-04

### Added
- **3-Stage Canvas2D Splash Engine (`src/engine/`)**:
  - Stage 1: Offline-embedded SIL OFL script fonts (`Sacramento`, `Dancing Script`, `Allura`, `Pacifico`) + Windows CJK calligraphy stacks (`方正舒体`, `华文行楷`, `华文楷体`) with pixel-anchored English word ligatures and per-character CJK silk connectors (`牵丝`).
  - Stage 1→2 Transitions: `ribbon` (default), `morph`, `wings`.
  - Stage 2 Sparkle & Optical Aura: `aurora` / `prism` / `classic` × `quad-pure` / `quad-flare` / `minimal-rim`.
  - Stage 3 Portal Reveal: `crystal-single` (default), `soft-iris`, `whisper-echo`, `bloom`, `tunnel` via offscreen `destination-out` mask.
- **4 Curated Themes**: `Gemini Rainbow`, `Cyber Neon`, `Aurora Violet`, and `纯白极简` (porcelain white + monochrome graphite/silver sparkle).
- **AGY Splash Studio MCP App (`src/mcp/`)**: Official Antigravity plugin with sidebar + aux pane UI, live canvas preview, quick presets, granular stage selectors, and 1-click desktop integration controls.
- **Zero-Flash Cold-Start Architecture**:
  - Unified 10 KB native C# Win32 helper (`dist/electron/win-helper.exe`) using `CreateToolhelp32Snapshot`, `EnumWindows`, and `DwmGetWindowAttribute` — zero `powershell.exe` / `conhost.exe` overhead.
  - Hot-standby transparent Electron daemon (~135–195 ms cold-start paint, ~183 MB RAM) plus zero-RAM desktop shortcut launcher (`Antigravity (Splash).lnk`).
- **Windows Release Packaging**: GUI Installer (`agy-splash-installer.exe`), zero-dependency portable bundle (`agy-splash-v1.0.0-windows-portable.zip`), standalone plugin package (`agy-splash-v1.0.0-plugin.zip`), and `SHA256SUMS.txt`.

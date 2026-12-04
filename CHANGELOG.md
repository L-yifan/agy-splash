# Changelog

All notable changes to **AGY Splash** are documented in this file.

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

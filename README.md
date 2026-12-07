<p align="center">
  <img src="./assets/readme/hero.svg" width="100%" alt="AGY Splash — Non-intrusive zero-flash startup splash animation and Studio MCP plugin for Antigravity">
</p>

<p align="center">
  <a href="https://github.com/L-yifan/agy-splash/releases/latest"><img src="https://img.shields.io/github/v/release/L-yifan/agy-splash?style=flat-square&color=4285F4" alt="Latest Release"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-C061F5?style=flat-square" alt="License GPL-3.0"></a>
  <img src="https://img.shields.io/badge/Platform-Windows%2010%2F11-34D399?style=flat-square" alt="Platform Windows 10/11">
  <img src="https://img.shields.io/badge/Antigravity-2.0%20MCP%20Plugin-0F172A?style=flat-square" alt="Antigravity 2.0 MCP Plugin">
</p>

<p align="center">
  <b>Non-intrusive Apple-Hello-inspired neon cursive &amp; Gemini sparkle startup overlay + visual Studio MCP App for Antigravity.</b><br>
  非侵入式 Antigravity 开屏启动动画插件：内置霓虹连笔手写、四极 Gemini 星芒、纯净光门展开与可视化 Studio 工作室。
</p>

---

## Visual Showcase / 实机三阶段效果

<p align="center">
  <img src="./assets/readme/splash-demo.gif" width="100%" alt="Animated demo of the AGY Splash startup sequence: neon cursive Welcome Antigravity, ribbon pulled into a four-pole Gemini sparkle, then the crystal portal expanding">
</p>

<p align="center"><sub>Recorded frame-by-frame from the real transparent Electron overlay (<code>Gemini Rainbow</code> theme, ~4 s, loops).</sub></p>

Key frames of each stage (`Welcome Antigravity`, `Gemini Rainbow` theme):

| 01 · Neon Cursive Ink / 霓虹连笔手写 | 02 · Four-Pole Sparkle / 四极星芒凝聚 | 03 · Crystal Portal / 纯净光门展开 |
| :---: | :---: | :---: |
| <img src="./assets/readme/stage1-handwriting.png" width="100%" alt="Stage 1: Neon cursive handwriting of Welcome Antigravity with silk word ligature"> | <img src="./assets/readme/stage2-sparkle.png" width="100%" alt="Stage 2: Four-pole Gemini chromatic sparkle with directional optical glow"> | <img src="./assets/readme/stage3-reveal.png" width="100%" alt="Stage 3: Expanding crystal star portal revealing the Antigravity desktop window"> |

---

## Quick Start / 下载即用（Windows）

Go to **[Releases](https://github.com/L-yifan/agy-splash/releases/latest)** and pick the package that fits your environment:

| Package / 安装包 | Size | Electron runtime | Best For / 适用场景 |
| :--- | :---: | :---: | :--- |
| **`agy-splash-installer.exe`** *(Recommended)* | ~0.6 MB | Downloaded on first install (npmmirror → GitHub fallback) | Double-click GUI wizard — installs/upgrades the plugin, enables background watcher or shortcut, and supports 1-click uninstall. |
| **`agy-splash-v1.0.0-windows-portable.zip`** | ~106 MB | Bundled (100% offline) | Unzip anywhere and double-click `install.bat` — no network needed. |
| **`agy-splash-v1.0.0-plugin.zip`** | ~0.9 MB | Not included | Manual AGY plugin import, or machines that already have the Electron runtime / source checkout. |
| **`SHA256SUMS.txt`** | < 1 KB | — | SHA-256 checksums for verifying all release downloads. |

> The splash overlay, watcher, and shortcut run on the bundled Electron runtime and need **no Node.js**. The Studio MCP server (`mcp_config.json`) is started with `node`, so keep `node` on your `PATH` to use the in-app Studio panel; the animation itself works without it.

> **First run / 首次使用：**
> 1. Run `agy-splash-installer.exe` (or unzip the portable package and double-click `install.bat`).
> 2. Restart **Antigravity**.
> 3. Open **AGY Splash** from the sidebar (or ask Antigravity: `打开 AGY Splash 动画工作室`) to customize greeting text, fonts, themes, and animation styles.

### Build from Source / 源码构建

```powershell
git clone https://github.com/L-yifan/agy-splash.git
cd agy-splash
npm install
npm run build
npm run install:plugin

# Optional: enable zero-flash background watcher (auto-plays when clicking official Antigravity icon)
npm run watcher:on

# Optional: create zero-RAM desktop shortcut "Antigravity (Splash)"
npm run shortcut
```

---

## How It Works / 核心架构与低负载设计

<p align="center">
  <img src="./assets/readme/architecture.svg" width="100%" alt="AGY Splash hybrid architecture: 10KB native Win32 helper, hot-standby transparent Electron overlay, and AGY Splash Studio MCP App sharing config.json">
</p>

- **Zero Binary Modification / 零侵入安全设计**：Never patches or repackages `Antigravity.exe` or `app.asar`. Survives Antigravity updates cleanly.
- **Native 10 KB Win32 Helper / 原生轻量监听**：`src/electron/win-helper.cs` compiles into a 10 KB `/target:winexe` binary (`dist/electron/win-helper.exe`) using Win32 `CreateToolhelp32Snapshot`, `EnumWindows`, and `DwmGetWindowAttribute` — zero `powershell.exe` or `conhost.exe` background overhead.
- **Two Trigger Modes / 两种零闪烁触发方式**：
  - **Hot-Standby Background Watcher (Default)**：Click the official Antigravity icon directly. Triggers only on genuine cold start (`0 → >0` processes) and paints the overlay in **~135–195 ms** before Antigravity's native splash appears.
  - **Desktop Shortcut (`Antigravity (Splash).lnk`)**：Launches the overlay first and spawns Antigravity immediately after, then exits completely — **0 MB background RAM / 0% idle CPU**.

### Measured Footprint (Windows 11, 12-thread CPU) / 实测资源占用

| Mode / 运行模式 | Background Processes | Idle CPU | Working Set RAM | Trigger Latency |
| :--- | :---: | :---: | :---: | :---: |
| **Hot-Standby Watcher** *(official icon)* | 4 (`electron` + 10 KB `win-helper.exe`) | `~0.39%` | `~183 MB` | `135–195 ms` |
| **Desktop Shortcut** *(zero resident)* | 0 | `0.00%` | `0 MB` | `0 ms` (overlay-first) |

---

## Customization Studio / 可视化工作室与自定义项

All settings live in `~/.agy-splash/config.json` and sync instantly between the Studio UI and desktop overlay:

- **4 Built-in Themes / 4 套主题**：`Gemini Rainbow`、`Cyber Neon`、`Aurora Violet`、`纯白极简`（瓷白底 + 石墨灰/钛银单色星芒）。
- **Offline Typography & Ligatures / 离线字体与连笔**：
  - 4 offline-embedded SIL OFL 1.1 script fonts: `Sacramento`、`Dancing Script`、`Allura`、`Pacifico`.
  - 3 Windows CJK calligraphy stacks: `方正舒体 (FZShuTi)`、`华文行楷`、`华文楷体`.
  - Pixel-anchored English word ligatures (`wordConnect`) and per-character CJK silk connectors (`cjkConnect`).
- **Modular 3-Stage Motion Controls / 分阶段动效自由组合**：
  - Stage 1→2 Transition: `ribbon`（流光抽丝回旋） / `morph` / `wings`
  - Stage 2 Sparkle & Aura: `aurora` / `prism` / `classic` × `quad-pure` / `quad-flare` / `minimal-rim`
  - Stage 3 Portal Reveal: `crystal-single`（纯净单边虹彩光门） / `soft-iris` / `whisper-echo` / `bloom` / `tunnel`
- **MCP Tools**：`open_splash_studio` · `preview_splash_overlay` · `update_splash_config` · `app_manage_integration`.

---

## Troubleshooting / 常见问题

**安装成功但点图标没有开屏动画 / Installed fine, but no splash appears**

先看日志 / check the log first:

```powershell
Get-Content "$env:USERPROFILE\.agy-splash\daemon.log" -Tail 20
```

- 只有 `DAEMON_ARMED` 之后没有任何 `COLD_START_DETECTED` → 后台监听没在跑。用 `manage-watcher.ps1 -Action status` 确认 `running` 是否为 `true`。
- 出现 `FATAL` 或日志里有 `GPU process isn't usable` → 图形子进程被拦。**这通常发生在把程序装在 `%LOCALAPPDATA%` 等 AppData 目录、且装了 360 / 火绒 / Defender 之类安全软件时**：主进程能起，但 `--type=gpu-process` 子进程创建被拒绝，Chromium 连续重试后直接 `FATAL` 退出，整个 daemon 随之消失，而且因为是 `winexe`，stderr 无处可去，所以什么都看不到。

两个解法 / two ways out：

```powershell
# 1) 更彻底（推荐）：把安装目录移到 AppData 之外重装，例如 D:\Apps\agy-splash
#    v1.0.1 起安装器会先做图形自检，失败会明确报错而不是假装成功。
npm run build   # 或直接用 Release 里的 installer.exe，GUI 里改安装目录

# 2) 尝试软件渲染（v1.0.1+ 安装时已自动探测并降级，一般无需手动）
powershell -NoProfile -ExecutionPolicy Bypass -File "<安装目录>\scripts\manage-watcher.ps1" -Action enable -SoftwareRender
```

> 软件渲染（`--disable-gpu`）能绕开部分 GPU 初始化失败，但如果安全软件是直接禁止创建子进程，它同样无效——此时只能换安装目录。

**看诊断结果 / inspect the probe result**

```powershell
& "<安装目录>\runtime\electron\electron.exe" "<安装目录>\dist\electron\main.js" --selftest
```

正常会输出一行 JSON：`gpu_compositing: "enabled"` 表示硬件加速可用；若进程直接崩掉、没有任何 JSON 输出，说明 GPU 子系统无法启动。

安装器默认目录是 `%LOCALAPPDATA%\agy-splash`，GUI 里可以改——**网络环境里有国产安全软件时，建议直接装到非 AppData 路径**。

**移动了安装目录后动画失效 / Animation stops after moving the install folder**

`~/.gemini/config/plugins/agy-splash/plugin-meta.json` 记录的是绝对路径，移动后需要重新执行安装（或 `npm run install:plugin`）以重写该文件。你的个性化设置存在 `~/.agy-splash/config.json`，与安装目录无关，不会丢。

---

## License & Third-Party Notices / 开源协议

- Source code is licensed under **[GNU General Public License v3.0 (GPL-3.0)](./LICENSE)**.
- Embedded offline script fonts (`Sacramento`, `Dancing Script`, `Allura`, `Pacifico`) are distributed under the **SIL Open Font License 1.1** — see [THIRD_PARTY_LICENSES.md](./THIRD_PARTY_LICENSES.md).

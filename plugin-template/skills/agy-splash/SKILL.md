---
name: agy-splash
description: >-
  Customize, preview, and manage the Antigravity startup splash animation
  (AGY Splash) via the agy-splash_studio MCP tools. Use when the user asks to
  open the splash studio, preview the startup overlay, change greeting text or
  theme, adjust animation duration or audio, create the desktop splash shortcut,
  or toggle the background auto-launch watcher.
---

# AGY Splash 插件使用指南

`agy-splash` 为 Antigravity 2.0 提供三段式透明覆盖层启动动画（霓虹手写问候 → Gemini 4 角星芒 → 同心光波扩散转场），并通过 `agy-splash_studio` MCP Server 暴露交互式 Studio UI 与配置工具。

## 可用工具（Server: `agy-splash_studio`）

1. **`open_splash_studio`**
   - 打开 **AGY Splash Studio** 交互式预览与配置面板（同时支持侧边栏 `aux_pane` 和全屏 `global` 视图）。
   - 所有参数均为可选，默认传 `{}` 即可返回当前配置、解析后的问候文案、后台监听状态与可执行文件路径。
   - 当用户说“打开动画工作室 / 预览动画 / 自定义开屏”时优先调用此工具。

2. **`preview_splash_overlay`**
   - 在用户桌面上立即拉起真实 Electron 透明覆盖层进程进行全真试播（不会重复启动 Antigravity）。
   - 当用户说“试播一下效果 / 在屏幕上实际播放一次”时调用。

3. **`update_splash_config`**
   - 更新持久化配置（`~/.agy-splash/config.json`），支持部分字段更新：
     - `greetingPrefix`: 问候前缀（默认 `"Welcome"`）
     - `userName`: 显示名称（留空自动读取系统用户名）
     - `customText`: 自定义完整问候语（非空时覆盖前缀+用户名；支持英文真实手写连笔和中文书法光晕扫光）
     - `theme`: `"gemini-rainbow"` | `"cyber-neon"` | `"aurora-violet"` | `"apple-minimal"`
     - `latinFont`: 英文连笔字体，`"sacramento"`（默认，推荐）| `"dancing-script"` | `"allura"` | `"pacifico"`
     - `cjkFont`: 中文手写字体，`"fzshuti"`（方正舒体，默认推荐）| `"stxingkai"`（华文行楷）| `"stkaiti"`（华文楷体）
     - `wordConnect`: 布尔值（默认 `true`），是否开启英文词间自动连丝
     - `cjkConnect`: 布尔值（默认 `true`），是否开启汉字间牵丝连笔
     - `transitionStyle`: 衔接过渡风格，`"ribbon"`（流光抽丝回旋，默认）| `"morph"`（向心液态坍缩）| `"wings"`（双翼合星）
     - `sparkleStyle`: 星体质感，`"aurora"`（液态极光，默认）| `"prism"`（棱镜玻璃）| `"classic"`（经典柔光）
     - `auraStyle`: 星芒光晕，`"quad-pure"`（纯四极柔光，默认）| `"quad-flare"`（四极+十字星芒）| `"minimal-rim"`（极简深空）
     - `revealStyle`: 揭幕转场，`"crystal-single"`（纯净单边光门，默认）| `"soft-iris"`（无边柔焦光圈）| `"whisper-echo"`（单门+微光余韵）| `"bloom"`（柔焦光浪）| `"tunnel"`（景深星环隧道）
     - `durationMs`: 动画总时长（`2000`–`10000` ms，默认 `4500`）
     - `displayMode`: `"align-window"`（自动对齐 Antigravity 窗口） | `"fullscreen"`（全屏覆盖）
     - `audioMode`: `"mute"` | `"chime"`（内置合成晶莹音效） | `"custom"`
     - `customAudioPath`: 自定义本地音频文件路径（`audioMode === "custom"` 时生效）
     - `allowSkip`: 布尔值，是否允许点击或按 `Esc` 跳过
     - `antigravityExePath`: Antigravity 可执行文件路径（留空则自动探测）

   - **常用动效一键预设组合**（可直接一次性传入对应 4 个动效字段）：
     - **流光光门（推荐）**：`transitionStyle: "ribbon"`, `sparkleStyle: "aurora"`, `auraStyle: "quad-pure"`, `revealStyle: "crystal-single"`
     - **极简棱镜光浪**：`transitionStyle: "morph"`, `sparkleStyle: "prism"`, `auraStyle: "quad-flare"`, `revealStyle: "bloom"`
     - **原版景深星环**：`transitionStyle: "wings"`, `sparkleStyle: "classic"`, `auraStyle: "minimal-rim"`, `revealStyle: "tunnel"`

4. **`app_manage_integration`**
   - 管理系统集成动作（`action`）：
     - `"create-shortcut"`: 创建或更新桌面快捷方式 `Antigravity (Splash).lnk`（无黑框闪现）
     - `"watcher-enable"`: 启用并开机自启后台进程监听守护进程
     - `"watcher-disable"`: 停止并移除后台进程监听守护进程
     - `"watcher-status"`: 查询后台监听运行与启用状态

## 推荐交互流程

- **调整参数并实时预览**：先调用 `update_splash_config` 保存用户要求的修改，随后可调用 `open_splash_studio` 刷新界面，或询问/直接调用 `preview_splash_overlay` 让用户在桌面上看到真实透明叠加效果。
- **配置说明**：Studio iframe 内部没有持久化 `localStorage`，所有修改都会通过 MCP 工具写入 `~/.agy-splash/config.json`，与 Electron 启动器及后台监听共享同一份配置。

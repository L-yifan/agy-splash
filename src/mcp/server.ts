import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  CONFIG_PATH,
  detectAntigravityExePath,
  loadConfig,
  resolveConfig,
  saveConfig,
} from '../shared/config';
import type { SplashConfig } from '../shared/types';

const execFileAsync = promisify(execFile);

const STUDIO_RESOURCE_URI = 'ui://agy-splash/studio.html';
const MCP_APP_MIME_TYPE = 'text/html;profile=mcp-app';

interface PluginMeta {
  projectRoot?: string;
  launcherPath?: string;
  createShortcutScript?: string;
  manageWatcherScript?: string;
}

interface WatcherStatus {
  enabled: boolean;
  running: boolean;
  pid: number | null;
  error?: string;
}

function findPluginMeta(): PluginMeta | null {
  const candidates = [
    path.join(__dirname, 'plugin-meta.json'),
    path.resolve(__dirname, '..', 'plugin-meta.json'),
    path.resolve(__dirname, '..', '..', 'plugin-meta.json'),
  ];

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const raw = fs.readFileSync(candidate, 'utf8');
        const parsed = JSON.parse(raw) as PluginMeta;
        if (parsed && typeof parsed === 'object') {
          return parsed;
        }
      }
    } catch {
      // Ignore malformed plugin-meta.json and continue checking fallbacks
    }
  }

  return null;
}

function resolveProjectRoot(): string {
  const envRoot = process.env.AGY_SPLASH_PROJECT_ROOT?.trim();
  if (envRoot && fs.existsSync(envRoot)) {
    return envRoot;
  }

  const meta = findPluginMeta();
  if (meta?.projectRoot && fs.existsSync(meta.projectRoot)) {
    return meta.projectRoot;
  }

  return path.resolve(__dirname, '../..');
}

function resolveStudioHtmlPath(): string {
  const envHtml = process.env.AGY_SPLASH_STUDIO_HTML?.trim();
  if (envHtml && fs.existsSync(envHtml)) {
    return envHtml;
  }

  const candidates = [
    path.join(__dirname, 'studio.html'),
    path.join(__dirname, 'mcp', 'studio.html'),
    path.join(resolveProjectRoot(), 'dist', 'mcp', 'studio.html'),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return path.join(__dirname, 'studio.html');
}

function readStudioHtml(): string {
  const htmlPath = resolveStudioHtmlPath();
  if (!fs.existsSync(htmlPath)) {
    throw new Error(
      `Studio HTML bundle not found at ${htmlPath}. Run "npm run build" in ${resolveProjectRoot()} first.`
    );
  }
  return fs.readFileSync(htmlPath, 'utf8');
}

function parseLastJsonLine(stdout: string): Record<string, unknown> | null {
  const lines = stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  for (let i = lines.length - 1; i >= 0; i--) {
    try {
      const parsed = JSON.parse(lines[i]);
      if (parsed && typeof parsed === 'object') {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Keep scanning upward in case PowerShell emitted a trailing message
    }
  }

  return null;
}

async function runPowerShellScript(
  scriptPath: string,
  args: string[]
): Promise<Record<string, unknown>> {
  if (!fs.existsSync(scriptPath)) {
    throw new Error(`PowerShell script not found: ${scriptPath}`);
  }

  const { stdout, stderr } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, ...args],
    {
      cwd: resolveProjectRoot(),
      encoding: 'utf8',
      timeout: 20000,
      windowsHide: true,
    }
  );

  const parsed = parseLastJsonLine(stdout);
  if (parsed) {
    return parsed;
  }

  return {
    rawStdout: stdout.trim(),
    rawStderr: stderr.trim(),
  };
}

async function getWatcherStatusSafe(): Promise<WatcherStatus> {
  const cfg = loadConfig();
  if (process.platform !== 'win32') {
    return {
      enabled: cfg.watcherEnabled,
      running: false,
      pid: null,
      error: 'Background watcher script is currently Windows-only.',
    };
  }

  const meta = findPluginMeta();
  const scriptPath =
    meta?.manageWatcherScript && fs.existsSync(meta.manageWatcherScript)
      ? meta.manageWatcherScript
      : path.join(resolveProjectRoot(), 'scripts', 'manage-watcher.ps1');

  try {
    const result = await runPowerShellScript(scriptPath, ['-Action', 'status']);
    return {
      enabled: Boolean(result.enabled ?? cfg.watcherEnabled),
      running: Boolean(result.running),
      pid: typeof result.pid === 'number' ? result.pid : null,
    };
  } catch (err) {
    return {
      enabled: cfg.watcherEnabled,
      running: false,
      pid: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

async function buildFullState() {
  const config = loadConfig();
  const resolvedConfig = resolveConfig(config);
  const detectedExePath = detectAntigravityExePath();
  const watcherStatus = await getWatcherStatusSafe();

  return {
    config,
    resolvedConfig,
    watcherStatus,
    detectedExePath,
    configPath: CONFIG_PATH,
    projectRoot: resolveProjectRoot(),
  };
}

function summarizeState(state: Awaited<ReturnType<typeof buildFullState>>): string {
  const { config, resolvedConfig, watcherStatus, detectedExePath, configPath } = state;
  const watcherText = watcherStatus.running
    ? `运行中 (PID ${watcherStatus.pid ?? '-'})`
    : watcherStatus.enabled
      ? '已启用开机自启（当前未运行）'
      : '未启用';

  return [
    `AGY Splash Studio 状态已就绪：`,
    `- 问候文案：${resolvedConfig.resolvedText}`,
    `- 字体与连笔：英文 ${config.latinFont} | 中文 ${config.cjkFont} | 词间连丝 ${config.wordConnect ? '开' : '关'} | 汉字牵丝 ${config.cjkConnect ? '开' : '关'}`,
    `- 动效风格：过渡 ${config.transitionStyle} | 星体 ${config.sparkleStyle} | 光晕 ${config.auraStyle} | 转场 ${config.revealStyle}`,
    `- 主题：${config.theme} | 时长：${(config.durationMs / 1000).toFixed(1)}s | 显示模式：${config.displayMode}`,
    `- 音效：${config.audioMode} | 允许跳过：${config.allowSkip ? '是' : '否'}`,
    `- 后台监听：${watcherText}`,
    `- Antigravity 路径：${config.antigravityExePath || detectedExePath || '未检测到'}`,
    `- 配置文件：${configPath}`,
  ].join('\n');
}

const server = new McpServer(
  {
    name: 'agy-splash-studio',
    version: '1.0.0',
  },
  {
    capabilities: {
      resources: {},
      tools: {},
    },
  }
);

server.registerResource(
  'AGY Splash Studio UI',
  STUDIO_RESOURCE_URI,
  {
    title: 'AGY Splash Studio',
    description: 'Interactive preview and configuration studio for Antigravity splash animation.',
    mimeType: MCP_APP_MIME_TYPE,
    _meta: {
      ui: {
        prefersBorder: false,
      },
    },
  },
  async () => ({
    contents: [
      {
        uri: STUDIO_RESOURCE_URI,
        mimeType: MCP_APP_MIME_TYPE,
        text: readStudioHtml(),
        _meta: {
          ui: {
            prefersBorder: false,
          },
        },
      },
    ],
  })
);

server.registerTool(
  'open_splash_studio',
  {
    title: 'AGY Splash Studio',
    description:
      'Open the interactive AGY Splash Studio UI to preview the neon cursive & Gemini sparkle startup animation and configure greeting text, theme, duration, display mode, audio, desktop shortcut, and background watcher.',
    inputSchema: {
      section: z
        .enum(['preview', 'text', 'theme', 'integration'])
        .optional()
        .describe('Optional section hint for opening the studio.'),
    },
    _meta: {
      ui: {
        resourceUri: STUDIO_RESOURCE_URI,
      },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'aux_pane', title: 'AGY Splash' },
          { type: 'global', title: 'AGY Splash' },
        ],
      },
    },
  },
  async () => {
    const state = await buildFullState();
    return {
      content: [{ type: 'text', text: summarizeState(state) }],
      structuredContent: state,
    };
  }
);

server.registerTool(
  'preview_splash_overlay',
  {
    title: 'Preview Splash Overlay',
    description:
      'Launch the real transparent Electron splash overlay on the user desktop in preview mode without relaunching Antigravity.',
    inputSchema: {
      displayMode: z
        .enum(['align-window', 'fullscreen'])
        .optional()
        .describe('Optional override for preview display mode.'),
    },
    _meta: {
      ui: {
        visibility: ['model', 'app'],
      },
    },
  },
  async ({ displayMode }) => {
    const projectRoot = resolveProjectRoot();
    const meta = findPluginMeta();
    const launcherPath =
      meta?.launcherPath && fs.existsSync(meta.launcherPath)
        ? meta.launcherPath
        : path.join(projectRoot, 'dist', 'electron', 'launcher.js');

    if (!fs.existsSync(launcherPath)) {
      throw new Error(
        `Electron launcher not found at ${launcherPath}. Run "npm run build" in ${projectRoot} first.`
      );
    }

    const args = [launcherPath, '--preview'];
    if (displayMode === 'fullscreen') {
      args.push('--fullscreen');
    }

    const child = spawn(process.execPath, args, {
      cwd: projectRoot,
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.unref();

    const activeConfig = loadConfig();
    const effectiveMode = displayMode ?? activeConfig.displayMode;
    const payload = {
      launched: true,
      pid: child.pid ?? null,
      launcherPath,
      displayMode: effectiveMode,
    };

    return {
      content: [
        {
          type: 'text',
          text: `已在桌面启动真实透明动画覆盖层预览（模式：${effectiveMode}，PID：${child.pid ?? 'detached'}）。`,
        },
      ],
      structuredContent: payload,
    };
  }
);

server.registerTool(
  'update_splash_config',
  {
    title: 'Update Splash Config',
    description:
      'Update ~/.agy-splash/config.json with validated splash settings (text, theme, fonts, ligatures, animation styles, duration, display mode, audio) and return the updated config and resolvedConfig.',
    inputSchema: {
      greetingPrefix: z.string().max(60).optional(),
      userName: z.string().max(60).optional(),
      customText: z.string().max(120).optional(),
      theme: z
        .enum(['gemini-rainbow', 'cyber-neon', 'aurora-violet', 'apple-minimal'])
        .optional(),
      latinFont: z
        .enum(['sacramento', 'dancing-script', 'allura', 'pacifico'])
        .optional(),
      cjkFont: z.enum(['fzshuti', 'stxingkai', 'stkaiti']).optional(),
      wordConnect: z.boolean().optional(),
      cjkConnect: z.boolean().optional(),
      transitionStyle: z.enum(['ribbon', 'morph', 'wings']).optional(),
      sparkleStyle: z.enum(['aurora', 'prism', 'classic']).optional(),
      auraStyle: z.enum(['quad-pure', 'quad-flare', 'minimal-rim']).optional(),
      revealStyle: z
        .enum(['crystal-single', 'soft-iris', 'whisper-echo', 'bloom', 'tunnel'])
        .optional(),
      durationMs: z.number().min(2000).max(10000).optional(),
      displayMode: z.enum(['align-window', 'fullscreen']).optional(),
      audioMode: z.enum(['mute', 'chime', 'custom']).optional(),
      customAudioPath: z.string().max(500).optional(),
      allowSkip: z.boolean().optional(),
      antigravityExePath: z.string().max(500).optional(),
    },
    _meta: {
      ui: {
        visibility: ['model', 'app'],
      },
    },
  },
  async (input) => {
    const patch: Partial<SplashConfig> = {};
    if (input.greetingPrefix !== undefined) patch.greetingPrefix = input.greetingPrefix;
    if (input.userName !== undefined) patch.userName = input.userName;
    if (input.customText !== undefined) patch.customText = input.customText;
    if (input.theme !== undefined) patch.theme = input.theme;
    if (input.latinFont !== undefined) patch.latinFont = input.latinFont;
    if (input.cjkFont !== undefined) patch.cjkFont = input.cjkFont;
    if (input.wordConnect !== undefined) patch.wordConnect = input.wordConnect;
    if (input.cjkConnect !== undefined) patch.cjkConnect = input.cjkConnect;
    if (input.transitionStyle !== undefined) patch.transitionStyle = input.transitionStyle;
    if (input.sparkleStyle !== undefined) patch.sparkleStyle = input.sparkleStyle;
    if (input.auraStyle !== undefined) patch.auraStyle = input.auraStyle;
    if (input.revealStyle !== undefined) patch.revealStyle = input.revealStyle;
    if (input.durationMs !== undefined) patch.durationMs = input.durationMs;
    if (input.displayMode !== undefined) patch.displayMode = input.displayMode;
    if (input.audioMode !== undefined) patch.audioMode = input.audioMode;
    if (input.customAudioPath !== undefined) patch.customAudioPath = input.customAudioPath;
    if (input.allowSkip !== undefined) patch.allowSkip = input.allowSkip;
    if (input.antigravityExePath !== undefined) patch.antigravityExePath = input.antigravityExePath;

    const config = saveConfig(patch);
    const resolvedConfig = resolveConfig(config);
    const payload = {
      config,
      resolvedConfig,
      configPath: CONFIG_PATH,
    };

    return {
      content: [
        {
          type: 'text',
          text: `已更新启动动画配置（问候：${resolvedConfig.resolvedText}，主题：${config.theme}，字体：${config.latinFont}/${config.cjkFont}，动效：${config.transitionStyle}/${config.sparkleStyle}/${config.auraStyle}/${config.revealStyle}，时长：${(config.durationMs / 1000).toFixed(1)}s，显示：${config.displayMode}，音效：${config.audioMode}）。`,
        },
      ],
      structuredContent: payload,
    };
  }
);

server.registerTool(
  'app_manage_integration',
  {
    title: 'Manage AGY Splash Integration',
    description:
      'Create/update the Windows desktop splash shortcut or enable/disable/query the background cold-start watcher.',
    inputSchema: {
      action: z.enum([
        'create-shortcut',
        'watcher-enable',
        'watcher-disable',
        'watcher-status',
      ]),
      includeStartMenu: z.boolean().optional(),
    },
    _meta: {
      ui: {
        visibility: ['app', 'model'],
      },
    },
  },
  async ({ action, includeStartMenu }) => {
    if (process.platform !== 'win32') {
      const state = await buildFullState();
      return {
        content: [
          {
            type: 'text',
            text: `系统集成脚本（${action}）当前仅支持 Windows 平台。`,
          },
        ],
        structuredContent: {
          action,
          supported: false,
          ...state,
        },
      };
    }

    const projectRoot = resolveProjectRoot();
    const meta = findPluginMeta();

    if (action === 'create-shortcut') {
      const scriptPath =
        meta?.createShortcutScript && fs.existsSync(meta.createShortcutScript)
          ? meta.createShortcutScript
          : path.join(projectRoot, 'scripts', 'create-shortcut.ps1');
      const args = includeStartMenu ? ['-IncludeStartMenu'] : [];
      const scriptResult = await runPowerShellScript(scriptPath, args);
      const state = await buildFullState();
      const shortcuts = Array.isArray(scriptResult.shortcuts)
        ? (scriptResult.shortcuts as string[]).join(', ')
        : '桌面快捷方式';

      return {
        content: [
          {
            type: 'text',
            text: `已创建/更新静默桌面快捷方式：${shortcuts}`,
          },
        ],
        structuredContent: {
          action,
          result: scriptResult,
          ...state,
        },
      };
    }

    const watcherActionMap = {
      'watcher-enable': 'enable',
      'watcher-disable': 'disable',
      'watcher-status': 'status',
    } as const;

    const watcherScript =
      meta?.manageWatcherScript && fs.existsSync(meta.manageWatcherScript)
        ? meta.manageWatcherScript
        : path.join(projectRoot, 'scripts', 'manage-watcher.ps1');

    const scriptResult = await runPowerShellScript(watcherScript, [
      '-Action',
      watcherActionMap[action],
    ]);
    const state = await buildFullState();

    const statusLabel = state.watcherStatus.running
      ? `运行中 (PID ${state.watcherStatus.pid ?? '-'})`
      : state.watcherStatus.enabled
        ? '已启用自启（未运行）'
        : '已关闭';

    return {
      content: [
        {
          type: 'text',
          text: `后台进程监听操作 (${action}) 完成，当前状态：${statusLabel}。`,
        },
      ],
      structuredContent: {
        action,
        result: scriptResult,
        ...state,
      },
    };
  }
);

server.registerTool(
  'app_get_state',
  {
    title: 'Get AGY Splash State',
    description: 'App-only tool returning fresh config, resolvedConfig, watcherStatus, and detectedExePath.',
    inputSchema: {},
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async () => {
    const state = await buildFullState();
    return {
      content: [{ type: 'text', text: JSON.stringify(state) }],
      structuredContent: state,
    };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('agy-splash-studio MCP server fatal error:', err);
  process.exit(1);
});

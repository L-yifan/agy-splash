import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  AudioMode,
  AuraStyle,
  CjkFontId,
  DisplayMode,
  LatinFontId,
  ResolvedSplashConfig,
  RevealStyle,
  SparkleStyle,
  SplashConfig,
  SplashThemeId,
  TransitionStyle,
} from './types';

export const CONFIG_DIR = path.join(os.homedir(), '.agy-splash');
export const CONFIG_PATH = path.join(CONFIG_DIR, 'config.json');

const MIN_DURATION_MS = 2000;
const MAX_DURATION_MS = 10000;
const MAX_CUSTOM_AUDIO_BYTES = 5 * 1024 * 1024;

const VALID_THEMES: ReadonlySet<SplashThemeId> = new Set([
  'gemini-rainbow',
  'cyber-neon',
  'aurora-violet',
  'apple-minimal',
]);

const VALID_DISPLAY_MODES: ReadonlySet<DisplayMode> = new Set([
  'align-window',
  'fullscreen',
]);

const VALID_AUDIO_MODES: ReadonlySet<AudioMode> = new Set([
  'mute',
  'chime',
  'custom',
]);

const VALID_LATIN_FONTS: ReadonlySet<LatinFontId> = new Set([
  'sacramento',
  'dancing-script',
  'allura',
  'pacifico',
]);

const VALID_CJK_FONTS: ReadonlySet<CjkFontId> = new Set([
  'fzshuti',
  'stxingkai',
  'stkaiti',
]);

const VALID_TRANSITION_STYLES: ReadonlySet<TransitionStyle> = new Set([
  'ribbon',
  'morph',
  'wings',
]);

const VALID_SPARKLE_STYLES: ReadonlySet<SparkleStyle> = new Set([
  'aurora',
  'prism',
  'classic',
]);

const VALID_AURA_STYLES: ReadonlySet<AuraStyle> = new Set([
  'quad-pure',
  'quad-flare',
  'minimal-rim',
]);

const VALID_REVEAL_STYLES: ReadonlySet<RevealStyle> = new Set([
  'crystal-single',
  'soft-iris',
  'whisper-echo',
  'bloom',
  'tunnel',
]);

const AUDIO_MIME_TYPES: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.webm': 'audio/webm',
};

export const DEFAULT_CONFIG: SplashConfig = {
  greetingPrefix: 'Welcome',
  userName: '',
  customText: '',
  theme: 'gemini-rainbow',
  durationMs: 4500,
  displayMode: 'align-window',
  audioMode: 'mute',
  customAudioPath: '',
  allowSkip: true,
  watcherEnabled: false,
  softwareRendering: false,
  antigravityExePath: '',
  latinFont: 'sacramento',
  cjkFont: 'fzshuti',
  wordConnect: true,
  cjkConnect: true,
  transitionStyle: 'ribbon',
  sparkleStyle: 'aurora',
  auraStyle: 'quad-pure',
  revealStyle: 'crystal-single',
};

export function clampDurationMs(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) {
    return DEFAULT_CONFIG.durationMs;
  }
  return Math.min(MAX_DURATION_MS, Math.max(MIN_DURATION_MS, Math.round(num)));
}

export function detectAntigravityExePath(): string {
  const candidates: string[] = [];

  if (process.platform === 'win32') {
    const localAppData =
      process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
    const programFilesX86 =
      process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';

    candidates.push(
      path.join(localAppData, 'Programs', 'antigravity', 'Antigravity.exe'),
      path.join(localAppData, 'Programs', 'Antigravity', 'Antigravity.exe'),
      path.join(localAppData, 'Antigravity', 'Antigravity.exe'),
      path.join(programFiles, 'Antigravity', 'Antigravity.exe'),
      path.join(programFilesX86, 'Antigravity', 'Antigravity.exe')
    );
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Antigravity.app/Contents/MacOS/Antigravity',
      path.join(
        os.homedir(),
        'Applications',
        'Antigravity.app',
        'Contents',
        'MacOS',
        'Antigravity'
      )
    );
  } else {
    candidates.push(
      '/usr/bin/antigravity',
      '/usr/local/bin/antigravity',
      path.join(os.homedir(), '.local', 'bin', 'antigravity')
    );
  }

  for (const candidate of candidates) {
    try {
      if (candidate && fs.existsSync(candidate)) {
        return candidate;
      }
    } catch {
      // Ignore inaccessible paths
    }
  }

  return '';
}

function sanitizeConfig(raw: Partial<SplashConfig>): SplashConfig {
  const merged: SplashConfig = {
    ...DEFAULT_CONFIG,
    greetingPrefix:
      typeof raw.greetingPrefix === 'string'
        ? raw.greetingPrefix
        : DEFAULT_CONFIG.greetingPrefix,
    userName:
      typeof raw.userName === 'string' ? raw.userName : DEFAULT_CONFIG.userName,
    customText:
      typeof raw.customText === 'string'
        ? raw.customText
        : DEFAULT_CONFIG.customText,
    theme: VALID_THEMES.has(raw.theme as SplashThemeId)
      ? (raw.theme as SplashThemeId)
      : DEFAULT_CONFIG.theme,
    durationMs: clampDurationMs(raw.durationMs),
    displayMode: VALID_DISPLAY_MODES.has(raw.displayMode as DisplayMode)
      ? (raw.displayMode as DisplayMode)
      : DEFAULT_CONFIG.displayMode,
    audioMode: VALID_AUDIO_MODES.has(raw.audioMode as AudioMode)
      ? (raw.audioMode as AudioMode)
      : DEFAULT_CONFIG.audioMode,
    customAudioPath:
      typeof raw.customAudioPath === 'string'
        ? raw.customAudioPath
        : DEFAULT_CONFIG.customAudioPath,
    allowSkip:
      typeof raw.allowSkip === 'boolean'
        ? raw.allowSkip
        : DEFAULT_CONFIG.allowSkip,
    watcherEnabled:
      typeof raw.watcherEnabled === 'boolean'
        ? raw.watcherEnabled
        : DEFAULT_CONFIG.watcherEnabled,
    softwareRendering:
      typeof raw.softwareRendering === 'boolean'
        ? raw.softwareRendering
        : DEFAULT_CONFIG.softwareRendering,
    antigravityExePath:
      typeof raw.antigravityExePath === 'string'
        ? raw.antigravityExePath
        : DEFAULT_CONFIG.antigravityExePath,
    latinFont: VALID_LATIN_FONTS.has(raw.latinFont as LatinFontId)
      ? (raw.latinFont as LatinFontId)
      : DEFAULT_CONFIG.latinFont,
    cjkFont: VALID_CJK_FONTS.has(raw.cjkFont as CjkFontId)
      ? (raw.cjkFont as CjkFontId)
      : DEFAULT_CONFIG.cjkFont,
    wordConnect:
      typeof raw.wordConnect === 'boolean'
        ? raw.wordConnect
        : DEFAULT_CONFIG.wordConnect,
    cjkConnect:
      typeof raw.cjkConnect === 'boolean'
        ? raw.cjkConnect
        : DEFAULT_CONFIG.cjkConnect,
    transitionStyle: VALID_TRANSITION_STYLES.has(
      raw.transitionStyle as TransitionStyle
    )
      ? (raw.transitionStyle as TransitionStyle)
      : DEFAULT_CONFIG.transitionStyle,
    sparkleStyle: VALID_SPARKLE_STYLES.has(raw.sparkleStyle as SparkleStyle)
      ? (raw.sparkleStyle as SparkleStyle)
      : DEFAULT_CONFIG.sparkleStyle,
    auraStyle: VALID_AURA_STYLES.has(raw.auraStyle as AuraStyle)
      ? (raw.auraStyle as AuraStyle)
      : DEFAULT_CONFIG.auraStyle,
    revealStyle: VALID_REVEAL_STYLES.has(raw.revealStyle as RevealStyle)
      ? (raw.revealStyle as RevealStyle)
      : DEFAULT_CONFIG.revealStyle,
  };

  return merged;
}

export function loadConfig(): SplashConfig {
  try {
    if (!fs.existsSync(CONFIG_PATH)) {
      return { ...DEFAULT_CONFIG };
    }
    const content = fs.readFileSync(CONFIG_PATH, 'utf8');
    const parsed = JSON.parse(content) as Partial<SplashConfig>;
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_CONFIG };
    }
    return sanitizeConfig(parsed);
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function saveConfig(partial: Partial<SplashConfig>): SplashConfig {
  const current = loadConfig();
  const next = sanitizeConfig({ ...current, ...partial });

  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  const tempPath = path.join(
    CONFIG_DIR,
    `config.${process.pid}.${Date.now()}.tmp`
  );
  fs.writeFileSync(tempPath, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  fs.renameSync(tempPath, CONFIG_PATH);

  return next;
}

function getSafeUsername(): string {
  try {
    return os.userInfo().username || 'User';
  } catch {
    return process.env.USERNAME || process.env.USER || 'User';
  }
}

function readCustomAudioDataUri(audioPath: string): string | undefined {
  const trimmed = audioPath.trim();
  if (!trimmed) {
    return undefined;
  }

  try {
    const stat = fs.statSync(trimmed);
    if (!stat.isFile() || stat.size <= 0 || stat.size >= MAX_CUSTOM_AUDIO_BYTES) {
      return undefined;
    }

    const ext = path.extname(trimmed).toLowerCase();
    const mime = AUDIO_MIME_TYPES[ext] || 'audio/mpeg';
    const base64 = fs.readFileSync(trimmed).toString('base64');
    return `data:${mime};base64,${base64}`;
  } catch {
    return undefined;
  }
}

export function resolveConfig(cfg: SplashConfig): ResolvedSplashConfig {
  const sanitized = sanitizeConfig(cfg);
  const custom = sanitized.customText.trim();
  const resolvedText =
    custom ||
    `${sanitized.greetingPrefix.trim() || 'Welcome'} ${sanitized.userName.trim() || getSafeUsername()}`;

  const resolved: ResolvedSplashConfig = {
    ...sanitized,
    resolvedText,
  };

  if (sanitized.audioMode === 'custom' && sanitized.customAudioPath.trim()) {
    const dataUri = readCustomAudioDataUri(sanitized.customAudioPath);
    if (dataUri) {
      resolved.customAudioDataUri = dataUri;
    }
  }

  return resolved;
}

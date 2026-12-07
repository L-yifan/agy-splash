import './studio.css';
import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';
import { createSplashEngine, getThemePresets } from '../../engine';
import type {
  AudioMode,
  DisplayMode,
  ResolvedSplashConfig,
  SplashConfig,
  SplashEngineController,
  SplashPhase,
  SplashThemeId,
  ThemePalette,
} from '../../shared/types';

interface WatcherStatus {
  enabled: boolean;
  running: boolean;
  pid: number | null;
  error?: string;
}

interface StudioStatePayload {
  config?: SplashConfig;
  resolvedConfig?: ResolvedSplashConfig;
  watcherStatus?: WatcherStatus;
  detectedExePath?: string;
  configPath?: string;
}

const THEME_LABELS: Record<SplashThemeId, { title: string; desc: string }> = {
  'gemini-rainbow': {
    title: 'Gemini 彩虹',
    desc: '深邃黑底配流动彩虹霓虹手写与四色星芒',
  },
  'cyber-neon': {
    title: '赛博霓虹',
    desc: '午夜紫黑底配电光青、品红高饱和霓虹光晕',
  },
  'aurora-violet': {
    title: '极光蓝紫',
    desc: '深空靛蓝底配极光青绿、天蓝与紫粉流光',
  },
  'apple-minimal': {
    title: '纯白极简',
    desc: '纯净瓷白画布配丝滑石墨黑与钛银单色星芒',
  },
};

const PHASE_LABELS: Record<SplashPhase, string> = {
  handwriting: '手写问候',
  sparkle: 'Gemini 星芒',
  ripple: '扩散转场',
  done: '预览完成',
};

type MotionPresetId = 'crystal-portal' | 'prism-bloom' | 'classic-tunnel';

interface MotionPresetSpec {
  id: MotionPresetId;
  label: string;
  patch: Pick<
    SplashConfig,
    'transitionStyle' | 'sparkleStyle' | 'auraStyle' | 'revealStyle'
  >;
}

const MOTION_PRESETS: MotionPresetSpec[] = [
  {
    id: 'crystal-portal',
    label: '流光光门（推荐）',
    patch: {
      transitionStyle: 'ribbon',
      sparkleStyle: 'aurora',
      auraStyle: 'quad-pure',
      revealStyle: 'crystal-single',
    },
  },
  {
    id: 'prism-bloom',
    label: '极简棱镜光浪',
    patch: {
      transitionStyle: 'morph',
      sparkleStyle: 'prism',
      auraStyle: 'quad-flare',
      revealStyle: 'bloom',
    },
  },
  {
    id: 'classic-tunnel',
    label: '原版景深星环',
    patch: {
      transitionStyle: 'wings',
      sparkleStyle: 'classic',
      auraStyle: 'minimal-rim',
      revealStyle: 'tunnel',
    },
  },
];

const DEFAULT_FALLBACK_CONFIG: SplashConfig = {
  greetingPrefix: 'Welcome',
  userName: '',
  customText: '',
  theme: 'gemini-rainbow',
  latinFont: 'sacramento',
  cjkFont: 'fzshuti',
  wordConnect: true,
  cjkConnect: true,
  transitionStyle: 'ribbon',
  sparkleStyle: 'aurora',
  auraStyle: 'quad-pure',
  revealStyle: 'crystal-single',
  durationMs: 4500,
  displayMode: 'align-window',
  audioMode: 'mute',
  customAudioPath: '',
  allowSkip: true,
  watcherEnabled: false,
  softwareRendering: false,
  antigravityExePath: '',
};

function computeOptimisticResolvedText(cfg: SplashConfig, fallbackUsername = 'Developer'): string {
  const custom = cfg.customText.trim();
  if (custom) {
    return custom;
  }
  const prefix = cfg.greetingPrefix.trim() || 'Welcome';
  const name = cfg.userName.trim() || fallbackUsername;
  return `${prefix} ${name}`;
}

function getEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required element #${id}`);
  }
  return el as T;
}

const stageContainer = getEl<HTMLDivElement>('stage-container');
const phasePill = getEl<HTMLSpanElement>('phase-pill');
const metaPill = getEl<HTMLSpanElement>('meta-pill');
const stageHint = getEl<HTMLDivElement>('stage-hint');
const saveStatusPill = getEl<HTMLSpanElement>('save-status-pill');
const resolvedTextPreview = getEl<HTMLElement>('resolved-text-preview');
const actionToast = getEl<HTMLDivElement>('action-toast');

const btnReplay = getEl<HTMLButtonElement>('btn-replay');
const btnPreviewOverlay = getEl<HTMLButtonElement>('btn-preview-overlay');
const btnCreateShortcut = getEl<HTMLButtonElement>('btn-create-shortcut');
const btnApplyAudio = getEl<HTMLButtonElement>('btn-apply-audio');
const btnDetectExe = getEl<HTMLButtonElement>('btn-detect-exe');
const btnApplyExe = getEl<HTMLButtonElement>('btn-apply-exe');

const inputGreetingPrefix = getEl<HTMLInputElement>('input-greeting-prefix');
const inputUserName = getEl<HTMLInputElement>('input-user-name');
const inputCustomText = getEl<HTMLInputElement>('input-custom-text');
const themeGrid = getEl<HTMLDivElement>('theme-grid');
const presetStatusBadge = getEl<HTMLSpanElement>('preset-status-badge');
const motionPresetGroup = getEl<HTMLDivElement>('motion-preset-group');
const latinFontGroup = getEl<HTMLDivElement>('latin-font-group');
const cjkFontGroup = getEl<HTMLDivElement>('cjk-font-group');
const inputWordConnect = getEl<HTMLInputElement>('input-word-connect');
const inputCjkConnect = getEl<HTMLInputElement>('input-cjk-connect');
const transitionStyleGroup = getEl<HTMLDivElement>('transition-style-group');
const sparkleStyleGroup = getEl<HTMLDivElement>('sparkle-style-group');
const auraStyleGroup = getEl<HTMLDivElement>('aura-style-group');
const revealStyleGroup = getEl<HTMLDivElement>('reveal-style-group');
const inputDuration = getEl<HTMLInputElement>('input-duration');
const durationValue = getEl<HTMLElement>('duration-value');
const displayModeGroup = getEl<HTMLDivElement>('display-mode-group');
const inputAllowSkip = getEl<HTMLInputElement>('input-allow-skip');
const audioModeGroup = getEl<HTMLDivElement>('audio-mode-group');
const customAudioRow = getEl<HTMLDivElement>('custom-audio-row');
const inputCustomAudioPath = getEl<HTMLInputElement>('input-custom-audio-path');
const inputWatcherEnabled = getEl<HTMLInputElement>('input-watcher-enabled');
const watcherStatusBadge = getEl<HTMLSpanElement>('watcher-status-badge');
const inputExePath = getEl<HTMLInputElement>('input-exe-path');
const detectedExeHint = getEl<HTMLSpanElement>('detected-exe-hint');

let currentConfig: SplashConfig = { ...DEFAULT_FALLBACK_CONFIG };
let currentResolvedConfig: ResolvedSplashConfig = {
  ...DEFAULT_FALLBACK_CONFIG,
  resolvedText: 'Welcome Developer',
};
let detectedSystemUsername = 'Developer';
let detectedExePath = '';
let engine: SplashEngineController | null = null;
let saveDebounceTimer: number | null = null;
let toastTimer: number | null = null;
let isConnected = false;

const app = new App({ name: 'AGY Splash Studio', version: '1.0.0' }, {});

function setSaveStatus(text: string, state: 'idle' | 'ok' | 'warn' | 'error' = 'idle'): void {
  saveStatusPill.textContent = text;
  saveStatusPill.className = `status-pill status-${state}`;
}

function showToast(message: string, kind: 'ok' | 'error' = 'ok'): void {
  actionToast.textContent = message;
  actionToast.className = `action-toast toast-${kind}`;
  actionToast.hidden = false;
  if (toastTimer !== null) {
    window.clearTimeout(toastTimer);
  }
  toastTimer = window.setTimeout(() => {
    actionToast.hidden = true;
  }, 4200);
}

function updatePhaseBadge(phase: SplashPhase): void {
  phasePill.textContent = PHASE_LABELS[phase] ?? phase;
  phasePill.className = `phase-pill phase-${phase}`;
}

function buildThemeCards(): void {
  const presets: ThemePalette[] = getThemePresets();
  themeGrid.innerHTML = '';

  for (const theme of presets) {
    const meta = THEME_LABELS[theme.id] ?? { title: theme.name, desc: theme.description };
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'theme-card';
    card.dataset.themeId = theme.id;
    card.setAttribute('role', 'radio');
    card.setAttribute('aria-checked', 'false');

    const swatch = document.createElement('div');
    swatch.className = 'theme-swatch';
    swatch.style.background = `linear-gradient(90deg, ${theme.gradientStops.join(', ')})`;

    const titleRow = document.createElement('div');
    titleRow.className = 'theme-title-row';

    const nameEl = document.createElement('span');
    nameEl.className = 'theme-name';
    nameEl.textContent = meta.title;

    const checkEl = document.createElement('span');
    checkEl.className = 'theme-check';
    checkEl.textContent = '已选';

    titleRow.append(nameEl, checkEl);

    const descEl = document.createElement('span');
    descEl.className = 'theme-desc';
    descEl.textContent = meta.desc;

    card.append(swatch, titleRow, descEl);
    card.addEventListener('click', () => {
      if (currentConfig.theme === theme.id) {
        return;
      }
      applyLocalPatchAndSave({ theme: theme.id }, true);
    });

    themeGrid.appendChild(card);
  }
}

function setChoiceActive(container: HTMLElement, selector: string, attr: 'value' | 'preset', value: string): void {
  const buttons = container.querySelectorAll<HTMLButtonElement>(selector);
  buttons.forEach((btn) => {
    const active = btn.dataset[attr] === value;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-checked', active ? 'true' : 'false');
  });
}

function findMatchingPreset(cfg: SplashConfig): MotionPresetSpec | undefined {
  return MOTION_PRESETS.find(
    (preset) =>
      preset.patch.transitionStyle === cfg.transitionStyle &&
      preset.patch.sparkleStyle === cfg.sparkleStyle &&
      preset.patch.auraStyle === cfg.auraStyle &&
      preset.patch.revealStyle === cfg.revealStyle
  );
}

function updateWatcherBadge(status?: WatcherStatus): void {
  if (!status) {
    watcherStatusBadge.textContent = currentConfig.watcherEnabled ? '已启用' : '未启用';
    watcherStatusBadge.className = currentConfig.watcherEnabled
      ? 'status-pill status-ok'
      : 'status-pill status-idle';
    inputWatcherEnabled.checked = currentConfig.watcherEnabled;
    return;
  }

  inputWatcherEnabled.checked = status.enabled;
  if (status.running) {
    watcherStatusBadge.textContent = `运行中 (PID ${status.pid ?? '-'})`;
    watcherStatusBadge.className = 'status-pill status-ok';
  } else if (status.enabled) {
    watcherStatusBadge.textContent = '已启用自启（未运行）';
    watcherStatusBadge.className = 'status-pill status-warn';
  } else {
    watcherStatusBadge.textContent = '未启用';
    watcherStatusBadge.className = 'status-pill status-idle';
  }
}

function renderFormFromState(): void {
  inputGreetingPrefix.value = currentConfig.greetingPrefix;
  inputUserName.value = currentConfig.userName;
  inputCustomText.value = currentConfig.customText;

  const themeCards = themeGrid.querySelectorAll<HTMLButtonElement>('.theme-card');
  themeCards.forEach((card) => {
    const active = card.dataset.themeId === currentConfig.theme;
    card.classList.toggle('active', active);
    card.setAttribute('aria-checked', active ? 'true' : 'false');
  });

  inputDuration.value = String(currentConfig.durationMs);
  const secLabel = `${(currentConfig.durationMs / 1000).toFixed(1)}s`;
  durationValue.textContent = secLabel;
  metaPill.textContent = secLabel;

  const matchedPreset = findMatchingPreset(currentConfig);
  setChoiceActive(motionPresetGroup, '.preset-chip', 'preset', matchedPreset?.id ?? '');
  presetStatusBadge.textContent = matchedPreset
    ? `当前预设：${matchedPreset.label}`
    : '自定义混搭组合';

  setChoiceActive(latinFontGroup, '.pill-btn', 'value', currentConfig.latinFont);
  setChoiceActive(cjkFontGroup, '.pill-btn', 'value', currentConfig.cjkFont);
  inputWordConnect.checked = currentConfig.wordConnect;
  inputCjkConnect.checked = currentConfig.cjkConnect;

  setChoiceActive(transitionStyleGroup, '.pill-btn', 'value', currentConfig.transitionStyle);
  setChoiceActive(sparkleStyleGroup, '.pill-btn', 'value', currentConfig.sparkleStyle);
  setChoiceActive(auraStyleGroup, '.pill-btn', 'value', currentConfig.auraStyle);
  setChoiceActive(revealStyleGroup, '.pill-btn', 'value', currentConfig.revealStyle);

  setChoiceActive(displayModeGroup, '.seg-btn', 'value', currentConfig.displayMode);
  setChoiceActive(audioModeGroup, '.seg-btn', 'value', currentConfig.audioMode);
  customAudioRow.hidden = currentConfig.audioMode !== 'custom';
  inputCustomAudioPath.value = currentConfig.customAudioPath;

  inputAllowSkip.checked = currentConfig.allowSkip;
  stageHint.textContent = currentConfig.allowSkip
    ? '点击舞台可跳过预览'
    : '已关闭跳过（完整播放）';

  inputExePath.value = currentConfig.antigravityExePath;
  detectedExeHint.textContent = detectedExePath
    ? `自动探测路径：${detectedExePath}`
    : '自动探测路径：未找到 Antigravity.exe（请手动填写）';

  resolvedTextPreview.textContent = currentResolvedConfig.resolvedText;
}

function mountOrRestartEngine(configToPlay: ResolvedSplashConfig): void {
  updatePhaseBadge('handwriting');
  if (!engine) {
    engine = createSplashEngine({
      container: stageContainer,
      config: configToPlay,
      previewMode: true,
      onPhaseChange: (phase) => {
        updatePhaseBadge(phase);
      },
      onComplete: () => {
        updatePhaseBadge('done');
      },
    });
    engine.start();
  } else {
    engine.restart(configToPlay);
  }
}

function applyServerState(payload: StudioStatePayload | undefined, restartPreview = true): void {
  if (!payload) {
    return;
  }
  if (payload.detectedExePath !== undefined) {
    detectedExePath = payload.detectedExePath;
  }
  if (payload.config) {
    currentConfig = { ...DEFAULT_FALLBACK_CONFIG, ...payload.config };
  }
  if (payload.resolvedConfig) {
    currentResolvedConfig = { ...DEFAULT_FALLBACK_CONFIG, ...payload.resolvedConfig };
    if (!currentConfig.userName && !currentConfig.customText) {
      const prefix = currentConfig.greetingPrefix.trim() || 'Welcome';
      const resolved = currentResolvedConfig.resolvedText;
      if (resolved.startsWith(`${prefix} `)) {
        detectedSystemUsername = resolved.slice(prefix.length + 1).trim() || detectedSystemUsername;
      }
    }
  } else {
    currentResolvedConfig = {
      ...currentConfig,
      resolvedText: computeOptimisticResolvedText(currentConfig, detectedSystemUsername),
    };
  }

  renderFormFromState();
  updateWatcherBadge(payload.watcherStatus);

  if (restartPreview) {
    mountOrRestartEngine(currentResolvedConfig);
  }
}

async function persistPatch(patch: Partial<SplashConfig>, restartFromServer = false): Promise<void> {
  if (!isConnected) {
    return;
  }

  setSaveStatus('保存中...', 'warn');
  try {
    const res = await app.callServerTool({
      name: 'update_splash_config',
      arguments: patch as Record<string, unknown>,
    });

    const structured = res.structuredContent as StudioStatePayload | undefined;
    if (structured?.config && structured?.resolvedConfig) {
      currentConfig = { ...DEFAULT_FALLBACK_CONFIG, ...structured.config };
      currentResolvedConfig = { ...DEFAULT_FALLBACK_CONFIG, ...structured.resolvedConfig };
      renderFormFromState();
      if (restartFromServer) {
        mountOrRestartEngine(currentResolvedConfig);
      }
    }
    setSaveStatus('已保存', 'ok');
  } catch (err) {
    setSaveStatus('保存失败', 'error');
    showToast(err instanceof Error ? err.message : '保存配置失败', 'error');
  }
}

function applyLocalPatchAndSave(
  patch: Partial<SplashConfig>,
  immediate = false,
  restartPreview = true
): void {
  currentConfig = { ...currentConfig, ...patch };
  currentResolvedConfig = {
    ...currentConfig,
    resolvedText: computeOptimisticResolvedText(currentConfig, detectedSystemUsername),
    customAudioDataUri:
      currentConfig.audioMode === 'custom' ? currentResolvedConfig.customAudioDataUri : undefined,
  };

  renderFormFromState();
  if (restartPreview) {
    mountOrRestartEngine(currentResolvedConfig);
  }

  if (saveDebounceTimer !== null) {
    window.clearTimeout(saveDebounceTimer);
    saveDebounceTimer = null;
  }

  const needsServerAudioUri =
    patch.audioMode === 'custom' || patch.customAudioPath !== undefined;

  if (immediate) {
    void persistPatch(patch, needsServerAudioUri);
  } else {
    setSaveStatus('待保存...', 'warn');
    saveDebounceTimer = window.setTimeout(() => {
      saveDebounceTimer = null;
      void persistPatch(patch, needsServerAudioUri);
    }, 320);
  }
}

function bindPillGroup<K extends keyof SplashConfig>(
  container: HTMLElement,
  key: K
): void {
  container.querySelectorAll<HTMLButtonElement>('.pill-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const value = btn.dataset.value as SplashConfig[K] | undefined;
      if (!value || value === currentConfig[key]) {
        return;
      }
      applyLocalPatchAndSave({ [key]: value } as Partial<SplashConfig>, true);
    });
  });
}

function bindEvents(): void {
  btnReplay.addEventListener('click', () => {
    mountOrRestartEngine(currentResolvedConfig);
  });

  btnPreviewOverlay.addEventListener('click', async () => {
    btnPreviewOverlay.disabled = true;
    try {
      await app.callServerTool({
        name: 'preview_splash_overlay',
        arguments: { displayMode: currentConfig.displayMode },
      });
      showToast('已在桌面拉起真实透明覆盖层预览', 'ok');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '启动覆盖层预览失败', 'error');
    } finally {
      btnPreviewOverlay.disabled = false;
    }
  });

  inputGreetingPrefix.addEventListener('input', () => {
    applyLocalPatchAndSave({ greetingPrefix: inputGreetingPrefix.value }, false);
  });

  inputUserName.addEventListener('input', () => {
    applyLocalPatchAndSave({ userName: inputUserName.value }, false);
  });

  inputCustomText.addEventListener('input', () => {
    applyLocalPatchAndSave({ customText: inputCustomText.value }, false);
  });

  motionPresetGroup.querySelectorAll<HTMLButtonElement>('.preset-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const presetId = chip.dataset.preset as MotionPresetId | undefined;
      const preset = MOTION_PRESETS.find((item) => item.id === presetId);
      if (!preset) {
        return;
      }
      applyLocalPatchAndSave({ ...preset.patch }, true);
    });
  });

  bindPillGroup(latinFontGroup, 'latinFont' as keyof SplashConfig & 'latinFont');
  bindPillGroup(cjkFontGroup, 'cjkFont' as keyof SplashConfig & 'cjkFont');
  bindPillGroup(transitionStyleGroup, 'transitionStyle' as keyof SplashConfig & 'transitionStyle');
  bindPillGroup(sparkleStyleGroup, 'sparkleStyle' as keyof SplashConfig & 'sparkleStyle');
  bindPillGroup(auraStyleGroup, 'auraStyle' as keyof SplashConfig & 'auraStyle');
  bindPillGroup(revealStyleGroup, 'revealStyle' as keyof SplashConfig & 'revealStyle');

  inputWordConnect.addEventListener('change', () => {
    applyLocalPatchAndSave({ wordConnect: inputWordConnect.checked }, true);
  });

  inputCjkConnect.addEventListener('change', () => {
    applyLocalPatchAndSave({ cjkConnect: inputCjkConnect.checked }, true);
  });

  inputDuration.addEventListener('input', () => {
    const durationMs = Number(inputDuration.value);
    durationValue.textContent = `${(durationMs / 1000).toFixed(1)}s`;
    metaPill.textContent = durationValue.textContent;
    applyLocalPatchAndSave({ durationMs }, false);
  });

  displayModeGroup.querySelectorAll<HTMLButtonElement>('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const value = btn.dataset.value as DisplayMode | undefined;
      if (!value || value === currentConfig.displayMode) return;
      applyLocalPatchAndSave({ displayMode: value }, true, false);
    });
  });

  inputAllowSkip.addEventListener('change', () => {
    applyLocalPatchAndSave({ allowSkip: inputAllowSkip.checked }, true);
  });

  audioModeGroup.querySelectorAll<HTMLButtonElement>('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const value = btn.dataset.value as AudioMode | undefined;
      if (!value || value === currentConfig.audioMode) return;
      applyLocalPatchAndSave({ audioMode: value }, true, value !== 'custom');
    });
  });

  btnApplyAudio.addEventListener('click', () => {
    applyLocalPatchAndSave(
      { audioMode: 'custom', customAudioPath: inputCustomAudioPath.value.trim() },
      true,
      false
    );
  });

  btnCreateShortcut.addEventListener('click', async () => {
    btnCreateShortcut.disabled = true;
    try {
      const res = await app.callServerTool({
        name: 'app_manage_integration',
        arguments: { action: 'create-shortcut' },
      });
      const text = res.content?.find((item) => item.type === 'text')?.text;
      showToast(text || '桌面快捷方式已创建/更新', 'ok');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '创建快捷方式失败', 'error');
    } finally {
      btnCreateShortcut.disabled = false;
    }
  });

  inputWatcherEnabled.addEventListener('change', async () => {
    const enable = inputWatcherEnabled.checked;
    inputWatcherEnabled.disabled = true;
    watcherStatusBadge.textContent = enable ? '启动中...' : '停止中...';
    watcherStatusBadge.className = 'status-pill status-warn';

    try {
      const res = await app.callServerTool({
        name: 'app_manage_integration',
        arguments: { action: enable ? 'watcher-enable' : 'watcher-disable' },
      });
      const structured = res.structuredContent as StudioStatePayload | undefined;
      if (structured) {
        applyServerState(structured, false);
      }
      showToast(enable ? '后台进程监听已开启并加入开机自启' : '后台进程监听已关闭', 'ok');
    } catch (err) {
      inputWatcherEnabled.checked = !enable;
      updateWatcherBadge();
      showToast(err instanceof Error ? err.message : '切换后台监听失败', 'error');
    } finally {
      inputWatcherEnabled.disabled = false;
    }
  });

  btnDetectExe.addEventListener('click', () => {
    if (!detectedExePath) {
      showToast('未自动检测到 Antigravity.exe，请手动填写路径', 'error');
      return;
    }
    inputExePath.value = detectedExePath;
    applyLocalPatchAndSave({ antigravityExePath: detectedExePath }, true, false);
    showToast('已应用自动探测的 Antigravity 路径', 'ok');
  });

  btnApplyExe.addEventListener('click', () => {
    applyLocalPatchAndSave({ antigravityExePath: inputExePath.value.trim() }, true, false);
    showToast('已更新 Antigravity 路径配置', 'ok');
  });
}

function applyHostContext(ctx: ReturnType<App['getHostContext']>): void {
  if (!ctx) {
    return;
  }
  if (ctx.theme) {
    applyDocumentTheme(ctx.theme);
    document.documentElement.setAttribute('data-theme', ctx.theme);
  }
  if (ctx.styles?.variables) {
    applyHostStyleVariables(ctx.styles.variables);
  }
}

async function init(): Promise<void> {
  buildThemeCards();
  bindEvents();
  renderFormFromState();

  let hydratedFromResult = false;

  // Register handlers BEFORE app.connect() per Antigravity MCP Apps spec.
  app.ontoolinput = () => {
    setSaveStatus('加载中...', 'warn');
  };

  app.ontoolresult = (result) => {
    hydratedFromResult = true;
    setSaveStatus('已同步', 'ok');
    applyServerState(result.structuredContent as StudioStatePayload | undefined, true);
  };

  app.onhostcontextchanged = (ctx) => {
    if (ctx.theme) {
      applyDocumentTheme(ctx.theme);
      document.documentElement.setAttribute('data-theme', ctx.theme);
    }
    if (ctx.styles?.variables) {
      applyHostStyleVariables(ctx.styles.variables);
    }
  };

  try {
    await app.connect();
    isConnected = true;
    applyHostContext(app.getHostContext());

    if (!hydratedFromResult) {
      const stateRes = await app.callServerTool({
        name: 'app_get_state',
        arguments: {},
      });
      if (!hydratedFromResult) {
        applyServerState(stateRes.structuredContent as StudioStatePayload | undefined, true);
        setSaveStatus('已同步', 'ok');
      }
    }
  } catch {
    // Fallback when previewing standalone HTML outside MCP host
    setSaveStatus('离线预览', 'idle');
    mountOrRestartEngine(currentResolvedConfig);
  }
}

void init();

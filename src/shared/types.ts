export type SplashThemeId =
  | 'gemini-rainbow'
  | 'cyber-neon'
  | 'aurora-violet'
  | 'apple-minimal';

export type DisplayMode = 'align-window' | 'fullscreen';

export type AudioMode = 'mute' | 'chime' | 'custom';

export type LatinFontId = 'sacramento' | 'dancing-script' | 'allura' | 'pacifico';

export type CjkFontId = 'fzshuti' | 'stxingkai' | 'stkaiti';

export type TransitionStyle = 'ribbon' | 'morph' | 'wings';

export type SparkleStyle = 'aurora' | 'prism' | 'classic';

export type AuraStyle = 'quad-pure' | 'quad-flare' | 'minimal-rim';

export type RevealStyle =
  | 'crystal-single'
  | 'soft-iris'
  | 'whisper-echo'
  | 'bloom'
  | 'tunnel';

export type SplashPhase = 'handwriting' | 'sparkle' | 'ripple' | 'done';

export interface ThemePalette {
  id: SplashThemeId;
  name: string;
  description: string;
  bg: string;
  gradientStops: string[];
  sparkleColors: [string, string, string, string];
  glowColor: string;
  rippleAlpha: number;
  isLight: boolean;
}

export interface SplashConfig {
  greetingPrefix: string;
  userName: string;
  customText: string;
  theme: SplashThemeId;
  durationMs: number;
  displayMode: DisplayMode;
  audioMode: AudioMode;
  customAudioPath: string;
  allowSkip: boolean;
  watcherEnabled: boolean;
  /**
   * Force software rendering (`--disable-gpu`). Enabled automatically at install
   * time when the GPU subprocess cannot be created — commonly because a security
   * suite blocks child-process creation for executables installed under AppData.
   * Without it such machines hard-fail with "GPU process isn't usable. Goodbye."
   */
  softwareRendering: boolean;
  antigravityExePath: string;
  latinFont: LatinFontId;
  cjkFont: CjkFontId;
  wordConnect: boolean;
  cjkConnect: boolean;
  transitionStyle: TransitionStyle;
  sparkleStyle: SparkleStyle;
  auraStyle: AuraStyle;
  revealStyle: RevealStyle;
}

export interface ResolvedSplashConfig extends SplashConfig {
  resolvedText: string;
  customAudioDataUri?: string;
}

export interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SplashEngineOptions {
  container: HTMLElement;
  config: ResolvedSplashConfig;
  previewMode?: boolean;
  onPhaseChange?: (phase: SplashPhase) => void;
  onComplete?: (skipped: boolean) => void;
}

export interface SplashEngineController {
  start(): void;
  restart(newConfig?: ResolvedSplashConfig): void;
  skip(): void;
  destroy(): void;
}

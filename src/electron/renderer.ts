import { createSplashEngine } from '../engine';
import { ensureLatinFontLoaded, injectEmbeddedFonts } from '../engine/fonts';
import type { ResolvedSplashConfig, SplashEngineController, SplashPhase } from '../shared/types';

interface AgySplashBridge {
  getMode(): Promise<'oneshot' | 'daemon'>;
  getConfig(): Promise<ResolvedSplashConfig>;
  onPlay(handler: (config: ResolvedSplashConfig) => void): () => void;
  notifyDone(skipped: boolean): void;
  notifyPhase(phase: string): void;
}

function getBridge(): AgySplashBridge | undefined {
  return (window as unknown as { agySplash?: AgySplashBridge }).agySplash;
}

async function prewarmFonts(): Promise<void> {
  injectEmbeddedFonts();
  try {
    await Promise.all([
      ensureLatinFontLoaded('sacramento'),
      ensureLatinFontLoaded('dancing-script'),
      ensureLatinFontLoaded('allura'),
      ensureLatinFontLoaded('pacifico'),
    ]);
  } catch {
    // Non-fatal font prewarm error
  }
}

async function bootstrap(): Promise<void> {
  const bridge = getBridge();
  const container = document.getElementById('splash-root') ?? document.body;

  if (!bridge) {
    return;
  }

  let activeEngine: SplashEngineController | null = null;
  let activeRunId = 0;

  const playWithConfig = (config: ResolvedSplashConfig) => {
    activeRunId += 1;
    const runId = activeRunId;
    let doneSent = false;

    const finish = (skipped: boolean) => {
      if (doneSent || runId !== activeRunId) return;
      doneSent = true;
      if (activeEngine) {
        activeEngine.destroy();
        activeEngine = null;
      }
      bridge.notifyDone(skipped);
    };

    if (activeEngine) {
      activeEngine.destroy();
      activeEngine = null;
    }

    try {
      activeEngine = createSplashEngine({
        container,
        config,
        previewMode: false,
        onPhaseChange: (phase: SplashPhase) => {
          if (runId === activeRunId) {
            bridge.notifyPhase(phase);
          }
        },
        onComplete: (skipped: boolean) => {
          finish(skipped);
        },
      });
      activeEngine.start();
    } catch {
      finish(true);
    }
  };

  const mode = await bridge.getMode();

  if (mode === 'daemon') {
    // Pre-decode all embedded WOFF2 fonts once while hidden so cold-start playback is instant (< 20ms)
    await prewarmFonts();
    bridge.onPlay((config) => {
      playWithConfig(config);
    });
    return;
  }

  try {
    const config = await bridge.getConfig();
    playWithConfig(config);
  } catch {
    bridge.notifyDone(true);
  }
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', () => {
    void bootstrap();
  });
} else {
  void bootstrap();
}

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, ipcMain, screen } from 'electron';
import { CONFIG_DIR, detectAntigravityExePath, loadConfig, resolveConfig } from '../shared/config';
import type { ResolvedSplashConfig, WindowBounds } from '../shared/types';
import {
  type ColdStartMonitorHandle,
  disposeWindowTracker,
  getAntigravityWindowBounds,
  startColdStartMonitor,
  warmWindowTracker,
} from './window-tracker';

const LAST_BOUNDS_PATH = path.join(CONFIG_DIR, 'last-bounds.json');
const OVERLAY_LOCK_PATH = path.join(CONFIG_DIR, 'overlay.lock');
const WATCHER_PID_PATH = path.join(CONFIG_DIR, 'watcher.pid');
const DAEMON_LOG_PATH = path.join(CONFIG_DIR, 'daemon.log');
const DAEMON_COOLDOWN_MS = 8_000;

function logDaemon(message: string): void {
  try {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
    try {
      const stat = fs.statSync(DAEMON_LOG_PATH);
      if (stat.size > 64 * 1024) {
        const tail = fs.readFileSync(DAEMON_LOG_PATH, 'utf8').slice(-16 * 1024);
        fs.writeFileSync(DAEMON_LOG_PATH, tail, 'utf8');
      }
    } catch {
      // File may not exist yet
    }
    const line = `[${new Date().toISOString()}] ${message}\n`;
    fs.appendFileSync(DAEMON_LOG_PATH, line, 'utf8');
  } catch {
    // Ignore log errors
  }
}

interface CliArgs {
  preview: boolean;
  fullscreen: boolean;
  watcherDaemon: boolean;
  launchAgy: boolean;
  softwareRender: boolean;
  selftest: boolean;
  screenshotPath: string | null;
  screenshotMs: number | null;
  recordDir: string | null;
}

function parseCliArgs(argv: string[]): CliArgs {
  let preview = false;
  let fullscreen = false;
  let watcherDaemon = false;
  let launchAgy = false;
  let softwareRender = false;
  let selftest = false;
  let screenshotPath: string | null = null;
  let screenshotMs: number | null = null;
  let recordDir: string | null = null;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--record=')) {
      recordDir = arg.slice('--record='.length).trim() || null;
    } else if (arg === '--preview' || arg === '--only-overlay') {
      preview = true;
    } else if (arg === '--fullscreen') {
      fullscreen = true;
    } else if (arg === '--watcher-daemon') {
      watcherDaemon = true;
    } else if (arg === '--launch-agy') {
      launchAgy = true;
    } else if (arg === '--software-render') {
      softwareRender = true;
    } else if (arg === '--selftest') {
      selftest = true;
    } else if (arg.startsWith('--screenshot=')) {
      screenshotPath = arg.slice('--screenshot='.length).trim() || null;
    } else if (arg === '--screenshot' && i + 1 < argv.length) {
      screenshotPath = argv[i + 1].trim() || null;
      i += 1;
    } else if (arg.startsWith('--screenshot-ms=')) {
      const parsed = Number(arg.slice('--screenshot-ms='.length));
      if (Number.isFinite(parsed) && parsed >= 0) {
        screenshotMs = Math.round(parsed);
      }
    } else if (arg === '--screenshot-ms' && i + 1 < argv.length) {
      const parsed = Number(argv[i + 1]);
      if (Number.isFinite(parsed) && parsed >= 0) {
        screenshotMs = Math.round(parsed);
      }
      i += 1;
    }
  }

  return {
    preview,
    fullscreen,
    watcherDaemon,
    launchAgy,
    softwareRender,
    selftest,
    screenshotPath,
    screenshotMs,
    recordDir,
  };
}

function isValidBounds(bounds: unknown): bounds is WindowBounds {
  if (!bounds || typeof bounds !== 'object') return false;
  const b = bounds as Partial<WindowBounds>;
  return (
    typeof b.x === 'number' &&
    typeof b.y === 'number' &&
    typeof b.width === 'number' &&
    typeof b.height === 'number' &&
    Number.isFinite(b.x) &&
    Number.isFinite(b.y) &&
    b.width > 300 &&
    b.height > 200
  );
}

function isBoundsVisibleOnDisplays(bounds: WindowBounds): boolean {
  const displays = screen.getAllDisplays();
  const centerX = bounds.x + bounds.width / 2;
  const centerY = bounds.y + bounds.height / 2;
  return displays.some((d) => {
    const area = d.workArea;
    return (
      centerX >= area.x &&
      centerX <= area.x + area.width &&
      centerY >= area.y &&
      centerY <= area.y + area.height
    );
  });
}

function loadLastBounds(): WindowBounds | null {
  try {
    if (!fs.existsSync(LAST_BOUNDS_PATH)) {
      return null;
    }
    const parsed = JSON.parse(fs.readFileSync(LAST_BOUNDS_PATH, 'utf8')) as unknown;
    if (isValidBounds(parsed) && isBoundsVisibleOnDisplays(parsed)) {
      return {
        x: Math.round(parsed.x),
        y: Math.round(parsed.y),
        width: Math.round(parsed.width),
        height: Math.round(parsed.height),
      };
    }
  } catch {
    // Ignore invalid cached bounds
  }
  return null;
}

function saveLastBounds(bounds: WindowBounds): void {
  try {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
    fs.writeFileSync(LAST_BOUNDS_PATH, `${JSON.stringify(bounds, null, 2)}\n`, 'utf8');
  } catch {
    // Best-effort cache write
  }
}

function getFallbackWorkAreaBounds(): WindowBounds {
  const { workArea } = screen.getPrimaryDisplay();
  const width = Math.max(640, Math.round(workArea.width * 0.85));
  const height = Math.max(420, Math.round(workArea.height * 0.85));
  const x = Math.round(workArea.x + (workArea.width - width) / 2);
  const y = Math.round(workArea.y + (workArea.height - height) / 2);
  return { x, y, width, height };
}

function toDipBounds(win: BrowserWindow, rawBounds: WindowBounds): WindowBounds {
  if (process.platform === 'win32') {
    const dip = screen.screenToDipRect(win, rawBounds);
    return {
      x: Math.round(dip.x),
      y: Math.round(dip.y),
      width: Math.round(dip.width),
      height: Math.round(dip.height),
    };
  }
  return {
    x: Math.round(rawBounds.x),
    y: Math.round(rawBounds.y),
    width: Math.round(rawBounds.width),
    height: Math.round(rawBounds.height),
  };
}

function boundsDiffer(a: WindowBounds, b: WindowBounds): boolean {
  return (
    Math.abs(a.x - b.x) > 2 ||
    Math.abs(a.y - b.y) > 2 ||
    Math.abs(a.width - b.width) > 2 ||
    Math.abs(a.height - b.height) > 2
  );
}

function releaseOwnedFile(filePath: string, key: 'pid' | 'plain'): void {
  try {
    if (!fs.existsSync(filePath)) return;
    const raw = fs.readFileSync(filePath, 'utf8').trim();
    if (key === 'plain') {
      if (Number(raw) === process.pid) {
        fs.unlinkSync(filePath);
      }
    } else {
      const parsed = JSON.parse(raw) as { pid?: number };
      if (parsed?.pid === process.pid) {
        fs.unlinkSync(filePath);
      }
    }
  } catch {
    // Ignore cleanup errors
  }
}

function releaseOwnedLockfile(): void {
  releaseOwnedFile(OVERLAY_LOCK_PATH, 'pid');
}

function writeWatcherPid(): void {
  try {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
    fs.writeFileSync(WATCHER_PID_PATH, `${process.pid}\n`, 'utf8');
  } catch {
    // Best-effort pid file
  }
}

function releaseWatcherPid(): void {
  releaseOwnedFile(WATCHER_PID_PATH, 'plain');
}

function spawnAntigravityApp(configuredExePath: string): void {
  const exePath =
    configuredExePath.trim() && fs.existsSync(configuredExePath.trim())
      ? configuredExePath.trim()
      : detectAntigravityExePath();

  if (!exePath || !fs.existsSync(exePath)) {
    return;
  }

  const child = spawn(exePath, [], {
    detached: true,
    stdio: 'ignore',
    windowsHide: false,
  });
  child.unref();
}

function createOverlayWindow(bounds: WindowBounds): BrowserWindow {
  const win = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  return win;
}

// Isolate daemon userData BEFORE single-instance lock so `--preview` never collides with the running daemon!
const cli = parseCliArgs(process.argv.slice(1));

// Force software rendering when the GPU subprocess cannot be created. Some security
// suites deny child-process creation for executables installed under AppData, which
// makes Chromium abort with "GPU process isn't usable. Goodbye." before any window
// exists — an uncaught, unnamed, log-less failure. `disable-gpu` sidesteps it.
const softwareRenderingFromConfig = (() => {
  try {
    return loadConfig().softwareRendering === true;
  } catch {
    return false;
  }
})();
if (cli.softwareRender || (!cli.selftest && softwareRenderingFromConfig)) {
  // `--selftest` must observe the real hardware capability, so it never inherits
  // the persisted flag — otherwise a stale `softwareRendering: true` would make the
  // probe "succeed" while actually testing the fallback path.
  app.commandLine.appendSwitch('disable-gpu');
}

if (cli.watcherDaemon) {
  app.commandLine.appendSwitch('disable-http-cache');
  try {
    app.setPath('userData', path.join(CONFIG_DIR, 'watcher-userdata'));
  } catch {
    // Fallback to default userData if needed
  }
}

if (cli.selftest) {
  // Isolated profile so a running daemon can never block (or be blocked by) the probe.
  try {
    app.setPath('userData', path.join(CONFIG_DIR, 'selftest-userdata'));
  } catch {
    // Fallback to default userData if needed
  }
}

let coldStartMonitor: ColdStartMonitorHandle | null = null;

async function runWatcherDaemon(): Promise<void> {
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }

  writeWatcherPid();
  if (process.platform === 'darwin') {
    app.dock?.hide();
  }

  await app.whenReady();

  let isPlaying = false;
  let lastTriggerAt = 0;
  let activeWin: BrowserWindow | null = null;
  let activeConfig: ResolvedSplashConfig = resolveConfig(loadConfig());
  let trackerInterval: ReturnType<typeof setInterval> | null = null;
  let safetyTimer: ReturnType<typeof setTimeout> | null = null;
  let isShuttingDown = false;

  const stopTracking = () => {
    if (trackerInterval) {
      clearInterval(trackerInterval);
      trackerInterval = null;
    }
  };

  const clearSafetyTimer = () => {
    if (safetyTimer) {
      clearTimeout(safetyTimer);
      safetyTimer = null;
    }
  };

  const finishPlayback = (reason: string) => {
    if (!isPlaying && !activeWin) return;
    isPlaying = false;
    stopTracking();
    clearSafetyTimer();
    const winToClose = activeWin;
    activeWin = null;
    if (winToClose && !winToClose.isDestroyed()) {
      winToClose.destroy();
    }
    logDaemon(`DONE reason=${reason}`);
  };

  ipcMain.handle('splash:get-mode', () => 'oneshot');
  ipcMain.handle('splash:get-config', () => activeConfig);

  ipcMain.on('splash:phase', (_event, phase: unknown) => {
    logDaemon(`PHASE=${String(phase)}`);
    if (phase === 'ripple' || phase === 'done') {
      stopTracking();
    }
  });

  ipcMain.on('splash:done', (_event, skipped: unknown) => {
    finishPlayback(skipped ? 'skipped' : 'completed');
  });

  const triggerPlayback = async () => {
    if (isShuttingDown) return;
    const now = Date.now();
    if (isPlaying || now - lastTriggerAt < DAEMON_COOLDOWN_MS) {
      return;
    }

    const rawConfig = loadConfig();
    if (!rawConfig.watcherEnabled) {
      return;
    }

    lastTriggerAt = now;
    isPlaying = true;
    const resolvedConfig = resolveConfig(rawConfig);
    activeConfig = resolvedConfig;
    const isFullscreen = resolvedConfig.displayMode === 'fullscreen';

    // Fresh BrowserWindow inside the already-warm Electron daemon (~35ms, 100% reliable on Windows DWM!)
    const targetBounds = isFullscreen
      ? screen.getPrimaryDisplay().bounds
      : (loadLastBounds() ?? getFallbackWorkAreaBounds());

    let currentBounds: WindowBounds = targetBounds;
    const win = createOverlayWindow(targetBounds);
    activeWin = win;

    win.on('closed', () => {
      if (activeWin === win) {
        finishPlayback('closed');
      }
    });

    clearSafetyTimer();
    safetyTimer = setTimeout(() => {
      finishPlayback('safety-timeout');
    }, resolvedConfig.durationMs + 4000);

    try {
      await win.loadFile(path.join(__dirname, 'overlay.html'));
      if (isShuttingDown || !isPlaying || win.isDestroyed()) return;
      win.show();
      win.setAlwaysOnTop(true, 'screen-saver');
      win.moveTop();
      logDaemon(
        `PLAY_SHOWN bounds=${targetBounds.x},${targetBounds.y},${targetBounds.width}x${targetBounds.height} mode=${resolvedConfig.displayMode} dt=${Date.now() - now}ms`
      );
    } catch (err) {
      logDaemon(`PLAY_ERROR ${String(err)}`);
      finishPlayback('load-error');
      return;
    }

    // Fast 80ms async alignment using already-warmed Win32 tracker (< 5ms per poll)
    stopTracking();
    if (!isFullscreen) {
      let inFlight = false;
      const deadline = Date.now() + Math.min(resolvedConfig.durationMs * 0.78, 4500);
      trackerInterval = setInterval(async () => {
        if (!isPlaying || isShuttingDown || win.isDestroyed() || Date.now() > deadline) {
          stopTracking();
          return;
        }
        if (inFlight) return;
        inFlight = true;
        try {
          const raw = await getAntigravityWindowBounds();
          if (raw && isPlaying && !win.isDestroyed()) {
            const dip = toDipBounds(win, raw);
            if (isValidBounds(dip) && boundsDiffer(dip, currentBounds)) {
              currentBounds = dip;
              win.setBounds(dip, false);
              saveLastBounds(dip);
            }
          }
        } finally {
          inFlight = false;
        }
      }, 80);
    }
  };

  // Pre-warm Win32 window-bounds helper in background so first snap takes < 5ms
  void warmWindowTracker().then(() => {
    void getAntigravityWindowBounds().then((raw) => {
      if (raw) {
        const dip =
          process.platform === 'win32'
            ? (() => {
                const factor = screen.getPrimaryDisplay().scaleFactor || 1;
                return {
                  x: Math.round(raw.x / factor),
                  y: Math.round(raw.y / factor),
                  width: Math.round(raw.width / factor),
                  height: Math.round(raw.height / factor),
                };
              })()
            : raw;
        if (isValidBounds(dip)) {
          saveLastBounds(dip);
          logDaemon(`INITIAL_AGY_BOUNDS=${dip.x},${dip.y},${dip.width}x${dip.height}`);
        }
      } else {
        logDaemon('INITIAL_AGY_BOUNDS=none');
      }
    });
  });

  // Start ultra-low-latency (40ms Win32 Toolhelp32 snapshot) cold-start monitor
  logDaemon(`DAEMON_ARMED pid=${process.pid}`);
  coldStartMonitor = startColdStartMonitor(() => {
    logDaemon('COLD_START_DETECTED');
    void triggerPlayback();
  });
}

interface SelfTestResult {
  selftest: true;
  ok: boolean;
  electron: string;
  platform: string;
  softwareRendering: boolean;
  gpuCompositing: string;
  gpuStatus: Record<string, string>;
}

/**
 * Prints a single JSON line describing whether this runtime can actually render,
 * then exits 0 (usable) or 1 (GPU unavailable). When the GPU process cannot be
 * created at all, Chromium aborts here — no JSON is printed and the caller only
 * sees a non-zero exit code, which is precisely the signal the installer needs.
 */
async function runSelftest(): Promise<void> {
  const startedAt = Date.now();
  await app.whenReady();
  await new Promise((resolve) => setTimeout(resolve, 1200));

  let gpuStatus: Record<string, string> = {};
  try {
    gpuStatus = app.getGPUFeatureStatus() as unknown as Record<string, string>;
  } catch {
    gpuStatus = {};
  }

  const gpuCompositing = gpuStatus.gpu_compositing ?? 'unknown';
  const hardwareCompositing = /^enabled/i.test(gpuCompositing);
  // Under an explicit --software-render request, reaching this point is success.
  const softwareMode = cli.softwareRender;
  const ok = softwareMode ? true : hardwareCompositing;

  const result: SelfTestResult = {
    selftest: true,
    ok,
    electron: process.versions.electron ?? 'unknown',
    platform: process.platform,
    softwareRendering: softwareMode,
    gpuCompositing,
    gpuStatus,
  };

  logDaemon(
    `SELFTEST ok=${ok} gpu_compositing=${gpuCompositing} software=${result.softwareRendering} elapsed=${Date.now() - startedAt}ms`
  );

  try {
    process.stdout.write(`${JSON.stringify(result)}\n`);
  } catch {
    // stdout may be detached; the exit code still carries the verdict.
  }

  app.exit(ok ? 0 : 1);
}

async function runOneshot(): Promise<void> {
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }

  const rawConfig = loadConfig();
  if (cli.fullscreen) {
    rawConfig.displayMode = 'fullscreen';
  }
  const resolvedConfig: ResolvedSplashConfig = resolveConfig(rawConfig);

  await app.whenReady();

  const isFullscreen = resolvedConfig.displayMode === 'fullscreen';
  const primaryDisplay = screen.getPrimaryDisplay();
  const initialBounds = cli.recordDir
    ? { x: 40, y: 40, width: 960, height: 540 }
    : isFullscreen
      ? primaryDisplay.bounds
      : (loadLastBounds() ?? getFallbackWorkAreaBounds());

  const win = createOverlayWindow(initialBounds);

  let currentBounds: WindowBounds = initialBounds;
  let isClosing = false;
  let trackerInterval: ReturnType<typeof setInterval> | null = null;
  let safetyTimer: ReturnType<typeof setTimeout> | null = null;
  let screenshotTimer: ReturnType<typeof setTimeout> | null = null;
  let screenshotDone = false;
  let recording = false;

  const stopTracking = () => {
    if (trackerInterval) {
      clearInterval(trackerInterval);
      trackerInterval = null;
    }
  };

  const shutdown = () => {
    if (isClosing) return;
    isClosing = true;
    stopTracking();
    if (safetyTimer) {
      clearTimeout(safetyTimer);
      safetyTimer = null;
    }
    if (screenshotTimer) {
      clearTimeout(screenshotTimer);
      screenshotTimer = null;
    }
    disposeWindowTracker();
    releaseOwnedLockfile();

    if (!win.isDestroyed()) {
      win.destroy();
    }
    app.quit();
  };

  const scheduleScreenshot = () => {
    if (!cli.screenshotPath || screenshotTimer || screenshotDone) return;
    const defaultMs = Math.min(2200, Math.max(400, Math.round(resolvedConfig.durationMs * 0.45)));
    const delayMs =
      cli.screenshotMs !== null
        ? Math.max(100, Math.min(resolvedConfig.durationMs - 100, cli.screenshotMs))
        : defaultMs;

    screenshotTimer = setTimeout(async () => {
      if (isClosing || win.isDestroyed() || screenshotDone) return;
      screenshotDone = true;
      try {
        const image = await win.webContents.capturePage();
        const outPath = path.resolve(cli.screenshotPath!);
        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        fs.writeFileSync(outPath, image.toPNG());
        console.log(`SCREENSHOT_SAVED:${outPath}`);
      } catch (err) {
        console.error('Failed to capture screenshot:', err);
      }
    }, delayMs);
  };

  // Dev-only: `--record=<dir>` dumps timestamped JPEG frames (used to build the README GIF).
  const startRecording = () => {
    if (!cli.recordDir || recording) return;
    recording = true;
    const dir = path.resolve(cli.recordDir);
    fs.mkdirSync(dir, { recursive: true });
    const t0 = Date.now();
    const loop = async () => {
      while (!isClosing && !win.isDestroyed()) {
        try {
          const image = await win.webContents.capturePage();
          const ms = String(Date.now() - t0).padStart(6, '0');
          fs.writeFileSync(path.join(dir, `${ms}.jpg`), image.toJPEG(92));
        } catch {
          break;
        }
      }
    };
    void loop();
  };

  ipcMain.handle('splash:get-mode', () => 'oneshot');
  ipcMain.handle('splash:get-config', () => {
    scheduleScreenshot();
    startRecording();
    return resolvedConfig;
  });

  ipcMain.on('splash:phase', (_event, phase: unknown) => {
    if (phase === 'ripple' || phase === 'done') {
      stopTracking();
    }
  });

  ipcMain.once('splash:done', () => {
    shutdown();
  });

  win.on('closed', () => {
    shutdown();
  });

  safetyTimer = setTimeout(() => {
    shutdown();
  }, resolvedConfig.durationMs + 4000);

  // Load & show IMMEDIATELY using cached bounds (zero 700ms PowerShell blocking!)
  await win.loadFile(path.join(__dirname, 'overlay.html'));
  if (!isClosing && !win.isDestroyed()) {
    win.showInactive();
    win.setAlwaysOnTop(true, 'screen-saver');

    // In shortcut mode (`--launch-agy`), spawn Antigravity RIGHT AFTER overlay is painted -> 0ms flash!
    if (cli.launchAgy) {
      spawnAntigravityApp(rawConfig.antigravityExePath);
    }
  }

  // Background async window-bounds alignment (never blocks first paint!)
  if (!isFullscreen) {
    let trackingInFlight = false;
    const trackDeadline = Date.now() + Math.min(resolvedConfig.durationMs * 0.78, 4000);
    const pollOnce = async () => {
      if (isClosing || win.isDestroyed() || Date.now() > trackDeadline) {
        stopTracking();
        return;
      }
      if (trackingInFlight) return;
      trackingInFlight = true;
      try {
        const raw = await getAntigravityWindowBounds();
        if (raw && !isClosing && !win.isDestroyed()) {
          const dip = toDipBounds(win, raw);
          if (isValidBounds(dip) && boundsDiffer(dip, currentBounds)) {
            currentBounds = dip;
            win.setBounds(dip, false);
            saveLastBounds(dip);
          }
        }
      } finally {
        trackingInFlight = false;
      }
    };

    void pollOnce();
    trackerInterval = setInterval(() => {
      void pollOnce();
    }, 180);
  }
}

app.on('window-all-closed', () => {
  if (cli.watcherDaemon) {
    // Keep daemon alive if window is hidden; only quit if explicitly destroyed
    return;
  }
  disposeWindowTracker();
  releaseOwnedLockfile();
  app.quit();
});

const handleTermination = () => {
  coldStartMonitor?.stop();
  coldStartMonitor = null;
  disposeWindowTracker();
  releaseOwnedLockfile();
  if (cli.watcherDaemon) {
    releaseWatcherPid();
  }
  app.quit();
};

process.on('SIGINT', handleTermination);
process.on('SIGTERM', handleTermination);

// Persist unexpected failures: a daemon is a winexe, so stderr goes nowhere and a
// silent exit is indistinguishable from "never started".
process.on('uncaughtException', (err) => {
  logDaemon(`UNCAUGHT ${err?.stack ?? err?.message ?? String(err)}`);
  console.error('Uncaught exception:', err);
  app.exit(1);
});
process.on('unhandledRejection', (reason) => {
  const text =
    reason instanceof Error ? (reason.stack ?? reason.message) : String(reason);
  logDaemon(`UNHANDLED_REJECTION ${text}`);
});

const entry = cli.selftest
  ? runSelftest()
  : cli.watcherDaemon
    ? runWatcherDaemon()
    : runOneshot();
void entry.catch((err) => {
  console.error('Overlay fatal error:', err);
  logDaemon(
    `FATAL ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`
  );
  coldStartMonitor?.stop();
  disposeWindowTracker();
  releaseOwnedLockfile();
  if (cli.watcherDaemon) {
    releaseWatcherPid();
  }
  app.exit(1);
});

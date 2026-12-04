import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { CONFIG_DIR, detectAntigravityExePath, loadConfig } from '../shared/config';

const OVERLAY_LOCK_PATH = path.join(CONFIG_DIR, 'overlay.lock');
const LOCK_STALE_MS = 15_000;

interface LauncherArgs {
  preview: boolean;
  onlyOverlay: boolean;
  fullscreen: boolean;
  screenshotPath: string | null;
  screenshotMs: number | null;
}

interface OverlayLock {
  pid: number;
  startedAt: number;
}

function parseArgs(argv: string[]): LauncherArgs {
  let preview = false;
  let onlyOverlay = false;
  let fullscreen = false;
  let screenshotPath: string | null = null;
  let screenshotMs: number | null = null;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--preview') {
      preview = true;
    } else if (arg === '--only-overlay') {
      onlyOverlay = true;
    } else if (arg === '--fullscreen') {
      fullscreen = true;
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

  return { preview, onlyOverlay, fullscreen, screenshotPath, screenshotMs };
}

function isProcessAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    return code === 'EPERM';
  }
}

function isOverlayLocked(): boolean {
  try {
    if (!fs.existsSync(OVERLAY_LOCK_PATH)) {
      return false;
    }
    const raw = fs.readFileSync(OVERLAY_LOCK_PATH, 'utf8');
    const lock = JSON.parse(raw) as Partial<OverlayLock>;
    if (
      typeof lock.pid === 'number' &&
      typeof lock.startedAt === 'number' &&
      Date.now() - lock.startedAt < LOCK_STALE_MS &&
      isProcessAlive(lock.pid)
    ) {
      return true;
    }
  } catch {
    // Treat corrupt lockfile as stale
  }
  return false;
}

function writeOverlayLock(pid: number): void {
  try {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
    const lock: OverlayLock = { pid, startedAt: Date.now() };
    fs.writeFileSync(OVERLAY_LOCK_PATH, `${JSON.stringify(lock)}\n`, 'utf8');
  } catch {
    // Best-effort lock write
  }
}

function clearOverlayLockIfOwned(pid: number): void {
  try {
    if (!fs.existsSync(OVERLAY_LOCK_PATH)) return;
    const raw = fs.readFileSync(OVERLAY_LOCK_PATH, 'utf8');
    const lock = JSON.parse(raw) as Partial<OverlayLock>;
    if (lock.pid === pid) {
      fs.unlinkSync(OVERLAY_LOCK_PATH);
    }
  } catch {
    // Ignore cleanup errors
  }
}

function resolveElectronBinary(): string {
  const envPath = process.env.ELECTRON_PATH?.trim();
  if (envPath && fs.existsSync(envPath)) {
    return envPath;
  }

  const projectRoot = path.resolve(__dirname, '../..');
  const searchRoots = [projectRoot, process.cwd()];

  for (const root of searchRoots) {
    const electronPkgDir = path.join(root, 'node_modules', 'electron');
    const pathTxt = path.join(electronPkgDir, 'path.txt');
    if (fs.existsSync(pathTxt)) {
      const relBin = fs.readFileSync(pathTxt, 'utf8').trim();
      if (relBin) {
        const candidate = path.join(electronPkgDir, 'dist', relBin);
        if (fs.existsSync(candidate)) {
          return candidate;
        }
      }
    }

    const platformCandidates =
      process.platform === 'win32'
        ? [
            path.join(root, 'runtime', 'electron', 'electron.exe'),
            path.join(electronPkgDir, 'dist', 'electron.exe'),
            path.join(root, 'node_modules', '.bin', 'electron.cmd'),
          ]
        : process.platform === 'darwin'
          ? [
              path.join(root, 'runtime', 'electron', 'Electron.app', 'Contents', 'MacOS', 'Electron'),
              path.join(electronPkgDir, 'dist', 'Electron.app', 'Contents', 'MacOS', 'Electron'),
              path.join(root, 'node_modules', '.bin', 'electron'),
            ]
          : [
              path.join(root, 'runtime', 'electron', 'electron'),
              path.join(electronPkgDir, 'dist', 'electron'),
              path.join(root, 'node_modules', '.bin', 'electron'),
            ];

    for (const candidate of platformCandidates) {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
  }

  throw new Error(
    'Unable to locate Electron binary. Please run "npm install" inside the agy-splash project.'
  );
}

function launchAntigravityApp(configuredExePath: string): void {
  const exePath =
    configuredExePath.trim() && fs.existsSync(configuredExePath.trim())
      ? configuredExePath.trim()
      : detectAntigravityExePath();

  if (!exePath || !fs.existsSync(exePath)) {
    console.warn(
      'Antigravity executable not found; skipping application launch. Set antigravityExePath in ~/.agy-splash/config.json if needed.'
    );
    return;
  }

  const child = spawn(exePath, [], {
    detached: true,
    stdio: 'ignore',
    windowsHide: false,
  });
  child.unref();
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  const overlayOnly = args.preview || args.onlyOverlay;
  const config = loadConfig();

  const forwardArgs: string[] = [path.join(__dirname, 'main.js')];
  if (args.preview) forwardArgs.push('--preview');
  if (args.onlyOverlay && !args.preview) forwardArgs.push('--only-overlay');
  if (!overlayOnly) forwardArgs.push('--launch-agy');
  if (args.fullscreen) forwardArgs.push('--fullscreen');
  if (args.screenshotPath) forwardArgs.push(`--screenshot=${args.screenshotPath}`);
  if (args.screenshotMs !== null) forwardArgs.push(`--screenshot-ms=${args.screenshotMs}`);

  const waitForElectronExit = Boolean(args.screenshotPath);

  if (!isOverlayLocked()) {
    const electronBin = resolveElectronBinary();
    const childEnv: NodeJS.ProcessEnv = { ...process.env };
    delete childEnv.ELECTRON_RUN_AS_NODE;

    const child = spawn(electronBin, forwardArgs, {
      detached: !waitForElectronExit,
      stdio: waitForElectronExit ? 'inherit' : 'ignore',
      windowsHide: false,
      env: childEnv,
    });

    if (child.pid) {
      writeOverlayLock(child.pid);
    }

    if (waitForElectronExit) {
      child.on('exit', (code) => {
        if (child.pid) clearOverlayLockIfOwned(child.pid);
        process.exit(code ?? 0);
      });
      child.on('error', (err) => {
        if (child.pid) clearOverlayLockIfOwned(child.pid);
        console.error('Failed to launch Electron overlay:', err);
        process.exit(1);
      });
    } else {
      child.unref();
    }
  } else if (!overlayOnly) {
    // Overlay is already playing; still ensure Antigravity launches/focuses
    launchAntigravityApp(config.antigravityExePath);
  }
}

main();

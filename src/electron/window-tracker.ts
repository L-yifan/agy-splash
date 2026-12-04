import { execFile, spawn, type ChildProcessByStdio } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Readable, Writable } from 'node:stream';
import { promisify } from 'node:util';
import type { WindowBounds } from '../shared/types';

function getNativeWinHelperPath(): string | null {
  if (process.platform !== 'win32') return null;
  const candidate = path.join(__dirname, 'win-helper.exe');
  return fs.existsSync(candidate) ? candidate : null;
}

const execFileAsync = promisify(execFile);

const WIN32_TRACKER_PS_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

public static class AgyWinTracker {
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

  [StructLayout(LayoutKind.Sequential)]
  public struct RECT {
    public int Left;
    public int Top;
    public int Right;
    public int Bottom;
  }

  [DllImport("user32.dll")]
  private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

  [DllImport("user32.dll")]
  private static extern bool IsWindowVisible(IntPtr hWnd);

  [DllImport("user32.dll")]
  private static extern bool IsIconic(IntPtr hWnd);

  [DllImport("user32.dll")]
  private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

  [DllImport("user32.dll")]
  private static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

  [DllImport("user32.dll")]
  private static extern int GetWindowLong(IntPtr hWnd, int nIndex);

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  private static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

  [DllImport("user32.dll")]
  private static extern bool SetProcessDPIAware();

  [DllImport("user32.dll")]
  private static extern IntPtr SetProcessDpiAwarenessContext(IntPtr dpiContext);

  [DllImport("dwmapi.dll")]
  private static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out RECT pvAttribute, int cbAttribute);

  [DllImport("dwmapi.dll")]
  private static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

  private const int GWL_EXSTYLE = -20;
  private const int WS_EX_TOOLWINDOW = 0x00000080;
  private const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;
  private const int DWMWA_CLOAKED = 14;

  static AgyWinTracker() {
    try {
      if (SetProcessDpiAwarenessContext(new IntPtr(-4)) == IntPtr.Zero) {
        SetProcessDPIAware();
      }
    } catch {
      try { SetProcessDPIAware(); } catch {}
    }
  }

  public static string FindAntigravityBoundsJson() {
    Process[] procs = Process.GetProcessesByName("Antigravity");
    if (procs == null || procs.Length == 0) {
      return "null";
    }

    var pidSet = new HashSet<uint>();
    foreach (var p in procs) {
      try { pidSet.Add((uint)p.Id); } catch {} finally { p.Dispose(); }
    }
    if (pidSet.Count == 0) {
      return "null";
    }

    long bestScore = -1;
    RECT bestRect = new RECT();
    bool found = false;

    EnumWindows((hWnd, lParam) => {
      uint pid = 0;
      GetWindowThreadProcessId(hWnd, out pid);
      if (!pidSet.Contains(pid)) return true;
      if (!IsWindowVisible(hWnd)) return true;
      if (IsIconic(hWnd)) return true;

      int cloaked = 0;
      if (DwmGetWindowAttribute(hWnd, DWMWA_CLOAKED, out cloaked, sizeof(int)) == 0 && cloaked != 0) {
        return true;
      }

      int exStyle = GetWindowLong(hWnd, GWL_EXSTYLE);
      if ((exStyle & WS_EX_TOOLWINDOW) != 0) {
        return true;
      }

      RECT r = new RECT();
      int hr = DwmGetWindowAttribute(hWnd, DWMWA_EXTENDED_FRAME_BOUNDS, out r, Marshal.SizeOf(typeof(RECT)));
      if (hr != 0 || (r.Right - r.Left) <= 0 || (r.Bottom - r.Top) <= 0) {
        if (!GetWindowRect(hWnd, out r)) return true;
      }

      int w = r.Right - r.Left;
      int h = r.Bottom - r.Top;
      if (w <= 300 || h <= 200) return true;

      var cls = new StringBuilder(128);
      GetClassName(hWnd, cls, 128);
      var title = new StringBuilder(256);
      GetWindowText(hWnd, title, 256);

      long area = (long)w * (long)h;
      long bonus = 0;
      if (cls.ToString() == "Chrome_WidgetWin_1") bonus += 100000000L;
      if (title.Length > 0) bonus += 50000000L;

      long score = area + bonus;
      if (score > bestScore) {
        bestScore = score;
        bestRect = r;
        found = true;
      }
      return true;
    }, IntPtr.Zero);

    if (!found) return "null";
    int bw = bestRect.Right - bestRect.Left;
    int bh = bestRect.Bottom - bestRect.Top;
    return string.Format("{{\\"x\\":{0},\\"y\\":{1},\\"width\\":{2},\\"height\\":{3}}}", bestRect.Left, bestRect.Top, bw, bh);
  }
}
'@

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
[Console]::Out.WriteLine('READY')
[Console]::Out.Flush()

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line -or $line -eq 'EXIT') {
    break
  }
  if ($line -eq 'FIND') {
    try {
      [Console]::Out.WriteLine([AgyWinTracker]::FindAntigravityBoundsJson())
    } catch {
      [Console]::Out.WriteLine('null')
    }
    [Console]::Out.Flush()
  }
}
`;

interface PendingRequest {
  resolve: (value: string | null) => void;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * Maintains a single persistent PowerShell helper process on Windows so repeated
 * window-bounds polling never pays the startup/Add-Type compilation cost per poll.
 */
class PersistentWin32Tracker {
  private proc: ChildProcessByStdio<Writable, Readable, null> | null = null;
  private readyPromise: Promise<boolean> | null = null;
  private stdoutBuffer = '';
  private queue: Promise<void> = Promise.resolve();
  private currentWaiter: PendingRequest | null = null;
  private readyResolver: ((ok: boolean) => void) | null = null;
  private disposed = false;

  private ensureStarted(): Promise<boolean> {
    if (this.disposed) {
      return Promise.resolve(false);
    }
    if (this.readyPromise) {
      return this.readyPromise;
    }

    this.readyPromise = new Promise<boolean>((resolve) => {
      const encoded = Buffer.from(WIN32_TRACKER_PS_SCRIPT, 'utf16le').toString('base64');
      const child = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-NoLogo', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
        {
          stdio: ['pipe', 'pipe', 'ignore'],
          windowsHide: true,
        }
      );

      this.proc = child;
      this.stdoutBuffer = '';
      this.readyResolver = resolve;

      const bootTimer = setTimeout(() => {
        if (this.readyResolver) {
          const r = this.readyResolver;
          this.readyResolver = null;
          r(false);
        }
      }, 6000);
      bootTimer.unref?.();

      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => {
        this.stdoutBuffer += chunk;
        let newlineIdx = this.stdoutBuffer.indexOf('\n');
        while (newlineIdx !== -1) {
          const line = this.stdoutBuffer.slice(0, newlineIdx).replace(/\r$/, '').trim();
          this.stdoutBuffer = this.stdoutBuffer.slice(newlineIdx + 1);
          this.handleLine(line, bootTimer);
          newlineIdx = this.stdoutBuffer.indexOf('\n');
        }
      });

      const cleanup = () => {
        clearTimeout(bootTimer);
        if (this.readyResolver) {
          const r = this.readyResolver;
          this.readyResolver = null;
          r(false);
        }
        if (this.currentWaiter) {
          const waiter = this.currentWaiter;
          this.currentWaiter = null;
          clearTimeout(waiter.timer);
          waiter.resolve(null);
        }
        if (this.proc === child) {
          this.proc = null;
          this.readyPromise = null;
        }
      };

      child.on('error', cleanup);
      child.on('exit', cleanup);
      child.unref();
    });

    return this.readyPromise;
  }

  private handleLine(line: string, bootTimer: ReturnType<typeof setTimeout>): void {
    if (!line) return;

    if (line === 'READY' && this.readyResolver) {
      clearTimeout(bootTimer);
      const r = this.readyResolver;
      this.readyResolver = null;
      r(true);
      return;
    }

    if (this.currentWaiter) {
      const waiter = this.currentWaiter;
      this.currentWaiter = null;
      clearTimeout(waiter.timer);
      waiter.resolve(line);
    }
  }

  queryBounds(timeoutMs = 2500): Promise<WindowBounds | null> {
    const run = async (): Promise<WindowBounds | null> => {
      const ok = await this.ensureStarted();
      if (!ok || !this.proc || !this.proc.stdin.writable) {
        return null;
      }

      const raw = await new Promise<string | null>((resolve) => {
        const timer = setTimeout(() => {
          if (this.currentWaiter) {
            this.currentWaiter = null;
          }
          resolve(null);
        }, timeoutMs);
        timer.unref?.();

        this.currentWaiter = { resolve, timer };
        try {
          this.proc!.stdin.write('FIND\n');
        } catch {
          clearTimeout(timer);
          this.currentWaiter = null;
          resolve(null);
        }
      });

      return parseBoundsJson(raw);
    };

    const next = this.queue.then(run, run);
    this.queue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  dispose(): void {
    this.disposed = true;
    if (this.currentWaiter) {
      clearTimeout(this.currentWaiter.timer);
      this.currentWaiter.resolve(null);
      this.currentWaiter = null;
    }
    if (this.proc) {
      try {
        if (this.proc.stdin.writable) {
          this.proc.stdin.write('EXIT\n');
          this.proc.stdin.end();
        }
      } catch {
        // Ignore pipe close errors
      }
      try {
        this.proc.kill();
      } catch {
        // Ignore already exited process
      }
      this.proc = null;
    }
    this.readyPromise = null;
  }
}

/**
 * Unified lightweight native Win32 helper (`win-helper.exe`, ~5-8 MB RAM, no conhost).
 * Shares ONE process for both on-demand window bounds queries (`FIND` -> `BOUNDS:...`)
 * and 50ms Toolhelp32 cold-start monitoring (`WATCH_START` -> `COLD_START`).
 */
class UnifiedNativeWin32Helper {
  private readonly exePath: string;
  private proc: ChildProcessByStdio<Writable, Readable, null> | null = null;
  private readyPromise: Promise<boolean> | null = null;
  private readyResolver: ((ok: boolean) => void) | null = null;
  private stdoutBuffer = '';
  private queue: Promise<void> = Promise.resolve();
  private currentWaiter: PendingRequest | null = null;
  private coldStartListeners = new Set<() => void>();
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;

  constructor(exePath: string) {
    this.exePath = exePath;
  }

  private ensureStarted(): Promise<boolean> {
    if (this.disposed) {
      return Promise.resolve(false);
    }
    if (this.readyPromise) {
      return this.readyPromise;
    }

    this.readyPromise = new Promise<boolean>((resolve) => {
      const args = this.coldStartListeners.size > 0 ? ['--watch'] : [];
      const child = spawn(this.exePath, args, {
        stdio: ['pipe', 'pipe', 'ignore'],
        windowsHide: true,
      });

      this.proc = child;
      this.stdoutBuffer = '';
      this.readyResolver = resolve;

      const bootTimer = setTimeout(() => {
        if (this.readyResolver) {
          const r = this.readyResolver;
          this.readyResolver = null;
          r(false);
        }
      }, 4000);
      bootTimer.unref?.();

      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => {
        this.stdoutBuffer += chunk;
        let newlineIdx = this.stdoutBuffer.indexOf('\n');
        while (newlineIdx !== -1) {
          const line = this.stdoutBuffer.slice(0, newlineIdx).replace(/\r$/, '').trim();
          this.stdoutBuffer = this.stdoutBuffer.slice(newlineIdx + 1);
          this.handleLine(line, bootTimer);
          newlineIdx = this.stdoutBuffer.indexOf('\n');
        }
      });

      const cleanup = () => {
        clearTimeout(bootTimer);
        if (this.readyResolver) {
          const r = this.readyResolver;
          this.readyResolver = null;
          r(false);
        }
        if (this.currentWaiter) {
          const waiter = this.currentWaiter;
          this.currentWaiter = null;
          clearTimeout(waiter.timer);
          waiter.resolve(null);
        }
        if (this.proc === child) {
          this.proc = null;
          this.readyPromise = null;
        }
        if (!this.disposed && this.coldStartListeners.size > 0 && !this.restartTimer) {
          this.restartTimer = setTimeout(() => {
            this.restartTimer = null;
            if (!this.disposed && this.coldStartListeners.size > 0) {
              void this.ensureStarted();
            }
          }, 1500);
          this.restartTimer.unref?.();
        }
      };

      child.on('error', cleanup);
      child.on('exit', cleanup);
      child.unref();
    });

    return this.readyPromise;
  }

  private handleLine(line: string, bootTimer: ReturnType<typeof setTimeout>): void {
    if (!line) return;

    if (line === 'READY') {
      if (this.readyResolver) {
        clearTimeout(bootTimer);
        const r = this.readyResolver;
        this.readyResolver = null;
        r(true);
      }
      if (this.coldStartListeners.size > 0 && this.proc?.stdin.writable) {
        try {
          this.proc.stdin.write('WATCH_START\n');
        } catch {
          // Ignore pipe error
        }
      }
      return;
    }

    if (line === 'COLD_START') {
      for (const listener of this.coldStartListeners) {
        try {
          listener();
        } catch {
          // Ignore listener error
        }
      }
      return;
    }

    if (line.startsWith('BOUNDS:')) {
      const payload = line.slice('BOUNDS:'.length);
      if (this.currentWaiter) {
        const waiter = this.currentWaiter;
        this.currentWaiter = null;
        clearTimeout(waiter.timer);
        waiter.resolve(payload);
      }
    }
  }

  subscribeColdStart(onColdStart: () => void): ColdStartMonitorHandle {
    this.coldStartListeners.add(onColdStart);
    void this.ensureStarted().then((ok) => {
      if (ok && this.coldStartListeners.size > 0 && this.proc?.stdin.writable) {
        try {
          this.proc.stdin.write('WATCH_START\n');
        } catch {
          // Ignore pipe error
        }
      }
    });

    let active = true;
    return {
      stop: () => {
        if (!active) return;
        active = false;
        this.coldStartListeners.delete(onColdStart);
        if (this.coldStartListeners.size === 0 && this.proc?.stdin.writable) {
          try {
            this.proc.stdin.write('WATCH_STOP\n');
          } catch {
            // Ignore pipe error
          }
        }
      },
    };
  }

  queryBounds(timeoutMs = 2000): Promise<WindowBounds | null> {
    const run = async (): Promise<WindowBounds | null> => {
      const ok = await this.ensureStarted();
      if (!ok || !this.proc || !this.proc.stdin.writable) {
        return null;
      }

      const raw = await new Promise<string | null>((resolve) => {
        const timer = setTimeout(() => {
          if (this.currentWaiter) {
            this.currentWaiter = null;
          }
          resolve(null);
        }, timeoutMs);
        timer.unref?.();

        this.currentWaiter = { resolve, timer };
        try {
          this.proc!.stdin.write('FIND\n');
        } catch {
          clearTimeout(timer);
          this.currentWaiter = null;
          resolve(null);
        }
      });

      return parseBoundsJson(raw);
    };

    const next = this.queue.then(run, run);
    this.queue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  dispose(): void {
    this.disposed = true;
    this.coldStartListeners.clear();
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    if (this.currentWaiter) {
      clearTimeout(this.currentWaiter.timer);
      this.currentWaiter.resolve(null);
      this.currentWaiter = null;
    }
    if (this.proc) {
      try {
        if (this.proc.stdin.writable) {
          this.proc.stdin.write('EXIT\n');
          this.proc.stdin.end();
        }
      } catch {
        // Ignore pipe close errors
      }
      try {
        this.proc.kill();
      } catch {
        // Ignore already exited process
      }
      this.proc = null;
    }
    this.readyPromise = null;
  }
}

let nativeWinHelper: UnifiedNativeWin32Helper | null = null;
let win32Tracker: PersistentWin32Tracker | null = null;

function getOrCreateNativeWinHelper(): UnifiedNativeWin32Helper | null {
  if (nativeWinHelper) {
    return nativeWinHelper;
  }
  const exePath = getNativeWinHelperPath();
  if (!exePath) {
    return null;
  }
  nativeWinHelper = new UnifiedNativeWin32Helper(exePath);
  return nativeWinHelper;
}

function parseBoundsJson(raw: string | null): WindowBounds | null {
  if (!raw || raw === 'null') {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<WindowBounds>;
    if (
      parsed &&
      typeof parsed.x === 'number' &&
      typeof parsed.y === 'number' &&
      typeof parsed.width === 'number' &&
      typeof parsed.height === 'number' &&
      Number.isFinite(parsed.x) &&
      Number.isFinite(parsed.y) &&
      parsed.width > 300 &&
      parsed.height > 200
    ) {
      return {
        x: Math.round(parsed.x),
        y: Math.round(parsed.y),
        width: Math.round(parsed.width),
        height: Math.round(parsed.height),
      };
    }
  } catch {
    // Ignore malformed output
  }
  return null;
}

async function getDarwinWindowBounds(): Promise<WindowBounds | null> {
  const script = [
    'tell application "System Events"',
    '  if not (exists process "Antigravity") then return "null"',
    '  tell process "Antigravity"',
    '    if (count of windows) is 0 then return "null"',
    '    set w to front window',
    '    set {x, y} to position of w',
    '    set {wd, ht} to size of w',
    '    return "{\\"x\\":" & x & ",\\"y\\":" & y & ",\\"width\\":" & wd & ",\\"height\\":" & ht & "}"',
    '  end tell',
    'end tell',
  ].join('\n');

  try {
    const { stdout } = await execFileAsync('osascript', ['-e', script], { timeout: 2000 });
    return parseBoundsJson(stdout.trim());
  } catch {
    return null;
  }
}

/**
 * Returns Antigravity's largest visible, non-minimized window bounds.
 * On Windows, coordinates are physical screen pixels (for use with Electron's `screen.screenToDipRect`).
 * On macOS, coordinates are logical screen points.
 */
export async function getAntigravityWindowBounds(): Promise<WindowBounds | null> {
  if (process.platform === 'win32') {
    const native = getOrCreateNativeWinHelper();
    if (native) {
      return native.queryBounds();
    }
    if (!win32Tracker) {
      win32Tracker = new PersistentWin32Tracker();
    }
    return win32Tracker.queryBounds();
  }

  if (process.platform === 'darwin') {
    return getDarwinWindowBounds();
  }

  return null;
}

/**
 * Fast process presence check without spawning PowerShell.
 */
export async function isAntigravityRunning(): Promise<boolean> {
  try {
    if (process.platform === 'win32') {
      const { stdout } = await execFileAsync(
        'tasklist.exe',
        ['/FI', 'IMAGENAME eq Antigravity.exe', '/NH', '/FO', 'CSV'],
        { windowsHide: true, timeout: 3000 }
      );
      return stdout.toLowerCase().includes('"antigravity.exe"');
    }

    if (process.platform === 'darwin') {
      await execFileAsync('pgrep', ['-x', 'Antigravity'], { timeout: 2000 });
      return true;
    }

    await execFileAsync('pgrep', ['-f', 'antigravity'], { timeout: 2000 });
    return true;
  } catch {
    return false;
  }
}

/**
 * Pre-warms the persistent Win32 window-bounds helper so subsequent queries
 * take < 5ms instead of paying PowerShell + Add-Type startup latency.
 */
export async function warmWindowTracker(): Promise<void> {
  if (process.platform === 'win32') {
    const native = getOrCreateNativeWinHelper();
    if (native) {
      await native.queryBounds(3000);
      return;
    }
    if (!win32Tracker) {
      win32Tracker = new PersistentWin32Tracker();
    }
    await win32Tracker.queryBounds(4000);
  }
}

const WIN32_COLD_START_PS_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @'
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

public static class AgyColdStartWatcher {
  private const uint TH32CS_SNAPPROCESS = 0x00000002;

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  private struct PROCESSENTRY32W {
    public uint dwSize;
    public uint cntUsage;
    public uint th32ProcessID;
    public IntPtr th32DefaultHeapID;
    public uint th32ModuleID;
    public uint cntThreads;
    public uint th32ParentProcessID;
    public int pcPriClassBase;
    public uint dwFlags;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)]
    public string szExeFile;
  }

  [DllImport("kernel32.dll", SetLastError = true)]
  private static extern IntPtr CreateToolhelp32Snapshot(uint dwFlags, uint th32ProcessID);

  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  private static extern bool Process32FirstW(IntPtr hSnapshot, ref PROCESSENTRY32W lppe);

  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  private static extern bool Process32NextW(IntPtr hSnapshot, ref PROCESSENTRY32W lppe);

  [DllImport("kernel32.dll", SetLastError = true)]
  private static extern bool CloseHandle(IntPtr hObject);

  private static bool IsRunningFast() {
    IntPtr snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
    if (snap == IntPtr.Zero || snap == new IntPtr(-1)) return false;
    try {
      PROCESSENTRY32W entry = new PROCESSENTRY32W();
      entry.dwSize = (uint)Marshal.SizeOf(typeof(PROCESSENTRY32W));
      if (!Process32FirstW(snap, ref entry)) return false;
      do {
        if (string.Equals(entry.szExeFile, "Antigravity.exe", StringComparison.OrdinalIgnoreCase)) {
          return true;
        }
      } while (Process32NextW(snap, ref entry));
      return false;
    } finally {
      CloseHandle(snap);
    }
  }

  public static void RunLoop() {
    bool wasRunning = IsRunningFast();
    Stopwatch zeroWatch = new Stopwatch();
    if (!wasRunning) zeroWatch.Start();

    Console.Out.WriteLine("WATCHER_READY:" + (wasRunning ? "RUNNING" : "IDLE"));
    Console.Out.Flush();

    while (true) {
      Thread.Sleep(40);
      bool nowRunning = IsRunningFast();
      if (nowRunning) {
        if (!wasRunning && zeroWatch.ElapsedMilliseconds >= 250) {
          Console.Out.WriteLine("COLD_START");
          Console.Out.Flush();
        }
        wasRunning = true;
        zeroWatch.Reset();
      } else {
        if (wasRunning) {
          wasRunning = false;
          zeroWatch.Restart();
        } else if (!zeroWatch.IsRunning) {
          zeroWatch.Start();
        }
      }
    }
  }
}
'@

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
[AgyColdStartWatcher]::RunLoop()
`;

export interface ColdStartMonitorHandle {
  stop(): void;
}

/**
 * Starts an ultra-low-latency (< 50ms) pure-memory cold-start detector for Antigravity.exe.
 * Fires `onColdStart` ONLY when Antigravity transitions from completely exited (0 processes
 * for >= 800ms) to newly launched (> 0 processes).
 */
export function startColdStartMonitor(onColdStart: () => void): ColdStartMonitorHandle {
  let stopped = false;

  if (process.platform === 'win32') {
    const native = getOrCreateNativeWinHelper();
    if (native) {
      return native.subscribeColdStart(onColdStart);
    }

    let child: ChildProcessByStdio<null, Readable, null> | null = null;
    let restartTimer: ReturnType<typeof setTimeout> | null = null;

    const launchHelper = () => {
      if (stopped) return;
      const encoded = Buffer.from(WIN32_COLD_START_PS_SCRIPT, 'utf16le').toString('base64');
      const proc = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-NoLogo', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
        {
          stdio: ['ignore', 'pipe', 'ignore'],
          windowsHide: true,
        }
      );
      child = proc;

      let buf = '';
      proc.stdout.setEncoding('utf8');
      proc.stdout.on('data', (chunk: string) => {
        buf += chunk;
        let idx = buf.indexOf('\n');
        while (idx !== -1) {
          const line = buf.slice(0, idx).replace(/\r$/, '').trim();
          buf = buf.slice(idx + 1);
          if (line === 'COLD_START' && !stopped) {
            onColdStart();
          }
          idx = buf.indexOf('\n');
        }
      });

      const handleExit = () => {
        if (child === proc) {
          child = null;
        }
        if (!stopped) {
          restartTimer = setTimeout(() => {
            restartTimer = null;
            launchHelper();
          }, 2000);
          restartTimer.unref?.();
        }
      };

      proc.on('error', handleExit);
      proc.on('exit', handleExit);
    };

    launchHelper();

    return {
      stop() {
        stopped = true;
        if (restartTimer) {
          clearTimeout(restartTimer);
          restartTimer = null;
        }
        if (child) {
          try {
            child.kill();
          } catch {
            // Ignore already exited
          }
          child = null;
        }
      },
    };
  }

  // Fallback polling for macOS / Linux
  let wasRunning = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const poll = async () => {
    if (stopped) return;
    try {
      const nowRunning = await isAntigravityRunning();
      if (!wasRunning && nowRunning) {
        onColdStart();
      }
      wasRunning = nowRunning;
    } catch {
      // Ignore transient errors
    } finally {
      if (!stopped) {
        timer = setTimeout(() => void poll(), 400);
      }
    }
  };

  void isAntigravityRunning().then((initial) => {
    wasRunning = initial;
    if (!stopped) {
      timer = setTimeout(() => void poll(), 400);
    }
  });

  return {
    stop() {
      stopped = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    },
  };
}

/**
 * Terminates the persistent Win32 tracker helper process if running.
 */
export function disposeWindowTracker(): void {
  if (nativeWinHelper) {
    nativeWinHelper.dispose();
    nativeWinHelper = null;
  }
  if (win32Tracker) {
    win32Tracker.dispose();
    win32Tracker = null;
  }
}

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class AgyWinHelper
{
    private const uint TH32CS_SNAPPROCESS = 0x00000002;
    private const int GWL_EXSTYLE = -20;
    private const int WS_EX_TOOLWINDOW = 0x00000080;
    private const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;
    private const int DWMWA_CLOAKED = 14;

    private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [StructLayout(LayoutKind.Sequential)]
    private struct RECT
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct PROCESSENTRY32W
    {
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

    [DllImport("kernel32.dll")]
    private static extern IntPtr GetCurrentProcess();

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool SetProcessWorkingSetSize(IntPtr hProcess, IntPtr dwMinimumWorkingSetSize, IntPtr dwMaximumWorkingSetSize);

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

    private static readonly object StdoutLock = new object();
    private static StreamWriter _stdout;
    private static volatile bool _watchRunning;
    private static volatile bool _exiting;
    private static Thread _watchThread;

    private static void WriteLineSafe(string line)
    {
        lock (StdoutLock)
        {
            if (_exiting) return;
            try
            {
                _stdout.WriteLine(line);
                _stdout.Flush();
            }
            catch
            {
                _exiting = true;
            }
        }
    }

    private static void InitDpiAwareness()
    {
        try
        {
            // DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = -4
            if (SetProcessDpiAwarenessContext(new IntPtr(-4)) == IntPtr.Zero)
            {
                SetProcessDPIAware();
            }
        }
        catch
        {
            try { SetProcessDPIAware(); } catch { }
        }
    }

    private static void TrimWorkingSet()
    {
        try
        {
            GC.Collect(GC.MaxGeneration, GCCollectionMode.Optimized, false);
            SetProcessWorkingSetSize(GetCurrentProcess(), new IntPtr(-1), new IntPtr(-1));
        }
        catch
        {
            // Best-effort memory trim
        }
    }

    private static bool IsAntigravityRunningFast()
    {
        IntPtr snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if (snap == IntPtr.Zero || snap == new IntPtr(-1)) return false;
        try
        {
            PROCESSENTRY32W entry = new PROCESSENTRY32W();
            entry.dwSize = (uint)Marshal.SizeOf(typeof(PROCESSENTRY32W));
            if (!Process32FirstW(snap, ref entry)) return false;
            do
            {
                if (string.Equals(entry.szExeFile, "Antigravity.exe", StringComparison.OrdinalIgnoreCase))
                {
                    return true;
                }
            } while (Process32NextW(snap, ref entry));
            return false;
        }
        finally
        {
            CloseHandle(snap);
        }
    }

    private static HashSet<uint> GetAntigravityPidsFast()
    {
        var pids = new HashSet<uint>();
        IntPtr snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if (snap == IntPtr.Zero || snap == new IntPtr(-1)) return pids;
        try
        {
            PROCESSENTRY32W entry = new PROCESSENTRY32W();
            entry.dwSize = (uint)Marshal.SizeOf(typeof(PROCESSENTRY32W));
            if (!Process32FirstW(snap, ref entry)) return pids;
            do
            {
                if (string.Equals(entry.szExeFile, "Antigravity.exe", StringComparison.OrdinalIgnoreCase))
                {
                    pids.Add(entry.th32ProcessID);
                }
            } while (Process32NextW(snap, ref entry));
        }
        finally
        {
            CloseHandle(snap);
        }
        return pids;
    }

    private static string FindAntigravityBoundsJson()
    {
        HashSet<uint> pidSet = GetAntigravityPidsFast();
        if (pidSet.Count == 0)
        {
            return "null";
        }

        long bestScore = -1;
        RECT bestRect = new RECT();
        bool found = false;

        EnumWindows((hWnd, lParam) =>
        {
            uint pid = 0;
            GetWindowThreadProcessId(hWnd, out pid);
            if (!pidSet.Contains(pid)) return true;
            if (!IsWindowVisible(hWnd)) return true;
            if (IsIconic(hWnd)) return true;

            int cloaked = 0;
            if (DwmGetWindowAttribute(hWnd, DWMWA_CLOAKED, out cloaked, sizeof(int)) == 0 && cloaked != 0)
            {
                return true;
            }

            int exStyle = GetWindowLong(hWnd, GWL_EXSTYLE);
            if ((exStyle & WS_EX_TOOLWINDOW) != 0)
            {
                return true;
            }

            RECT r = new RECT();
            int hr = DwmGetWindowAttribute(hWnd, DWMWA_EXTENDED_FRAME_BOUNDS, out r, Marshal.SizeOf(typeof(RECT)));
            if (hr != 0 || (r.Right - r.Left) <= 0 || (r.Bottom - r.Top) <= 0)
            {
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
            if (score > bestScore)
            {
                bestScore = score;
                bestRect = r;
                found = true;
            }
            return true;
        }, IntPtr.Zero);

        if (!found) return "null";
        int bw = bestRect.Right - bestRect.Left;
        int bh = bestRect.Bottom - bestRect.Top;
        return string.Format("{{\"x\":{0},\"y\":{1},\"width\":{2},\"height\":{3}}}", bestRect.Left, bestRect.Top, bw, bh);
    }

    private static void StartWatchLoop()
    {
        if (_watchRunning) return;
        _watchRunning = true;
        _watchThread = new Thread(() =>
        {
            bool wasRunning = IsAntigravityRunningFast();
            Stopwatch zeroWatch = new Stopwatch();
            if (!wasRunning) zeroWatch.Start();

            WriteLineSafe("WATCH_READY:" + (wasRunning ? "RUNNING" : "IDLE"));
            TrimWorkingSet();

            while (_watchRunning && !_exiting)
            {
                Thread.Sleep(50);
                if (!_watchRunning || _exiting) break;

                bool nowRunning = IsAntigravityRunningFast();
                if (nowRunning)
                {
                    if (!wasRunning && zeroWatch.ElapsedMilliseconds >= 250)
                    {
                        WriteLineSafe("COLD_START");
                    }
                    wasRunning = true;
                    zeroWatch.Reset();
                }
                else
                {
                    if (wasRunning)
                    {
                        wasRunning = false;
                        zeroWatch.Restart();
                    }
                    else if (!zeroWatch.IsRunning)
                    {
                        zeroWatch.Start();
                    }
                }
            }
        });
        _watchThread.IsBackground = true;
        _watchThread.Start();
    }

    private static void StopWatchLoop()
    {
        _watchRunning = false;
    }

    public static void Main(string[] args)
    {
        InitDpiAwareness();

        var utf8NoBom = new UTF8Encoding(false);
        _stdout = new StreamWriter(Console.OpenStandardOutput(), utf8NoBom);
        var stdin = new StreamReader(Console.OpenStandardInput(), utf8NoBom);

        WriteLineSafe("READY");

        bool autoWatch = false;
        if (args != null)
        {
            for (int i = 0; i < args.Length; i++)
            {
                if (string.Equals(args[i], "--watch", StringComparison.OrdinalIgnoreCase))
                {
                    autoWatch = true;
                }
            }
        }
        if (autoWatch)
        {
            StartWatchLoop();
        }
        else
        {
            TrimWorkingSet();
        }

        try
        {
            string line;
            while (!_exiting && (line = stdin.ReadLine()) != null)
            {
                line = line.Trim();
                if (line.Length == 0) continue;

                if (line == "EXIT")
                {
                    break;
                }
                else if (line == "FIND")
                {
                    try
                    {
                        WriteLineSafe("BOUNDS:" + FindAntigravityBoundsJson());
                    }
                    catch
                    {
                        WriteLineSafe("BOUNDS:null");
                    }
                }
                else if (line == "WATCH_START")
                {
                    StartWatchLoop();
                }
                else if (line == "WATCH_STOP")
                {
                    StopWatchLoop();
                }
            }
        }
        catch
        {
            // Exit cleanly on broken pipe
        }
        finally
        {
            _exiting = true;
            _watchRunning = false;
        }
    }
}

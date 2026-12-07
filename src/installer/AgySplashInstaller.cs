using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace AgySplashInstallerApp
{
    public class InstallerForm : Form
    {
        private const string AppVersion = "1.0.0";
        private const string ElectronVersion = "35.7.5";
        private const string PayloadResourceName = "agy-splash-payload.zip";

        private TextBox _txtInstallDir;
        private CheckBox _chkWatcher;
        private CheckBox _chkShortcut;
        private Button _btnInstall;
        private Button _btnUninstall;
        private Button _btnBrowse;
        private ProgressBar _progressBar;
        private TextBox _txtLog;
        private Label _lblStatus;
        private bool _busy;

        [DllImport("user32.dll")]
        private static extern bool SetProcessDPIAware();

        public InstallerForm()
        {
            Text = "AGY Splash Installer v" + AppVersion;
            Size = new Size(640, 500);
            MinimumSize = new Size(600, 470);
            StartPosition = FormStartPosition.CenterScreen;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            BackColor = Color.FromArgb(15, 17, 23);
            ForeColor = Color.FromArgb(236, 240, 248);
            Font = new Font("Microsoft YaHei UI", 9.5f, FontStyle.Regular);

            BuildUi();
        }

        private void BuildUi()
        {
            var headerPanel = new Panel
            {
                Dock = DockStyle.Top,
                Height = 82,
                BackColor = Color.FromArgb(22, 26, 36),
                Padding = new Padding(20, 14, 20, 12)
            };

            var lblTitle = new Label
            {
                Text = "AGY Splash  v" + AppVersion,
                Font = new Font("Microsoft YaHei UI", 16f, FontStyle.Bold),
                ForeColor = Color.FromArgb(124, 184, 255),
                AutoSize = true,
                Location = new Point(20, 14)
            };

            var lblSub = new Label
            {
                Text = "Apple Hello 风格霓虹手写与 Gemini 星芒开屏启动动画（Antigravity 插件）",
                Font = new Font("Microsoft YaHei UI", 9.2f, FontStyle.Regular),
                ForeColor = Color.FromArgb(165, 176, 198),
                AutoSize = true,
                Location = new Point(22, 48)
            };

            headerPanel.Controls.Add(lblTitle);
            headerPanel.Controls.Add(lblSub);
            Controls.Add(headerPanel);

            int y = 98;

            var lblDir = new Label
            {
                Text = "安装目录（含精简 Electron 渲染运行时与原生 Win32 监听助手）：",
                ForeColor = Color.FromArgb(210, 218, 232),
                AutoSize = true,
                Location = new Point(22, y)
            };
            Controls.Add(lblDir);
            y += 24;

            string defaultDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "agy-splash"
            );

            _txtInstallDir = new TextBox
            {
                Text = defaultDir,
                Location = new Point(22, y),
                Size = new Size(492, 26),
                BackColor = Color.FromArgb(26, 30, 42),
                ForeColor = Color.White,
                BorderStyle = BorderStyle.FixedSingle
            };
            Controls.Add(_txtInstallDir);

            _btnBrowse = new Button
            {
                Text = "浏览...",
                Location = new Point(522, y - 1),
                Size = new Size(80, 28),
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(38, 45, 62),
                ForeColor = Color.White
            };
            _btnBrowse.FlatAppearance.BorderColor = Color.FromArgb(70, 82, 108);
            _btnBrowse.Click += OnBrowseClick;
            Controls.Add(_btnBrowse);
            y += 38;

            string pluginDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
                ".gemini\\config\\plugins\\agy-splash"
            );
            var lblPlugin = new Label
            {
                Text = "AGY 插件目录：" + pluginDir,
                ForeColor = Color.FromArgb(148, 160, 184),
                AutoSize = true,
                Location = new Point(22, y)
            };
            Controls.Add(lblPlugin);
            y += 28;

            _chkWatcher = new CheckBox
            {
                Text = "启用开机静默后台监听（直接点击 Antigravity 官方图标即可秒触发动画）",
                Checked = true,
                AutoSize = true,
                Location = new Point(22, y),
                ForeColor = Color.FromArgb(230, 236, 246)
            };
            Controls.Add(_chkWatcher);
            y += 28;

            _chkShortcut = new CheckBox
            {
                Text = "创建桌面快捷方式 Antigravity (Splash)（零后台常驻模式入口）",
                Checked = false,
                AutoSize = true,
                Location = new Point(22, y),
                ForeColor = Color.FromArgb(210, 218, 232)
            };
            Controls.Add(_chkShortcut);
            y += 36;

            _lblStatus = new Label
            {
                Text = "就绪。点击“一键安装 / 更新”开始部署（保留已有 ~/.agy-splash/config.json 配置）。",
                ForeColor = Color.FromArgb(132, 212, 172),
                AutoSize = true,
                Location = new Point(22, y)
            };
            Controls.Add(_lblStatus);
            y += 22;

            _progressBar = new ProgressBar
            {
                Location = new Point(22, y),
                Size = new Size(580, 14),
                Minimum = 0,
                Maximum = 100,
                Value = 0
            };
            Controls.Add(_progressBar);
            y += 24;

            _txtLog = new TextBox
            {
                Location = new Point(22, y),
                Size = new Size(580, 108),
                Multiline = true,
                ReadOnly = true,
                ScrollBars = ScrollBars.Vertical,
                BackColor = Color.FromArgb(10, 12, 18),
                ForeColor = Color.FromArgb(182, 196, 218),
                BorderStyle = BorderStyle.FixedSingle,
                Font = new Font("Consolas", 8.8f)
            };
            Controls.Add(_txtLog);
            y += 120;

            _btnInstall = new Button
            {
                Text = "一键安装 / 更新",
                Location = new Point(22, y),
                Size = new Size(180, 36),
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(59, 130, 246),
                ForeColor = Color.White,
                Font = new Font("Microsoft YaHei UI", 10f, FontStyle.Bold)
            };
            _btnInstall.FlatAppearance.BorderSize = 0;
            _btnInstall.Click += OnInstallClick;
            Controls.Add(_btnInstall);

            _btnUninstall = new Button
            {
                Text = "卸载 AGY Splash",
                Location = new Point(214, y),
                Size = new Size(150, 36),
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(52, 34, 42),
                ForeColor = Color.FromArgb(255, 166, 178)
            };
            _btnUninstall.FlatAppearance.BorderColor = Color.FromArgb(120, 56, 70);
            _btnUninstall.Click += OnUninstallClick;
            Controls.Add(_btnUninstall);

            var btnClose = new Button
            {
                Text = "关闭",
                Location = new Point(512, y),
                Size = new Size(90, 36),
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(38, 45, 62),
                ForeColor = Color.White
            };
            btnClose.FlatAppearance.BorderColor = Color.FromArgb(70, 82, 108);
            btnClose.Click += delegate { Close(); };
            Controls.Add(btnClose);
        }

        private void OnBrowseClick(object sender, EventArgs e)
        {
            using (var dlg = new FolderBrowserDialog())
            {
                dlg.Description = "选择 AGY Splash 安装目录";
                dlg.SelectedPath = _txtInstallDir.Text;
                if (dlg.ShowDialog() == DialogResult.OK && !string.IsNullOrWhiteSpace(dlg.SelectedPath))
                {
                    _txtInstallDir.Text = dlg.SelectedPath;
                }
            }
        }

        private void SetBusy(bool busy)
        {
            _busy = busy;
            _btnInstall.Enabled = !busy;
            _btnUninstall.Enabled = !busy;
            _btnBrowse.Enabled = !busy;
            _txtInstallDir.Enabled = !busy;
            _chkWatcher.Enabled = !busy;
            _chkShortcut.Enabled = !busy;
        }

        private void Log(string message)
        {
            if (InvokeRequired)
            {
                Invoke(new Action<string>(Log), message);
                return;
            }
            _txtLog.AppendText("[" + DateTime.Now.ToString("HH:mm:ss") + "] " + message + Environment.NewLine);
        }

        private void SetStatus(string status, int progress)
        {
            if (InvokeRequired)
            {
                Invoke(new Action<string, int>(SetStatus), status, progress);
                return;
            }
            _lblStatus.Text = status;
            if (progress >= 0 && progress <= 100)
            {
                _progressBar.Value = progress;
            }
        }

        private void OnInstallClick(object sender, EventArgs e)
        {
            if (_busy) return;
            string installDir = _txtInstallDir.Text.Trim();
            if (string.IsNullOrEmpty(installDir))
            {
                MessageBox.Show("请指定有效的安装目录。", "提示", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }

            bool enableWatcher = _chkWatcher.Checked;
            bool createShortcut = _chkShortcut.Checked;

            SetBusy(true);
            _txtLog.Clear();

            var worker = new Thread(() =>
            {
                try
                {
                    RunInstall(installDir, enableWatcher, createShortcut);
                    Invoke(new Action(() =>
                    {
                        string howToSee = enableWatcher
                            ? "后台冷启动监听已启用：重启 Antigravity 后，点击官方图标即可看到开屏动画。"
                            : "未启用后台监听：请用桌面快捷方式 \"Antigravity (Splash)\" 启动以查看开屏动画。";
                        SetBusy(false);
                        MessageBox.Show(
                            "AGY Splash v" + AppVersion + " 安装完成！\n\n" + howToSee +
                            "\n\n侧边栏可打开 AGY Splash Studio 调整字体与动效。" +
                            "\n若动画未出现，请查看 %USERPROFILE%\\.agy-splash\\daemon.log。",
                            "安装成功",
                            MessageBoxButtons.OK,
                            MessageBoxIcon.Information
                        );
                    }));
                }
                catch (Exception ex)
                {
                    Log("ERROR: " + ex.Message);
                    SetStatus("安装失败：" + ex.Message, 0);
                    Invoke(new Action(() =>
                    {
                        SetBusy(false);
                        MessageBox.Show("安装过程中发生错误：\n\n" + ex.Message, "安装失败", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    }));
                }
            });
            worker.IsBackground = true;
            worker.Start();
        }

        private void OnUninstallClick(object sender, EventArgs e)
        {
            if (_busy) return;
            var confirm = MessageBox.Show(
                "确定要卸载 AGY Splash 吗？\n\n这会停止后台监听、移除插件目录与桌面快捷方式，但会保留你的 ~/.agy-splash/config.json 配置。",
                "确认卸载",
                MessageBoxButtons.YesNo,
                MessageBoxIcon.Question
            );
            if (confirm != DialogResult.Yes) return;

            string installDir = _txtInstallDir.Text.Trim();
            SetBusy(true);
            _txtLog.Clear();

            var worker = new Thread(() =>
            {
                try
                {
                    RunUninstall(installDir);
                    Invoke(new Action(() =>
                    {
                        SetBusy(false);
                        MessageBox.Show("AGY Splash 已卸载完成。", "卸载完成", MessageBoxButtons.OK, MessageBoxIcon.Information);
                    }));
                }
                catch (Exception ex)
                {
                    Log("ERROR: " + ex.Message);
                    SetStatus("卸载失败：" + ex.Message, 0);
                    Invoke(new Action(() =>
                    {
                        SetBusy(false);
                        MessageBox.Show("卸载失败：\n\n" + ex.Message, "错误", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    }));
                }
            });
            worker.IsBackground = true;
            worker.Start();
        }

        private void RunPowerShellFile(string scriptPath, string extraArgs)
        {
            var psi = new ProcessStartInfo
            {
                FileName = "powershell.exe",
                Arguments = "-NoProfile -ExecutionPolicy Bypass -File \"" + scriptPath + "\" " + extraArgs,
                UseShellExecute = false,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                CreateNoWindow = true
            };
            using (var proc = Process.Start(psi))
            {
                string stdout = proc.StandardOutput.ReadToEnd();
                string stderr = proc.StandardError.ReadToEnd();
                proc.WaitForExit(25000);
                if (!string.IsNullOrWhiteSpace(stdout)) Log(stdout.Trim());
                if (!string.IsNullOrWhiteSpace(stderr)) Log("STDERR: " + stderr.Trim());
                if (proc.ExitCode != 0)
                {
                    throw new Exception("PowerShell 脚本退出码 " + proc.ExitCode);
                }
            }
        }

        private void ExtractZipOverwrite(string zipPath, string destDir)
        {
            Directory.CreateDirectory(destDir);
            using (var archive = ZipFile.OpenRead(zipPath))
            {
                foreach (var entry in archive.Entries)
                {
                    string targetPath = Path.GetFullPath(Path.Combine(destDir, entry.FullName));
                    if (!targetPath.StartsWith(Path.GetFullPath(destDir), StringComparison.OrdinalIgnoreCase))
                    {
                        continue;
                    }
                    if (string.IsNullOrEmpty(entry.Name))
                    {
                        Directory.CreateDirectory(targetPath);
                        continue;
                    }
                    Directory.CreateDirectory(Path.GetDirectoryName(targetPath));
                    entry.ExtractToFile(targetPath, true);
                }
            }
        }

        private void EnsureElectronRuntime(string installDir)
        {
            string runtimeDir = Path.Combine(installDir, "runtime\\electron");
            string electronExe = Path.Combine(runtimeDir, "electron.exe");
            if (File.Exists(electronExe))
            {
                Log("已检测到现有 Electron 运行时：" + electronExe);
                return;
            }

            // Check if portable runtime sits next to the installer .exe
            string exeDir = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
            string siblingRuntime = Path.Combine(exeDir, "runtime\\electron");
            if (File.Exists(Path.Combine(siblingRuntime, "electron.exe")))
            {
                Log("正在复制本地同目录 Electron 运行时...");
                CopyDirectory(siblingRuntime, runtimeDir);
                return;
            }

            ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072 | (SecurityProtocolType)768 | SecurityProtocolType.Tls;

            string[] urls = new[]
            {
                "https://npmmirror.com/mirrors/electron/v" + ElectronVersion + "/electron-v" + ElectronVersion + "-win32-x64.zip",
                "https://github.com/electron/electron/releases/download/v" + ElectronVersion + "/electron-v" + ElectronVersion + "-win32-x64.zip"
            };

            string tempZip = Path.Combine(Path.GetTempPath(), "agy-splash-electron-" + ElectronVersion + ".zip");
            Exception lastErr = null;
            bool downloaded = false;

            foreach (string url in urls)
            {
                try
                {
                    Log("正在下载 Electron v" + ElectronVersion + " 运行时：" + url);
                    SetStatus("正在下载 Electron 渲染运行时（首次约 108 MB）...", 25);

                    var req = (HttpWebRequest)WebRequest.Create(url);
                    req.UserAgent = "AGY-Splash-Installer/" + AppVersion;
                    req.Timeout = 30000;
                    req.ReadWriteTimeout = 60000;

                    using (var resp = (HttpWebResponse)req.GetResponse())
                    using (var stream = resp.GetResponseStream())
                    using (var fs = File.Create(tempZip))
                    {
                        long total = resp.ContentLength;
                        byte[] buf = new byte[65536];
                        long received = 0;
                        int read;
                        int lastPct = -1;
                        while ((read = stream.Read(buf, 0, buf.Length)) > 0)
                        {
                            fs.Write(buf, 0, read);
                            received += read;
                            if (total > 0)
                            {
                                int pct = (int)(received * 100 / total);
                                if (pct != lastPct && pct % 2 == 0)
                                {
                                    lastPct = pct;
                                    int barVal = 25 + (pct * 45 / 100);
                                    SetStatus(
                                        string.Format("正在下载 Electron 运行时：{0}% ({1:F1} / {2:F1} MB)",
                                            pct, received / 1048576.0, total / 1048576.0),
                                        barVal
                                    );
                                }
                            }
                        }
                    }

                    downloaded = true;
                    Log("Electron 运行时下载完成。");
                    break;
                }
                catch (Exception ex)
                {
                    lastErr = ex;
                    Log("镜像下载失败，尝试备用源：" + ex.Message);
                    try { if (File.Exists(tempZip)) File.Delete(tempZip); } catch { }
                }
            }

            if (!downloaded)
            {
                throw new Exception("无法下载 Electron 运行时。请检查网络，或直接下载 Release 中的零依赖便携包（windows-portable.zip）。详情：" + (lastErr != null ? lastErr.Message : "unknown"));
            }

            SetStatus("正在解压 Electron 运行时...", 72);
            Log("正在解压 Electron 运行时到 " + runtimeDir);
            ExtractZipOverwrite(tempZip, runtimeDir);
            try { File.Delete(tempZip); } catch { }
        }

        private static void CopyDirectory(string sourceDir, string destDir)
        {
            Directory.CreateDirectory(destDir);
            foreach (string file in Directory.GetFiles(sourceDir))
            {
                File.Copy(file, Path.Combine(destDir, Path.GetFileName(file)), true);
            }
            foreach (string dir in Directory.GetDirectories(sourceDir))
            {
                CopyDirectory(dir, Path.Combine(destDir, Path.GetFileName(dir)));
            }
        }

        private void RunInstall(string installDir, bool enableWatcher, bool createShortcut)
        {
            SetStatus("停止旧后台监听进程（如有）...", 5);
            string existingWatcherScript = Path.Combine(installDir, "scripts\\manage-watcher.ps1");
            if (File.Exists(existingWatcherScript))
            {
                try { RunPowerShellFile(existingWatcherScript, "-Action disable"); } catch { }
            }

            SetStatus("正在解压 AGY Splash 核心程序...", 15);
            Log("目标安装目录：" + installDir);
            Directory.CreateDirectory(installDir);

            string tempPayload = Path.Combine(Path.GetTempPath(), "agy-splash-payload-" + Guid.NewGuid().ToString("N") + ".zip");
            try
            {
                using (var resStream = Assembly.GetExecutingAssembly().GetManifestResourceStream(PayloadResourceName))
                {
                    if (resStream == null)
                    {
                        throw new Exception("安装包内嵌载荷缺失：" + PayloadResourceName);
                    }
                    using (var fs = File.Create(tempPayload))
                    {
                        resStream.CopyTo(fs);
                    }
                }
                ExtractZipOverwrite(tempPayload, installDir);
                Log("核心文件与原生 Win32 助手解压完成。");
            }
            finally
            {
                try { if (File.Exists(tempPayload)) File.Delete(tempPayload); } catch { }
            }

            EnsureElectronRuntime(installDir);

            SetStatus("正在注册 Antigravity 插件...", 82);
            string installScript = Path.Combine(installDir, "scripts\\install-portable.ps1");
            string args = "-Silent";
            if (enableWatcher) args += " -EnableWatcher";
            if (createShortcut) args += " -CreateShortcut";

            try
            {
                RunPowerShellFile(installScript, args);
            }
            catch (Exception ex)
            {
                throw new Exception(
                    "插件注册或后台监听启动失败：" + ex.Message +
                    "\n\n若日志中出现 \"GPU process isn't usable\"，说明安全软件拦截了 Electron 的 GPU 子进程创建，" +
                    "这在把程序装在 AppData 目录下时最常见。请把安装目录改到 AppData 之外（例如 D:\\Apps\\agy-splash）后重试。",
                    ex
                );
            }

            SetStatus("安装完成！重启 Antigravity 即可生效。", 100);
            Log("全部步骤已完成。");
            Log("日志位于：%USERPROFILE%\\.agy-splash\\daemon.log");
        }

        private void RunUninstall(string installDir)
        {
            SetStatus("正在停止后台监听并移除插件...", 30);
            string uninstallScript = Path.Combine(installDir, "scripts\\uninstall-portable.ps1");
            if (File.Exists(uninstallScript))
            {
                RunPowerShellFile(uninstallScript, "");
            }
            else
            {
                string pluginDir = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
                    ".gemini\\config\\plugins\\agy-splash"
                );
                if (Directory.Exists(pluginDir))
                {
                    Directory.Delete(pluginDir, true);
                    Log("已删除插件目录：" + pluginDir);
                }
            }

            SetStatus("正在清理安装目录...", 75);
            if (!string.IsNullOrEmpty(installDir) && Directory.Exists(installDir))
            {
                try
                {
                    Directory.Delete(installDir, true);
                    Log("已删除安装目录：" + installDir);
                }
                catch (Exception ex)
                {
                    Log("部分文件正被占用，请重启后手动删除：" + ex.Message);
                }
            }

            SetStatus("卸载完成。", 100);
        }

        [STAThread]
        public static void Main()
        {
            try { SetProcessDPIAware(); } catch { }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new InstallerForm());
        }
    }
}

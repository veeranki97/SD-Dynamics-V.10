using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

namespace SDDynamicsLauncher
{
    static class Program
    {
        [STAThread]
        static void Main()
        {
            string baseDir = Path.GetFullPath(AppDomain.CurrentDomain.BaseDirectory).TrimEnd('\\');
            string sysDir = Path.Combine(baseDir, "_system");
            string serverJs = Path.Combine(sysDir, "server.js");
            string portFile = Path.Combine(sysDir, "data", "port.txt");

            if (!File.Exists(serverJs))
            {
                MessageBox.Show(
                    "Could not find _system\\server.js.\nPlease reinstall SD Dynamics.",
                    "SD Dynamics",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
                return;
            }

            string mutexName = "Local\\SDDynamicsTray_" + ShortHash(baseDir.ToLowerInvariant());
            bool createdNew = false;
            using (var mutex = new Mutex(true, mutexName, out createdNew))
            {
                if (!createdNew)
                {
                    // Already running in tray: just reopen the app window on the active port
                    int existingPort = ReadPort(portFile, 47371);
                    if (!IsHealthy(existingPort) && existingPort != 47371 && IsHealthy(47371))
                        existingPort = 47371;
                    OpenAppWindow("http://127.0.0.1:" + existingPort);
                    return;
                }

                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new TrayAppContext(baseDir, sysDir, serverJs, portFile));
            }
        }

        internal static string ShortHash(string s)
        {
            using (var sha = SHA256.Create())
            {
                byte[] b = sha.ComputeHash(Encoding.UTF8.GetBytes(s));
                var sb = new StringBuilder();
                for (int i = 0; i < 8; i++) sb.Append(b[i].ToString("x2"));
                return sb.ToString();
            }
        }

        internal static int ReadPort(string portFile, int fallback)
        {
            try
            {
                if (File.Exists(portFile))
                {
                    int p;
                    if (int.TryParse(File.ReadAllText(portFile).Trim(), out p) && p > 0 && p < 65536)
                        return p;
                }
            }
            catch { }
            return fallback;
        }

        internal static bool IsHealthy(int port)
        {
            try
            {
                var req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + "/api/health");
                req.Timeout = 450;
                req.ReadWriteTimeout = 450;
                using (var resp = (HttpWebResponse)req.GetResponse())
                {
                    return ((int)resp.StatusCode) >= 200 && ((int)resp.StatusCode) < 400;
                }
            }
            catch
            {
                return false;
            }
        }

        internal static string TryGetBackupFolder(int port)
        {
            try
            {
                var req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + "/api/backup-folder");
                req.Timeout = 1000;
                req.ReadWriteTimeout = 1000;
                using (var resp = (HttpWebResponse)req.GetResponse())
                using (var sr = new StreamReader(resp.GetResponseStream()))
                {
                    string json = sr.ReadToEnd();
                    var m = Regex.Match(json, "\"(effectivePath|path|folder)\"\\s*:\\s*\"((?:\\\\.|[^\"])*)\"");
                    if (m.Success)
                    {
                        string val = m.Groups[2].Value.Replace("\\\\", "\\").Replace("\\/", "/");
                        if (!string.IsNullOrWhiteSpace(val) && Directory.Exists(val)) return val;
                    }
                }
            }
            catch { }
            string fallback = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "SDDynamics Backups");
            try { if (!Directory.Exists(fallback)) Directory.CreateDirectory(fallback); } catch { }
            return fallback;
        }

        internal static string FindNode()
        {
            string appDir = AppDomain.CurrentDomain.BaseDirectory;
            string[] candidates = new[]
            {
                // Prefer portable Node bundled beside the app (guarantees exact ABI match with better-sqlite3!)
                Path.Combine(appDir, @"node\node.exe"),
                Path.Combine(appDir, @"_system\portable-node\node.exe"),
                @"C:\Program Files\nodejs\node.exe",
                @"C:\Program Files (x86)\nodejs\node.exe",
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Programs\nodejs\node.exe")
            };
            foreach (var c in candidates)
            {
                if (File.Exists(c)) return c;
            }
            try
            {
                var psi = new ProcessStartInfo
                {
                    FileName = "where.exe",
                    Arguments = "node",
                    UseShellExecute = false,
                    RedirectStandardOutput = true,
                    CreateNoWindow = true
                };
                using (var p = Process.Start(psi))
                {
                    string outTxt = p.StandardOutput.ReadToEnd().Trim();
                    p.WaitForExit(2000);
                    if (!string.IsNullOrEmpty(outTxt))
                    {
                        string first = outTxt.Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries)[0].Trim();
                        if (File.Exists(first)) return first;
                    }
                }
            }
            catch { }
            return null;
        }

        internal static void OpenAppWindow(string url)
        {
            string[] browsers = new[]
            {
                @"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
                @"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
                @"C:\Program Files\Google\Chrome\Application\chrome.exe",
                @"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Google\Chrome\Application\chrome.exe")
            };
            foreach (var b in browsers)
            {
                if (File.Exists(b))
                {
                    try
                    {
                        Process.Start(new ProcessStartInfo
                        {
                            FileName = b,
                            Arguments = "--app=" + url,
                            UseShellExecute = true
                        });
                        return;
                    }
                    catch { }
                }
            }
            Process.Start(new ProcessStartInfo { FileName = url, UseShellExecute = true });
        }
    }

    sealed class TrayAppContext : ApplicationContext
    {
        private readonly string _baseDir;
        private readonly string _sysDir;
        private readonly string _serverJs;
        private readonly string _portFile;
        private readonly NotifyIcon _tray;
        private Process _serverProc;
        private int _port;

        public TrayAppContext(string baseDir, string sysDir, string serverJs, string portFile)
        {
            _baseDir = baseDir;
            _sysDir = sysDir;
            _serverJs = serverJs;
            _portFile = portFile;
            _port = Program.ReadPort(_portFile, 47371);

            Icon icon = null;
            string icoPath = Path.Combine(_sysDir, "app-icon.ico");
            try
            {
                if (File.Exists(icoPath)) icon = new Icon(icoPath);
                else icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            }
            catch { icon = SystemIcons.Application; }

            var menu = new ContextMenuStrip();
            var openItem = new ToolStripMenuItem("Open SD Dynamics");
            openItem.Font = new Font(openItem.Font, FontStyle.Bold);
            openItem.Click += (s, e) => OpenApp();

            var backupsItem = new ToolStripMenuItem("Open Backups Folder");
            backupsItem.Click += (s, e) => OpenBackups();

            var restartItem = new ToolStripMenuItem("Restart Server");
            restartItem.Click += (s, e) => RestartServer(true);

            var exitItem = new ToolStripMenuItem("Stop && Exit");
            exitItem.Click += (s, e) => ExitApp();

            menu.Items.Add(openItem);
            menu.Items.Add(backupsItem);
            menu.Items.Add(restartItem);
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add(exitItem);

            _tray = new NotifyIcon
            {
                Icon = icon ?? SystemIcons.Application,
                Text = "SD Dynamics (Running)",
                ContextMenuStrip = menu,
                Visible = true
            };
            _tray.DoubleClick += (s, e) => OpenApp();

            if (!EnsureServerRunning(true))
            {
                _tray.Visible = false;
                _tray.Dispose();
                Environment.Exit(0);
                return;
            }

            _tray.Text = "SD Dynamics — Running on port " + _port;
            OpenApp();
            try
            {
                _tray.ShowBalloonTip(2500, "SD Dynamics", "Running in the background on port " + _port + ". Right-click this tray icon to reopen, restart, or exit.", ToolTipIcon.Info);
            }
            catch { }
        }

        private bool EnsureServerRunning(bool showDialogs)
        {
            _port = Program.ReadPort(_portFile, 47371);
            if (Program.IsHealthy(_port)) return true;

            string nodeExe = Program.FindNode();
            if (nodeExe == null)
            {
                if (showDialogs)
                {
                    MessageBox.Show(
                        "Node.js is not installed on this computer.\nPlease install Node.js LTS from https://nodejs.org and try again.",
                        "SD Dynamics - Node.js Required",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Warning
                    );
                }
                return false;
            }

            try
            {
                // Pass full path to server.js so updaters can identify THIS instance accurately
                var psi = new ProcessStartInfo
                {
                    FileName = nodeExe,
                    Arguments = "\"" + _serverJs + "\"",
                    WorkingDirectory = _sysDir,
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    WindowStyle = ProcessWindowStyle.Hidden
                };
                _serverProc = Process.Start(psi);
            }
            catch (Exception ex)
            {
                if (showDialogs)
                {
                    MessageBox.Show(
                        "Failed to start SD Dynamics server:\n" + ex.Message,
                        "SD Dynamics",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error
                    );
                }
                return false;
            }

            for (int i = 0; i < 60; i++)
            {
                Thread.Sleep(250);
                _port = Program.ReadPort(_portFile, 47371);
                if (Program.IsHealthy(_port)) return true;
                if (_port != 47371 && Program.IsHealthy(47371)) { _port = 47371; return true; }
            }

            if (showDialogs)
            {
                MessageBox.Show(
                    "SD Dynamics server is still starting or failed to respond on port " + _port + ".\nTry again in a moment.",
                    "SD Dynamics",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Warning
                );
            }
            return false;
        }

        private void OpenApp()
        {
            _port = Program.ReadPort(_portFile, 47371);
            if (!Program.IsHealthy(_port))
            {
                EnsureServerRunning(true);
            }
            Program.OpenAppWindow("http://127.0.0.1:" + _port);
        }

        private void OpenBackups()
        {
            string dir = Program.TryGetBackupFolder(_port);
            try { Process.Start(new ProcessStartInfo { FileName = "explorer.exe", Arguments = "\"" + dir + "\"", UseShellExecute = true }); }
            catch { }
        }

        private void StopOwnServer()
        {
            try
            {
                if (_serverProc != null && !_serverProc.HasExited)
                {
                    _serverProc.Kill();
                    _serverProc.WaitForExit(2000);
                }
            }
            catch { }
            _serverProc = null;

            // Also stop any node.exe running THIS exact server.js path (in case started before tray launched)
            try
            {
                string escaped = _serverJs.Replace("'", "''");
                var psi = new ProcessStartInfo
                {
                    FileName = "powershell.exe",
                    Arguments = "-NoProfile -WindowStyle Hidden -Command \"Get-CimInstance Win32_Process -Filter \\\"Name='node.exe'\\\" | Where-Object { $_.CommandLine -like '*" + escaped + "*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }\"",
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    WindowStyle = ProcessWindowStyle.Hidden
                };
                using (var p = Process.Start(psi)) { p.WaitForExit(4000); }
            }
            catch { }
        }

        private void RestartServer(bool notify)
        {
            _tray.Text = "SD Dynamics — Restarting...";
            StopOwnServer();
            Thread.Sleep(600);
            bool ok = EnsureServerRunning(false);
            _tray.Text = ok ? ("SD Dynamics — Running on port " + _port) : "SD Dynamics — Server stopped";
            if (notify)
            {
                try
                {
                    _tray.ShowBalloonTip(2000, "SD Dynamics", ok ? ("Server restarted on port " + _port + ".") : "Could not restart server. Click Open SD Dynamics to retry.", ok ? ToolTipIcon.Info : ToolTipIcon.Warning);
                }
                catch { }
            }
        }

        private void CloseAppWindows()
        {
            // Close Edge/Chrome --app windows pointing at THIS port OR titled "SD Dynamics"
            try
            {
                string urlNeedle = "127.0.0.1:" + _port;
                string psCmd =
                    "$procs = Get-CimInstance Win32_Process -Filter \"Name='msedge.exe' OR Name='chrome.exe'\" -ErrorAction SilentlyContinue; " +
                    "foreach ($bp in $procs) { if ([string]$bp.CommandLine -match '--app=' -and ([string]$bp.CommandLine).Contains('" + urlNeedle + "')) { Stop-Process -Id $bp.ProcessId -Force -ErrorAction SilentlyContinue } }; " +
                    "Get-Process -Name msedge,chrome -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -like '*SD Dynamics*' } | ForEach-Object { try { $_.CloseMainWindow() | Out-Null } catch {} }";
                var psi = new ProcessStartInfo
                {
                    FileName = "powershell.exe",
                    Arguments = "-NoProfile -WindowStyle Hidden -Command \"" + psCmd + "\"",
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    WindowStyle = ProcessWindowStyle.Hidden
                };
                using (var p = Process.Start(psi)) { p.WaitForExit(4000); }
            }
            catch { }
        }

        private void ExitApp()
        {
            CloseAppWindows();
            StopOwnServer();
            _tray.Visible = false;
            _tray.Dispose();
            ExitThread();
        }
    }
}

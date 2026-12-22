using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Threading;
using System.Windows.Forms;

namespace SDDynamicsLauncher
{
    static class Program
    {
        [STAThread]
        static void Main()
        {
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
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

            int port = ReadPort(portFile, 47371);

            if (!IsHealthy(port))
            {
                string nodeExe = FindNode();
                if (nodeExe == null)
                {
                    MessageBox.Show(
                        "Node.js is not installed on this computer.\nPlease install Node.js LTS from https://nodejs.org and try again.",
                        "SD Dynamics - Node.js Required",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Warning
                    );
                    return;
                }

                try
                {
                    var psi = new ProcessStartInfo
                    {
                        FileName = nodeExe,
                        Arguments = "server.js",
                        WorkingDirectory = sysDir,
                        UseShellExecute = false,
                        CreateNoWindow = true,
                        WindowStyle = ProcessWindowStyle.Hidden
                    };
                    Process.Start(psi);
                }
                catch (Exception ex)
                {
                    MessageBox.Show(
                        "Failed to start SD Dynamics server:\n" + ex.Message,
                        "SD Dynamics",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error
                    );
                    return;
                }

                // Wait up to 15 seconds for server to become healthy
                bool ready = false;
                for (int i = 0; i < 60; i++)
                {
                    Thread.Sleep(250);
                    port = ReadPort(portFile, 47371);
                    if (IsHealthy(port)) { ready = true; break; }
                    if (port != 47371 && IsHealthy(47371)) { port = 47371; ready = true; break; }
                }

                if (!ready)
                {
                    MessageBox.Show(
                        "SD Dynamics server is still starting or failed to respond on port " + port + ".\nTry again in a moment.",
                        "SD Dynamics",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Warning
                    );
                    return;
                }
            }

            string url = "http://127.0.0.1:" + port;
            OpenAppWindow(url);
        }

        static int ReadPort(string portFile, int fallback)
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

        static bool IsHealthy(int port)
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

        static string FindNode()
        {
            string[] candidates = new[]
            {
                @"C:\Program Files\nodejs\node.exe",
                @"C:\Program Files (x86)\nodejs\node.exe",
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Programs\nodejs\node.exe")
            };
            foreach (var c in candidates)
            {
                if (File.Exists(c)) return c;
            }
            // Check PATH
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

        static void OpenAppWindow(string url)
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
}

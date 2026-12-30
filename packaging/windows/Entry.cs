using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Management;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Project Wallpaper")]
[assembly: AssemblyDescription("使用本地项目壁纸打开 ChatGPT")]
[assembly: AssemblyProduct("Project Wallpaper")]

static class Entry
{
    const string Title = "ChatGPT · 项目壁纸";
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr window, int command);

    static Process CurrentClient()
    {
        int session = Process.GetCurrentProcess().SessionId;
        using (var query = new ManagementObjectSearcher(
            "SELECT ProcessId FROM Win32_Process WHERE Name='ChatGPT.exe' AND SessionId=" + session +
            " AND NOT CommandLine LIKE '%--type=%' AND NOT CommandLine LIKE '%--user-data-dir=%'"))
        using (var results = query.Get())
        {
            foreach (ManagementObject item in results)
            using (item)
            {
                try { return Process.GetProcessById(Convert.ToInt32(item["ProcessId"])); }
                catch (ArgumentException) { } // The app finished quitting.
            }
        }
        return null;
    }

    static void Activate(Process app)
    {
        if (app == null || app.HasExited) return;
        IntPtr window = app.MainWindowHandle;
        if (window == IntPtr.Zero)
        {
            // The original single-instance app handles activation from its tray.
            Process.Start(app.MainModule.FileName);
            return;
        }
        if (IsIconic(window)) ShowWindowAsync(window, 9);
        SetForegroundWindow(window);
    }

    static int Run(bool check)
    {
        string dir = AppDomain.CurrentDomain.BaseDirectory;
        string node = Path.Combine(dir, "node.exe");
        if (!Path.IsPathRooted(node) || !File.Exists(node))
            throw new FileNotFoundException("缺少运行文件，请重新安装项目壁纸。");
        bool first;
        using (var mutex = new Mutex(true, @"Local\Rvosy.ProjectWallpaper.Desktop", out first))
        {
            if (!check && !first)
            {
                using (var app = CurrentClient()) Activate(app);
                return 0;
            }
            while (!check)
            {
                using (var app = CurrentClient())
                {
                    if (app == null) break;
                    if (MessageBox.Show("ChatGPT 已经打开。请先保存工作，从系统托盘完全退出 ChatGPT，再点“重试”。\n\n点“取消”会保留当前窗口。", Title,
                        MessageBoxButtons.RetryCancel, MessageBoxIcon.Information) != DialogResult.Retry) return 0;
                }
            }

            var info = new ProcessStartInfo(node, "desktop/launcher.mjs" + (check ? " --check" : ""))
            {
                WorkingDirectory = dir, UseShellExecute = false, CreateNoWindow = true
            };
            using (var runtime = Process.Start(info))
            {
                runtime.WaitForExit();
                if (runtime.ExitCode != 0 && !check)
                    MessageBox.Show("项目壁纸未能连接。请确认已完全退出 ChatGPT。\n日志位置：" +
                        Path.Combine(Environment.GetEnvironmentVariable("PROJECT_WALLPAPER_HOME") ??
                            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ProjectWallpaper"),
                            "desktop.log"),
                        Title, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return runtime.ExitCode;
            }
        }
    }

    [STAThread]
    static int Main(string[] args)
    {
        if (args.Length == 1 && args[0] == "--pick-folder")
        {
            try
            {
                string selected = WallpaperFolderPicker.Choose(
                    Convert.ToInt32(Environment.GetEnvironmentVariable("WP_CLIENT")),
                    Environment.GetEnvironmentVariable("WP_INITIAL"));
                if (selected != null)
                    using (var writer = new StreamWriter(Console.OpenStandardOutput(), new System.Text.UTF8Encoding(false)))
                        writer.Write(selected);
                return 0;
            }
            catch (Exception error)
            {
                using (var writer = new StreamWriter(Console.OpenStandardError(), new System.Text.UTF8Encoding(false)))
                    writer.Write(error.Message);
                return 1;
            }
        }
        if (args.Length > 0 && (args[0] == "--links" || args[0] == "--unlink" || args[0] == "--legacy"))
            return Links.Execute(args);
        bool check = args.Length == 1 && args[0] == "--check";
        try { return Run(check); }
        catch (Exception error)
        {
            if (!check) MessageBox.Show(error.Message, Title, MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }
}

using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Text;
using System.Windows.Forms;

// Shortcuts are per user. Always check the current target, including during removal.
static class Links
{
    static readonly string DirectoryPath = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string IconPath = Path.Combine(DirectoryPath, "ChatGPT-Sky.ico");
    static readonly string Exe = Application.ExecutablePath;

    static bool Owns(dynamic link, string path)
    {
        return String.Equals(link.TargetPath, path, StringComparison.OrdinalIgnoreCase);
    }

    static bool Update(dynamic shell, string file, bool remove, string legacy)
    {
        if (File.Exists(file))
        {
            var current = shell.CreateShortcut(file);
            if (!Owns(current, Exe) && (String.IsNullOrEmpty(legacy) ||
                !Owns(current, Path.Combine(legacy, "app", "ProjectWallpaper.exe")))) return false;
            if (remove) { File.Delete(file); return true; }
        }
        if (remove) return true;
        Directory.CreateDirectory(Path.GetDirectoryName(file));
        var link = shell.CreateShortcut(file);
        link.TargetPath = Exe;
        link.WorkingDirectory = DirectoryPath;
        link.IconLocation = (File.Exists(IconPath) ? IconPath : Exe) + ",0";
        link.Arguments = "";
        link.Description = "使用 Project Wallpaper 和本机私有管道打开 ChatGPT";
        link.Save();
        return true;
    }

    // Use the installed client's glyph mask at each DPI. Never ship its artwork.
    static void WriteIcon(string assets)
    {
        var frames = new List<KeyValuePair<int, byte[]>>();
        foreach (int size in new[] {16,20,24,30,32,36,40,44,48,60,64,72,80,96,256})
        {
            string file = Path.Combine(assets, "Square44x44Logo.targetsize-" + size + "_altform-unplated.png");
            if (!File.Exists(file)) continue;
            using (var mask = new Bitmap(file))
            using (var image = new Bitmap(size, size))
            using (var stream = new MemoryStream())
            {
                for (int y = 0; y < size; y++)
                    for (int x = 0; x < size; x++)
                        image.SetPixel(x,y, Color.FromArgb(mask.GetPixel(x,y).A,41,174,242));
                image.Save(stream,ImageFormat.Png);
                frames.Add(new KeyValuePair<int, byte[]>(size, stream.ToArray()));
            }
        }
        if (frames.Count == 0) return;
        using (var writer = new BinaryWriter(File.Create(IconPath)))
        {
            writer.Write((ushort)0);
            writer.Write((ushort)1);
            writer.Write((ushort)frames.Count);
            int offset = 6 + 16 * frames.Count;
            foreach (var frame in frames)
            {
                writer.Write((byte)(frame.Key % 256));
                writer.Write((byte)(frame.Key % 256));
                writer.Write((ushort)0);
                writer.Write((ushort)1);
                writer.Write((ushort)32);
                writer.Write(frame.Value.Length);
                writer.Write(offset);
                offset += frame.Value.Length;
            }
            foreach (var frame in frames) writer.Write(frame.Value);
        }
    }

    public static int Execute(string[] args)
    {
        using (var log = new StreamWriter(Console.OpenStandardOutput(),new UTF8Encoding(false)))
        try
        {
            dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
            string desktop = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "ChatGPT.lnk");
            string start = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Project Wallpaper", "ChatGPT.lnk");
            if (args[0] == "--legacy")
            {
                if (File.Exists(desktop) && Owns(shell.CreateShortcut(desktop), Path.Combine(args[1],"app","ProjectWallpaper.exe")))
                    log.Write("legacy");
                return 0;
            }
            bool remove = args[0] == "--unlink";
            if (!remove)
            {
                try { WriteIcon(args[1]); }
                catch (Exception error) { log.WriteLine("生成图标失败 " + error.Message); }
            }
            bool shortcut = Update(shell,desktop,remove,remove ? null : args[2]);
            bool menu = Update(shell,start,remove || shortcut,null);
            if (!menu && !shortcut && !remove) throw new IOException("已保留已有的同名快捷方式。");
            if (!remove) log.WriteLine(shortcut ? "已创建桌面入口。" : "已保留同名桌面图标，请从开始菜单的 Project Wallpaper 打开 ChatGPT。");
            return 0;
        }
        catch (Exception error)
        {
            using (var writer = new StreamWriter(Console.OpenStandardError(),new UTF8Encoding(false)))
                writer.WriteLine(error.Message);
            return 1;
        }
    }
}

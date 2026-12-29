using System;
using System.Diagnostics;
using System.Runtime.InteropServices;

// Win32 common item dialog. Only the methods we call need arguments, but all
// preceding slots must keep the order from ShObjIdl_core.h.
public static class WallpaperFolderPicker
{
    [ComImport, Guid("DC1C5A9C-E88A-4DDE-A5A1-60F82A20AEF7")]
    class FileOpenDialog {}

    [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IShellItem
    {
        void BindToHandler();
        void GetParent();
        void GetDisplayName(uint format, [MarshalAs(UnmanagedType.LPWStr)] out string name);
    }

    [ComImport, Guid("42F85136-DB7E-439C-85F1-E4075D135FC8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IFileDialog
    {
        [PreserveSig] int Show(IntPtr owner);
        void SetFileTypes();
        void SetFileTypeIndex();
        void GetFileTypeIndex();
        void Advise();
        void Unadvise();
        void SetOptions(uint options);
        void GetOptions(out uint options);
        void SetDefaultFolder();
        void SetFolder(IShellItem folder);
        void GetFolder();
        void GetCurrentSelection();
        void SetFileName();
        void GetFileName();
        void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string title);
        void SetOkButtonLabel();
        void SetFileNameLabel();
        void GetResult(out IShellItem result);
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    static extern int SHCreateItemFromParsingName(string path, IntPtr context, ref Guid iid, out IShellItem item);

    public static string Choose(int client, string initial)
    {
        var dialog = (IFileDialog)new FileOpenDialog();
        const uint PickFolders = 0x20, FileSystem = 0x40, PathExists = 0x800, NoChangeDir = 8, NoRecent = 0x2000000;
        uint options;
        dialog.GetOptions(out options);
        dialog.SetOptions(options | PickFolders | FileSystem | PathExists | NoChangeDir | NoRecent);
        dialog.SetTitle("选择壁纸文件夹");
        var iid = typeof(IShellItem).GUID;
        IShellItem folder;
        if (System.IO.Directory.Exists(initial) &&
            SHCreateItemFromParsingName(initial, IntPtr.Zero, ref iid, out folder) == 0)
            dialog.SetFolder(folder);

        var owner = IntPtr.Zero;
        if (client > 0)
            using (var app = Process.GetProcessById(client)) owner = app.MainWindowHandle;
        int hr = dialog.Show(owner);
        if (hr == unchecked((int)0x800704C7)) return null; // ERROR_CANCELLED
        Marshal.ThrowExceptionForHR(hr);
        IShellItem result;
        dialog.GetResult(out result);
        string path;
        result.GetDisplayName(0x80058000, out path); // SIGDN_FILESYSPATH
        return path;
    }
}

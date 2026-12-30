import AppKit

private let bundle = Bundle.main
private let payload = bundle.resourceURL!.appendingPathComponent("Wallpaper", isDirectory: true)
private let node = bundle.executableURL!.deletingLastPathComponent().appendingPathComponent("node")
private let launcher = "desktop/launcher.mjs"

private func process(_ args: [String]) -> Process {
    let task = Process()
    task.executableURL = node
    task.currentDirectoryURL = payload
    task.arguments = args
    task.standardInput = FileHandle.nullDevice
    return task
}

private func run(_ args: [String]) throws -> Int32 {
    let task = process(args)
    try task.run()
    task.waitUntilExit()
    return task.terminationStatus
}

// The packaging check runs from the mounted disk image without a GUI or a login.
if CommandLine.arguments.dropFirst().first == "--check" {
    exit(try run([launcher, "--check"]))
}

private func alert(_ title: String, _ text: String, _ buttons: [String] = ["好"]) -> NSAlert {
    let dialog = NSAlert()
    dialog.messageText = title
    dialog.informativeText = text
    for label in buttons { dialog.addButton(withTitle: label) }
    NSApp.activate(ignoringOtherApps: true)
    return dialog
}

private final class Launcher: NSObject, NSApplicationDelegate {
    let settings = UserDefaults.standard
    var runtime: Process?
    var client: NSRunningApplication? {
        NSWorkspace.shared.runningApplications.first {
            !$0.isTerminated && $0.executableURL?.lastPathComponent == "ChatGPT"
        }
    }

    func permission() -> Bool {
        if settings.bool(forKey: "accepted") { return true }
        let prompt = alert("用项目壁纸打开 ChatGPT？", "使用原来的账号和项目，壁纸只在本机播放。\n\n这个社区扩展通过私有调试管道访问客户端，具有读取页面内容的权限。它不会修改官方应用或开放网络端口。请确认信任来源后再继续。", ["打开 ChatGPT","取消"])
        guard prompt.runModal() == .alertFirstButtonReturn else { return false }
        settings.set(true,forKey:"accepted")
        return true
    }

    func start() throws -> Bool {
        if bundle.bundlePath.hasPrefix("/Volumes/") || bundle.bundlePath.contains("/AppTranslocation/") {
            alert("请先安装项目壁纸", "把 Project Wallpaper 拖到「应用程序」，再从那里打开。").runModal()
            return false
        }
        guard try run([launcher, "--check"]) == 0 else {
            alert("找不到 ChatGPT", "请先把官方 ChatGPT 客户端安装到「应用程序」。").runModal()
            return false
        }
        guard permission() else { return false }
        while client != nil {
            if alert("ChatGPT 已打开", "请保存工作，按 ⌘Q 完全退出 ChatGPT，然后点「重试」。", ["重试", "取消"]).runModal() != .alertFirstButtonReturn { return false }
        }
        let task = process([launcher])
        runtime = task
        task.terminationHandler = { task in
            DispatchQueue.main.async {
                if task.terminationStatus != 0 {
                    alert("未能连接 ChatGPT", "请确认已完全退出客户端。详情见 ~/Library/Application Support/ProjectWallpaper/desktop.log。").runModal()
                }
                NSApp.terminate(nil)
            }
        }
        try task.run()
        return true
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        do { if try start() { return } }
        catch { alert("无法打开项目壁纸", error.localizedDescription).runModal() }
        NSApp.terminate(nil)
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        client?.activate(options: [.activateIgnoringOtherApps])
        return true
    }
}

let application = NSApplication.shared
private let delegate = Launcher()
application.setActivationPolicy(.accessory)
application.delegate = delegate
application.run()

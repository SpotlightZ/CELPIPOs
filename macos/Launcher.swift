// Finder entry point. Delegate the visible command window to macOS Terminal,
// even when .command files are associated with a source editor.
import AppKit

let directory = Bundle.main.bundleURL.deletingLastPathComponent()
let script = directory.appendingPathComponent("启动 PrepOS.command")
let checkOnly = CommandLine.arguments.contains("--check")

func report(_ message: String) -> Never {
    if checkOnly {
        FileHandle.standardError.write(Data((message + "\n").utf8))
    } else {
        let alert = NSAlert()
        alert.messageText = "PrepOS 未能启动"
        alert.informativeText = message
        alert.addButton(withTitle: "好")
        NSApplication.shared.activate(ignoringOtherApps: true)
        alert.runModal()
    }
    exit(1)
}

for file in [script.lastPathComponent, "server.py", "routes.py", "index.html", "app.js"] {
    if !FileManager.default.isReadableFile(atPath: directory.appendingPathComponent(file).path) {
        report("找不到或无法读取 " + file + "。请把 PrepOS.app 保留在完整的 CELPIP 项目目录中。")
    }
}
if !FileManager.default.isExecutableFile(atPath: script.path) {
    report("启动脚本缺少执行权限。在终端运行下面的命令即可启动。\n\n/bin/zsh \"" + script.path + "\"")
}
if checkOnly {
    print(script.path)
    exit(0)
}
let app = NSApplication.shared
let workspace = NSWorkspace.shared
guard let terminal = workspace.urlForApplication(withBundleIdentifier: "com.apple.Terminal") else {
    report("无法打开终端。可在浏览器打开同目录的 index.html 使用本机练习模式。")
}
workspace.open([script], withApplicationAt: terminal, configuration: .init()) { _, error in
    if let error = error { report(error.localizedDescription) }
    app.terminate(nil)
}
app.run()

import AppKit

// Each standalone executable follows the first preferred language.
private let useChinese = Locale.Language(identifier: Locale.preferredLanguages.first ?? "en").languageCode == "zh"
private func localized(_ english: String, _ chinese: String) -> String {
    useChinese ? chinese : english
}

// The app owns the service for its lifetime. When this process disappears,
// the Node host loses stdin and in turn closes the floating panel's pipe.
final class Service {
    let task = Process()
    let input = Pipe()
    let output = Pipe()

    init(test: Bool = false) {
        let contents = Bundle.main.bundleURL.appendingPathComponent("Contents")
        task.executableURL = contents.appendingPathComponent("MacOS/node")
        task.arguments = [contents.appendingPathComponent("Resources/native/Desktop.js").path]
            + (test ? ["--self-test"] : [])
        task.environment = [
            "HOME": ProcessInfo.processInfo.environment["HOME"] ?? NSHomeDirectory(),
            "PATH": "/usr/bin:/bin",
            "TMPDIR": NSTemporaryDirectory()
        ]
        task.currentDirectoryURL = contents.appendingPathComponent("Resources")
        task.standardInput = input
        task.standardOutput = output
    }

    func stop() {
        try? input.fileHandleForWriting.close()
        if task.isRunning {
            // The host also handles this signal during startup.
            task.terminate()
            task.waitUntilExit()
        }
    }
}

final class GroveApp: NSObject, NSApplicationDelegate {
    let service = Service()
    let status = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    let state = NSMenuItem(title: localized("Starting Git Grove…", "正在启动 Git Grove…"), action: nil, keyEquivalent: "")
    var buffer = Data()
    var stopping = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        status.button?.image = NSImage(systemSymbolName: "point.3.connected.trianglepath.dotted",
                                       accessibilityDescription: "Git Grove")
        if status.button?.image == nil { status.button?.title = "Git Grove" }
        status.button?.toolTip = "Git Grove"
        let menu = NSMenu()
        menu.addItem(state)
        menu.addItem(.separator())
        menu.addItem(withTitle: localized("Choose Git Project…", "选择 Git 项目…"), action: #selector(choose), keyEquivalent: "o").target = self
        menu.addItem(withTitle: localized("Quit Git Grove", "退出 Git Grove"), action: #selector(quit), keyEquivalent: "q").target = self
        status.menu = menu
        service.output.fileHandleForReading.readabilityHandler = { [weak self] stream in
            let data = stream.availableData
            if data.isEmpty {
                stream.readabilityHandler = nil
                return
            }
            DispatchQueue.main.async { self?.receive(data) }
        }
        service.task.terminationHandler = { [weak self] task in
            DispatchQueue.main.async {
                guard let self = self, !self.stopping else { return }
                self.fail(task.terminationStatus == 48 ?
                    localized("Port 17643 is already in use. If Git Grove is running, use the existing sidebar. This copy will quit.", "本机端口 17643 已被占用。如果 Git Grove 已在运行，请使用已有浮条。本次启动将退出。") :
                    localized("The local service stopped unexpectedly. Reopen Git Grove to try again.", "本机服务意外退出，请重新打开 Git Grove。"))
            }
        }
        do { try service.task.run() }
        catch { fail(localized("The local service failed to start. Check that the app is complete.", "无法启动内置服务，请检查应用是否完整。")) }
    }

    func receive(_ data: Data) {
        buffer.append(data)
        while let end = buffer.firstIndex(of: 10) {
            let message = String(decoding: buffer[..<end], as: UTF8.self)
            buffer.removeSubrange(...end)
            switch message {
            case "ready": state.title = localized("Switch to your agent to see the commit graph", "切换到 Agent 窗口查看提交线")
            case "selected": state.title = localized("Project selected. Switch to your agent to view it.", "已选择项目，切换到 Agent 窗口查看")
            case "invalid": alert(localized("Choose the root folder of a trusted local Git repository. Make sure you have permission to read it.", "请选取受信任的本地 Git 仓库根目录，并确认有读取权限。"))
            default: break
            }
        }
    }

    @objc func choose() {
        NSApp.activate(ignoringOtherApps: true)
        let picker = NSOpenPanel()
        picker.canChooseDirectories = true
        picker.canChooseFiles = false
        picker.allowsMultipleSelection = false
        picker.prompt = localized("Choose Project", "选择项目")
        guard picker.runModal() == .OK, let path = picker.url?.path, service.task.isRunning else { return }
        do {
            var line = try JSONEncoder().encode(path)
            line.append(10)
            try service.input.fileHandleForWriting.write(contentsOf: line)
        } catch { alert(localized("Couldn’t select the project. Reopen Git Grove to try again.", "选择项目失败，请重新打开 Git Grove。")) }
    }

    func alert(_ message: String) {
        NSApp.activate(ignoringOtherApps: true)
        let dialog = NSAlert()
        dialog.messageText = "Git Grove"
        dialog.informativeText = message
        dialog.runModal()
    }

    func fail(_ message: String) {
        stopping = true
        alert(message)
        quit()
    }

    @objc func quit() { NSApp.terminate(nil) }

    func applicationWillTerminate(_ notification: Notification) {
        stopping = true
        service.stop()
    }
}

if CommandLine.arguments.contains("--self-test") {
    // Headless, ephemeral server on an OS-assigned port. No real user state.
    let service = Service(test: true)
    try service.task.run()
    let reply = service.output.fileHandleForReading.availableData
    try service.input.fileHandleForWriting.close()
    service.task.waitUntilExit()
    guard service.task.terminationStatus == 0, String(decoding: reply, as: UTF8.self) == "ready\n" else {
        exit(1)
    }
    print("PASS · bundled runtime, rail route, isolated API and shutdown")
} else {
    let app = NSApplication.shared
    let delegate = GroveApp()
    app.setActivationPolicy(.accessory)
    app.delegate = delegate
    app.run()
}

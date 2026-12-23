#pragma once
#include <algorithm>
#include <cerrno>
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <tuple>
#include <vector>

// Encode the active client title as UTF-8 hex on the private parent pipe.
// This keeps newlines, quotes and control characters out of the line protocol.
inline std::string titleBytes(const std::string &title) {
    static constexpr char hex[] = "0123456789abcdef";
    std::string bytes;
    for (unsigned char ch : title) {
        bytes.push_back(hex[ch >> 4]);
        bytes.push_back(hex[ch & 15]);
    }
    return bytes;
}

struct Frame {
    int x = 0, y = 0, width = 0, height = 0;
    unsigned long pid = 0;
    bool active = false;
    std::string app{}, window{}, title{};

    auto values() const { return std::tie(x, y, width, height, pid, active, app, window, title); }
    bool valid() const { return width >= 315 && height >= 260; }
    bool write() const {
        if (!valid()) std::puts("null");
        else std::printf("{\"x\":%d,\"y\":%d,\"width\":%d,\"height\":%d,\"pid\":%lu,\"active\":%s,"
                         "\"app\":\"%s\",\"window\":\"%s\",\"label\":\"%s\"}\n",
            x, y, width, height, pid, active ? "true" : "false", app.c_str(),
            window.c_str(), titleBytes(title).c_str());
        return std::fflush(stdout) == 0 && !std::ferror(stdout);
    }
};

inline bool agentTerminalTitle(const std::string &title) {
    for (const auto *marker : {"✳","✻","✽","✶","✢","✴","Claude Code","Codex"})
        if (title.find(marker) != std::string::npos) return true;
    return false;
}

inline bool parseFixture(int argc, char **argv, unsigned long &pid) {
    pid = 0;
    if (argc == 1) return true;
    if (argc != 3 || std::strcmp(argv[1], "--test-pid") || !argv[2][0] ||
        argv[2][std::strspn(argv[2], "0123456789")] != '\0') return false;
    errno = 0;
    pid = std::strtoul(argv[2], nullptr, 10);
    return !errno && pid > 0 && pid <= 0xffffffffUL;
}

inline std::string agentKind(std::string name) {
    for (auto &c : name) if (c >= 'A' && c <= 'Z') c += 'a' - 'A';
    if (name == "codex" || name == "com.openai.codex") return "codex";
    if (name == "chatgpt" || name == "com.openai.chat" || name == "com.openai.chatgpt") return "chatgpt";
    if (name == "claude" || name == "com.anthropic.claudefordesktop" || name == "com.anthropic.claude") return "claude";
    if (name == "cursor" || name == "cursor-editor") return "cursor";
    if (name == "code" || name == "code-insiders" || name == "code - insiders" ||
        name == "code-oss" || name == "vscodium" || name == "codium") return "vscode";
    if (name == "windsurf" || name == "windsurf-next") return "windsurf";
    if (name == "zed" || name == "dev.zed.zed") return "zed";
    if (name == "trae") return "trae";
    if (name == "antigravity") return "antigravity";
    if (name == "windowsterminal" || name == "wezterm-gui" || name == "org.wezfurlong.wezterm" ||
        name == "gnome-terminal" || name == "gnome-terminal-server" || name == "org.gnome.terminal" ||
        name == "kitty" || name == "ghostty" || name == "com.mitchellh.ghostty" ||
        name == "alacritty" || name == "konsole" || name == "xterm") return "terminal";
    return {};
}

// Recheck the tracked window at interactive speed, but enumerate the desktop
// only when activation changes or when waiting for an agent to appear.
template<class Platform>
int track(Platform &desktop, unsigned long testPid) {
    using Clock = std::chrono::steady_clock;
    using Id = typename Platform::Id;
    bool first = true;
    Frame last;
    Id current{}, previousFocus{};
    Clock::time_point nextScan{};
    while (desktop.alive()) {
        const auto now = Clock::now();
        const Id focus = desktop.foreground();
        const bool switched = focus != previousFocus;
        previousFocus = focus;
        Frame frame;
        if (focus && focus != current && (switched || now >= nextScan))
            frame = desktop.agent(focus, testPid);
        if (frame.valid()) current = focus;
        else if (current) {
            frame = desktop.agent(current, testPid);
            if (!frame.valid()) {
                current = {};
                nextScan = {};
            }
        }
        if (!current && (switched || now >= nextScan)) {
            for (const Id id : desktop.windows()) {
                if (id == focus) continue;
                const Frame candidate = desktop.agent(id, testPid);
                if (candidate.valid()) {
                    frame = candidate;
                    current = id;
                    break;
                }
            }
        }
        if (switched || now >= nextScan)
            nextScan = now + std::chrono::milliseconds(testPid ? 100 : 650);
        if (!current) frame = {};
        else {
            frame.active = testPid || current == focus;
            if (frame.active) {
                frame.title = desktop.windowTitle(current);
                if (frame.app == "terminal" && !agentTerminalTitle(frame.title)) frame.title.clear();
            }
        }
        if (first || frame.values() != last.values()) {
            if (!frame.write()) break;
            last = frame;
            first = false;
        }
        if (!desktop.wait()) break;
    }
    return 0;
}

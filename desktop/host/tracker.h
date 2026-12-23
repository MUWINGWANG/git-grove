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

// Emit physical desktop coordinates only. The desktop process owns all layout.
struct Frame {
    int x = 0, y = 0, width = 0, height = 0;
    unsigned long pid = 0;
    bool active = false;

    auto values() const { return std::tie(x, y, width, height, pid, active); }
    bool valid() const { return width >= 315 && height >= 260; }
    bool write() const {
        if (!valid()) std::puts("null");
        else std::printf("{\"x\":%d,\"y\":%d,\"width\":%d,\"height\":%d,\"pid\":%lu,\"active\":%s}\n",
            x, y, width, height, pid, active ? "true" : "false");
        return std::fflush(stdout) == 0 && !std::ferror(stdout);
    }
};

inline bool parseFixture(int argc, char **argv, unsigned long &pid) {
    pid = 0;
    if (argc == 1) return true;
    if (argc != 3 || std::strcmp(argv[1], "--test-pid") || !argv[2][0] ||
        argv[2][std::strspn(argv[2], "0123456789")] != '\0') return false;
    errno = 0;
    pid = std::strtoul(argv[2], nullptr, 10);
    return !errno && pid > 0 && pid <= 0xffffffffUL;
}

inline bool agentName(std::string name) {
    for (auto &c : name) if (c >= 'A' && c <= 'Z') c += 'a' - 'A';
    return name == "codex" || name == "chatgpt" || name == "claude" ||
           name == "com.openai.codex" || name == "com.openai.chat" ||
           name == "com.openai.chatgpt" || name == "com.anthropic.claudefordesktop" ||
           name == "com.anthropic.claude";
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
        else frame.active = testPid || current == focus;
        if (first || frame.values() != last.values()) {
            if (!frame.write()) break;
            last = frame;
            first = false;
        }
        if (!desktop.wait()) break;
    }
    return 0;
}

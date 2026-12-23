#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#define _WIN32_WINNT 0x0A00
#include <windows.h>
#include <dwmapi.h>
#include <tlhelp32.h>
#include <cwchar>
#include "tracker.h"

// Obtain a waitable handle once. A crashed parent must not strand the tracker.
static HANDLE parentProcess() {
    const HANDLE snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
    if (snapshot == INVALID_HANDLE_VALUE) return nullptr;
    PROCESSENTRY32W entry{};
    entry.dwSize = sizeof(entry);
    HANDLE handle = nullptr;
    for (BOOL ok = Process32FirstW(snapshot, &entry); ok; ok = Process32NextW(snapshot, &entry)) {
        if (entry.th32ProcessID == GetCurrentProcessId()) {
            handle = OpenProcess(SYNCHRONIZE, FALSE, entry.th32ParentProcessID);
            break;
        }
    }
    CloseHandle(snapshot);
    return handle;
}

static std::string clientForProcess(DWORD pid) {
    HANDLE process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid);
    if (!process) return {};
    wchar_t file[2048]{};
    DWORD size = static_cast<DWORD>(sizeof(file) / sizeof(file[0]));
    const bool found = QueryFullProcessImageNameW(process, 0, file, &size) != FALSE;
    CloseHandle(process);
    if (!found) return {};
    const wchar_t *last = std::wcsrchr(file, L'\\');
    const wchar_t *name = last ? last + 1 : file;
    std::string ascii;
    for (; *name; ++name) {
        if (*name > 127) return {};
        ascii.push_back(static_cast<char>(*name));
    }
    if (ascii.size() < 5 || _stricmp(ascii.c_str() + ascii.size() - 4, ".exe")) return {};
    return agentKind(ascii.substr(0, ascii.size() - 4));
}

class WindowsDesktop {
    HANDLE parent = parentProcess();
    HWND fixture;
    HWND known = nullptr;
    DWORD knownPid = 0;
    std::string knownApp;
    static BOOL CALLBACK collect(HWND window, LPARAM param) {
        auto &items = *reinterpret_cast<std::vector<HWND> *>(param);
        if (IsWindowVisible(window)) items.push_back(window);
        return items.size() < 4096 ? TRUE : FALSE;
    }

public:
    using Id = HWND;
    explicit WindowsDesktop(HWND testWindow) : fixture(testWindow) {
        if (fixture) {
            DWORD pid = 0;
            GetWindowThreadProcessId(fixture, &pid);
            std::fprintf(stderr, "Test window: parent=%d visible=%d iconic=%d pid=%lu\n",
                         int(parent != nullptr), IsWindowVisible(fixture), IsIconic(fixture), pid);
        }
    }
    ~WindowsDesktop() { if (parent) CloseHandle(parent); }
    bool alive() const { return parent && WaitForSingleObject(parent, 0) == WAIT_TIMEOUT; }
    bool wait() const { return WaitForSingleObject(parent, 40) == WAIT_TIMEOUT; }
    Id foreground() const { return GetForegroundWindow(); }
    std::vector<Id> windows() const {
        // The disposable test window belongs to the app itself and has no
        // agent executable name. Identify it by its native handle and PID.
        if (fixture) return {fixture};
        std::vector<Id> items;
        EnumWindows(collect, reinterpret_cast<LPARAM>(&items));
        return items;
    }
    std::string windowTitle(Id window) const {
        wchar_t title[1025]{};
        const int size = GetWindowTextW(window, title, 1025);
        if (size <= 0 || size == 1024) return {};
        char buffer[4096]{};
        const int used = WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, title, size, buffer, 4096, nullptr, nullptr);
        return used > 0 ? std::string(buffer, used) : std::string{};
    }
    Frame agent(Id window, unsigned long testPid) {
        if (!IsWindowVisible(window) || IsIconic(window)) return {};
        if (testPid) {
            if (window != fixture) return {};
        } else if (GetWindow(window, GW_OWNER) ||
                   (GetWindowLongPtrW(window, GWL_EXSTYLE) & WS_EX_TOOLWINDOW)) return {};
        DWORD pid = 0;
        if (!GetWindowThreadProcessId(window, &pid) || !pid) return {};
        if (testPid) {
            if (pid != testPid) return {};
        } else if (window != known || pid != knownPid) {
            const auto kind = clientForProcess(pid);
            if (kind.empty()) return {};
            knownApp = kind;
            known = window;
            knownPid = pid;
        }
        DWORD cloaked = 0;
        if (!testPid && SUCCEEDED(DwmGetWindowAttribute(window, DWMWA_CLOAKED, &cloaked, sizeof(cloaked))) && cloaked)
            return {};
        RECT r{};
        // GetWindowRect can include an invisible resize border around maximized windows.
        if (FAILED(DwmGetWindowAttribute(window, DWMWA_EXTENDED_FRAME_BOUNDS, &r, sizeof(r))) ||
            r.right <= r.left || r.bottom <= r.top) {
            if (!GetWindowRect(window, &r)) return {};
        }
        Frame f{int(r.left), int(r.top), int(r.right - r.left), int(r.bottom - r.top), pid, false};
        f.app = testPid ? "codex" : knownApp;
        f.window = std::to_string(reinterpret_cast<UINT_PTR>(window));
        return f;
    }
};

int main(int argc, char **argv) {
    unsigned long testPid;
    HWND fixture = nullptr;
    if (argc == 4) {
        if (!parseFixture(3, argv, testPid)) return 2;
        char *end = nullptr;
        errno = 0;
        const auto handle = std::strtoull(argv[3], &end, 10);
        if (!handle || errno || *end) return 2;
        fixture = reinterpret_cast<HWND>(handle);
    } else if (argc != 1) return 2;
    else testPid = 0;
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    WindowsDesktop desktop(fixture);
    return track(desktop, testPid);
}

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

static bool matchesProcess(DWORD pid) {
    HANDLE process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid);
    if (!process) return false;
    wchar_t file[2048]{};
    DWORD size = static_cast<DWORD>(sizeof(file) / sizeof(file[0]));
    const bool found = QueryFullProcessImageNameW(process, 0, file, &size) != FALSE;
    CloseHandle(process);
    if (!found) return false;
    const wchar_t *last = std::wcsrchr(file, L'\\');
    const wchar_t *name = last ? last + 1 : file;
    return !_wcsicmp(name, L"Codex.exe") || !_wcsicmp(name, L"Claude.exe") ||
           !_wcsicmp(name, L"ChatGPT.exe");
}

class WindowsDesktop {
    HANDLE parent = parentProcess();
    HWND known = nullptr;
    DWORD knownPid = 0;
    static BOOL CALLBACK collect(HWND window, LPARAM param) {
        auto &items = *reinterpret_cast<std::vector<HWND> *>(param);
        if (IsWindowVisible(window)) items.push_back(window);
        return items.size() < 4096 ? TRUE : FALSE;
    }

public:
    using Id = HWND;
    ~WindowsDesktop() { if (parent) CloseHandle(parent); }
    bool alive() const { return parent && WaitForSingleObject(parent, 0) == WAIT_TIMEOUT; }
    bool wait() const { return WaitForSingleObject(parent, 40) == WAIT_TIMEOUT; }
    Id foreground() const { return GetForegroundWindow(); }
    std::vector<Id> windows() const {
        std::vector<Id> items;
        EnumWindows(collect, reinterpret_cast<LPARAM>(&items));
        return items;
    }
    Frame agent(Id window, unsigned long testPid) {
        if (!IsWindowVisible(window) || IsIconic(window) || GetWindow(window, GW_OWNER) ||
            (GetWindowLongPtrW(window, GWL_EXSTYLE) & WS_EX_TOOLWINDOW)) return {};
        DWORD pid = 0;
        if (!GetWindowThreadProcessId(window, &pid) || !pid) return {};
        if (testPid) {
            if (pid != testPid) return {};
            wchar_t name[64]{};
            if (!GetWindowTextW(window, name, 64) || std::wcscmp(name, L"Git Grove Test Agent")) return {};
        } else if (window != known || pid != knownPid) {
            if (!matchesProcess(pid)) return {};
            known = window;
            knownPid = pid;
        }
        DWORD cloaked = 0;
        if (SUCCEEDED(DwmGetWindowAttribute(window, DWMWA_CLOAKED, &cloaked, sizeof(cloaked))) && cloaked)
            return {};
        RECT r{};
        // GetWindowRect can include an invisible resize border around maximized windows.
        if (FAILED(DwmGetWindowAttribute(window, DWMWA_EXTENDED_FRAME_BOUNDS, &r, sizeof(r))) ||
            r.right <= r.left || r.bottom <= r.top) {
            if (!GetWindowRect(window, &r)) return {};
        }
        return {int(r.left), int(r.top), int(r.right - r.left), int(r.bottom - r.top), pid, false};
    }
};

int main(int argc, char **argv) {
    unsigned long testPid;
    if (!parseFixture(argc, argv, testPid)) return 2;
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    WindowsDesktop desktop;
    return track(desktop, testPid);
}

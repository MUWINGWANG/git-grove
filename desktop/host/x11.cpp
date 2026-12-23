#include <X11/Xlib.h>
#include <X11/Xatom.h>
#include <unistd.h>
#include <poll.h>
#include "tracker.h"

// Only the selected client supplies a title to the local desktop process.
// A window can disappear between any two X requests. Ignore that protocol race.
static int vanished(Display *, XErrorEvent *) { return 0; }

class XDesktop {
    Display *display;
    Window root;
    pid_t parent = getppid();
    Atom stacking, clients, focused, extents, process, type, normal, hidden, state, title;

    std::vector<unsigned long> words(Window w, Atom key, Atom kind, long count) const {
        Atom actual;
        int format;
        unsigned long length, remaining;
        unsigned char *data = nullptr;
        std::vector<unsigned long> values;
        if (XGetWindowProperty(display, w, key, 0, count, False, kind, &actual, &format,
                               &length, &remaining, &data) == Success &&
            actual == kind && format == 32 && data && length) {
            const auto *p = reinterpret_cast<const unsigned long *>(data);
            values.assign(p, p + length);
        }
        if (data) XFree(data);
        return values;
    }
    std::string text(Window w, Atom key) const {
        Atom actual;
        int format;
        unsigned long length, remaining;
        unsigned char *data = nullptr;
        std::string result;
        if (XGetWindowProperty(display, w, key, 0, 128, False, AnyPropertyType, &actual, &format,
                               &length, &remaining, &data) == Success &&
            data && format == 8 && !remaining && length) {
            result.assign(reinterpret_cast<const char *>(data), length);
        }
        if (data) XFree(data);
        return result;
    }
    std::string appClass(Window w) const {
        const auto value = text(w, XA_WM_CLASS);
        const size_t sep = value.find('\0');
        if (sep == std::string::npos) return {};
        const std::string name = value.substr(0, sep);
        const std::string cls = value.substr(sep + 1, value.find('\0', sep + 1) - sep - 1);
        return agentKind(cls == "Electron" || cls == "electron" ? name : cls);
    }
    Window parentOf(Window w) const {
        Window desktopRoot = None, outer = None, *children = nullptr;
        unsigned int count = 0;
        const bool ok = XQueryTree(display, w, &desktopRoot, &outer, &children, &count);
        if (children) XFree(children);
        return ok ? outer : None;
    }
    Atom atom(const char *name) const { return XInternAtom(display, name, False); }

public:
    using Id = Window;
    explicit XDesktop(Display *d) : display(d), root(DefaultRootWindow(d)),
        stacking(atom("_NET_CLIENT_LIST_STACKING")), clients(atom("_NET_CLIENT_LIST")),
        focused(atom("_NET_ACTIVE_WINDOW")), extents(atom("_NET_FRAME_EXTENTS")),
        process(atom("_NET_WM_PID")), type(atom("_NET_WM_WINDOW_TYPE")),
        normal(atom("_NET_WM_WINDOW_TYPE_NORMAL")), hidden(atom("_NET_WM_STATE_HIDDEN")),
        state(atom("_NET_WM_STATE")), title(atom("_NET_WM_NAME")) {
        XSelectInput(display, root, PropertyChangeMask | SubstructureNotifyMask);
    }
    bool alive() const { return parent > 1 && getppid() == parent; }
    bool wait() const {
        // Debounce bursts of ConfigureNotify while dragging a window. The
        // timeout also covers WMs which do not send all activation events.
        pollfd fd{ConnectionNumber(display), POLLIN, 0};
        int events = poll(&fd, 1, XPending(display) ? 0 : 65);
        if (events < 0 && errno != EINTR) return false;
        if (fd.revents & (POLLHUP | POLLERR | POLLNVAL)) return false;
        if (XPending(display)) {
            usleep(10000);
            XEvent event;
            for (int n = 0; n < 256 && XPending(display); ++n) XNextEvent(display, &event);
        }
        return true;
    }
    Id foreground() const {
        const auto active = words(root, focused, XA_WINDOW, 1);
        if (!active.empty()) return active[0];
        // Xvfb and some tiling WMs have no EWMH root properties.
        Window current;
        int mode;
        XGetInputFocus(display, &current, &mode);
        for (int n = 0; n < 8 && current != None && current != PointerRoot && current != root; ++n) {
            if (!words(current, process, XA_CARDINAL, 1).empty()) return current;
            current = parentOf(current);
        }
        return None;
    }
    std::vector<Id> windows() const {
        auto result = words(root, stacking, XA_WINDOW, 4096);
        if (result.empty()) result = words(root, clients, XA_WINDOW, 4096);
        if (result.empty()) {
            Window rootOut, parentOut, *children = nullptr;
            unsigned int count;
            if (XQueryTree(display, root, &rootOut, &parentOut, &children, &count) && children)
                result.assign(children, children + std::min(count, 4096u));
            if (children) XFree(children);
        }
        std::reverse(result.begin(), result.end());
        return result;
    }
    std::string windowTitle(Id w) const {
        const auto result = text(w, title);
        return result.empty() ? text(w, XA_WM_NAME) : result;
    }
    Frame agent(Id w, unsigned long testPid) const {
        if (!w || w == root) return {};
        const auto kind = testPid ? std::string("codex") : appClass(w);
        if (kind.empty()) return {};
        const auto pids = words(w, process, XA_CARDINAL, 1);
        if (pids.empty() || !pids[0]) return {};
        if (testPid) {
            if (pids[0] != testPid) return {};
            auto name = text(w, title);
            if (name.empty()) name = text(w, XA_WM_NAME);
            if (name.find("Git Grove Test Agent") != 0) return {};
        }
        const auto types = words(w, type, XA_ATOM, 16);
        if (!types.empty() && std::find(types.begin(), types.end(), normal) == types.end()) return {};
        const auto states = words(w, state, XA_ATOM, 32);
        if (std::find(states.begin(), states.end(), hidden) != states.end()) return {};
        const auto margins = words(w, extents, XA_CARDINAL, 4);
        Window box = w;
        if (margins.size() != 4) {
            // A reparenting WM may publish a frame window instead of extents.
            for (int n = 0; n < 6; ++n) {
                const Id outer = parentOf(box);
                if (outer == None || outer == root || outer == box) break;
                box = outer;
            }
        }
        XWindowAttributes attributes{};
        if (!XGetWindowAttributes(display, w, &attributes) || attributes.map_state != IsViewable ||
            attributes.override_redirect) return {};
        if (box != w && !XGetWindowAttributes(display, box, &attributes)) return {};
        int x = 0, y = 0;
        Window ignored;
        if (!XTranslateCoordinates(display, box, root, 0, 0, &x, &y, &ignored)) return {};
        const int border = attributes.border_width;
        Frame f{x - border, y - border, attributes.width + 2 * border,
                attributes.height + 2 * border, pids[0], false};
        if (margins.size() == 4) {
            if (*std::max_element(margins.begin(), margins.end()) > 4096) return {};
            f.x -= int(margins[0]);
            f.width += int(margins[0] + margins[1]);
            f.y -= int(margins[2]);
            f.height += int(margins[2] + margins[3]);
        }
        f.app = kind;
        f.window = std::to_string(w);
        return f;
    }
};

int main(int argc, char **argv) {
    unsigned long testPid;
    if (!parseFixture(argc, argv, testPid)) return 2;
    Display *display = XOpenDisplay(nullptr);
    if (!display) {
        Frame{}.write();
        return 1;
    }
    XSetErrorHandler(vanished);
    XDesktop desktop(display);
    int result = track(desktop, testPid);
    XCloseDisplay(display);
    return result;
}

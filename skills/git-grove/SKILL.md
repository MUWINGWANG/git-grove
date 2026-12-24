---
name: git-grove
description: Open the local Git Grove commit rail for the current project when the user requests a visual Git history, branch relationship to main, commit flow, or Git Grove sidebar. Use for the visual view, not for creating or publishing Git changes.
---

# Git Grove

Use the trusted plugin's `scripts/open.js` two directories above this skill directory. Resolve the actual plugin root using this skill's installed path. Run `node "<plugin-root>/scripts/open.js" "<workspace>"` with the working directory of the requested project. Pass a local checkout, never a remote URL. The launcher resolves the repository root and starts the bundled companion on this computer if needed. It does not edit Git state or OS login preferences. On macOS if Node is missing on PATH, use /Applications/ChatGPT.app/Contents/Resources/node when present.

If the result says the companion was focused, tell the user the project is now selected. If the result contains a local /rail URL, open that URL in the current chat's right browser panel when available. Treat a link with a fragment as a private local capability. Do not post it in an external message, issue or log. The user can also access it in their local browser.

If the companion cannot start, report the specific error. Do not install software, enable startup or alter a Git repository without a separate request. Never stage, commit, checkout, fetch, push or alter branches to render the view.

The graph includes the followed branch and locally recorded origin/main (origin/master when applicable). Background fetch is off by default. The user may explicitly enable its per-repository switch in More actions; while viewing, it fetches only that remote main branch every two minutes without changing working files, the index or local branches. Do not enable it merely to open the viewer. Authentication failures leave the existing graph available. A changed origin URL requires renewed opt-in.

If the launcher reports that the running companion needs an update, explain that the old companion must be quit before the new plugin can start. Do not terminate it automatically. Installing a new plugin does not replace an already running desktop app.

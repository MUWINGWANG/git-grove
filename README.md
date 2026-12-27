# Git Grove

[![Download for Mac](docs/download-mac.svg)](https://github.com/MUWINGWANG/git-grove/releases/latest/download/Git-Grove-macOS-arm64.dmg) [![Download for Windows](docs/download-windows.svg)](https://github.com/MUWINGWANG/git-grove/releases/latest/download/Git-Grove-Windows-x64.exe) [![Download for Linux](docs/download-linux.svg)](https://github.com/MUWINGWANG/git-grove/releases/latest/download/Git-Grove-Linux-amd64.deb)

[Mac ZIP](https://github.com/MUWINGWANG/git-grove/releases/latest/download/Git-Grove-macOS-arm64.zip) · [SHA-256](https://github.com/MUWINGWANG/git-grove/releases/latest/download/SHA256SUMS.txt) · [简体中文](README.zh-CN.md)

> The Mac app has an ad hoc signature and is not notarized. The Windows installer is unsigned. Your system may block installation or launch.

Git Grove keeps a **read-only commit graph** beside your coding agent. It docks on either side of the window, matches its height, and expands from a narrow strip on hover.

## Features

- **What changed in each commit?** Hover over a dot for a summary. Click through to the changed files and line-by-line diffs without losing your place in the graph.
- **How far along is each task?** Switch between agent windows or chats. When Git Grove recognizes a conversation, it shows the latest commits on its branch or worktree without changing your checkout.
- **Did this commit make it into `main`?** Select a commit to see whether local `main` and `origin/main` each contain it. The cloud marks the position of `origin/main` at your last fetch.

[![One watering request becomes three commits. A second conversation switches the graph to plant search, where another commit lands.](docs/git-grove.gif)](https://github.com/MUWINGWANG/git-grove/releases/download/v1.3.0/Git-Grove-Agent.mp4)

[Watch the 30-second demo](https://github.com/MUWINGWANG/git-grove/releases/download/v1.3.0/Git-Grove-Agent.mp4) · [View the poster](docs/git-grove.png) · [Set up your agent](docs/agents.md) · [Open an issue](https://github.com/MUWINGWANG/git-grove/issues/new)

## Who it’s for

- **People who build by prompting.** A feature can span several commits. See which one added the behavior, which one changed the interface and which one added a test.
- **Developers running parallel agents.** Move between conversations without losing track of which branch you are reviewing. Check a diff before asking the agent for the next change.
- **Anyone preparing a demo or review.** Check whether a commit is in `main` and whether the local record of a remote branch includes it.

## Install

**Every installer includes Git.** Download the package for your desktop. You can use Git Grove without installing Git, Node.js, an IDE or a plugin. No GitHub sign-in or API key is required.

The optional background-fetch switch uses an existing system Git with network transport support. If it is unavailable, fetching stays disabled and local viewing still works with the bundled Git.

| Desktop | Installation |
| --- | --- |
| Windows x64 | Run the EXE installer, then open **Git Grove**. |
| Linux amd64 · Ubuntu 24.04 | Open the DEB in your software installer or run `sudo apt install ./Git-Grove-Linux-amd64.deb` in the download folder. |
| Mac · Apple silicon · macOS 13+ | Open the DMG, drag **Git Grove** into **Applications** and launch it. |

## Place the sidebar

1. Choose a trusted local repository. On Mac, click the menu bar icon and select **Choose Git Project…**.
2. Bring your agent to the front and leave space on one side. The graph follows the height of the agent window. Drag the top handle to either outside edge of the agent window to switch sides. Hover over the line to expand the list.
3. To move the list freely and keep it expanded, click the handle or **⋯** and choose **Float**. Choose **Auto**, **Dock left** or **Dock right** to reattach.

**Linux docking requires X11 or an agent visible through XWayland.** Use **Float** for a native Wayland-only agent.

Blue marks the selected branch. The orange cloud shows `origin/main` at the commit recorded by your last fetch. Branches that point to the same commit share a dot. If the tip is offscreen or behind a preview, hover over its label at the bottom to read the commit.

## Follow the current conversation

| Where you work | What the sidebar can follow |
| --- | --- |
| Codex desktop | On Mac, follow the checkout and current branch of the active chat’s latest command without adding a project. Windows and Linux use saved projects. |
| Cursor | The selected composer when available, otherwise the active local workspace |
| Claude Code | A matching named session in a supported terminal, or the folder reported by a prompt hook |
| VS Code, Windsurf, Trae, Antigravity, Zed | The matching workspace. A [VSIX extension](https://github.com/MUWINGWANG/git-grove/releases/latest/download/Git-Grove-Editor.vsix) is available for compatible editors. |
| ChatGPT and Claude desktop | Window docking and manual branch links |

On Mac, **Manual → Allow window titles…** opens the system permission request. macOS may require Screen Recording permission for window titles. You can keep manual selection instead. On Windows and Linux, add your trusted projects in Git Grove first.

If Git Grove lacks enough information, choose the project and branch and use **⋯ → Link branch to chat** or **Link branch to window**. A window link can cover more than one conversation. **Follow active chat** can be turned off. [Setup, privacy and optional hooks](docs/agents.md) · [Download the hook](https://github.com/MUWINGWANG/git-grove/releases/latest/download/git-grove-agent.cjs)

## How fast is it?

On one Apple M4, the graph showed a new local commit in **23 ms** at the median across 100 updates. Switching between two recognized chats took **32 ms** at the median across 200 switches. The second measurement starts when Git Grove receives the window title. It excludes the time the OS and agent take to expose the change.

The test used Chrome, the production sidebar, the bundled Git executable and a local fixture with 5,000 seed commits and 334 remote-tracking refs. These are warm runs. Large diffs, cold repositories, disk activity and different clients can change the results. [Measurements and reproduction steps](docs/performance.md)

## Read a change

| In the graph | What to look for |
| --- | --- |
| **Hover over a dot** | Each dot represents one commit. See its author, message, branch labels and line counts. Follow the lines down to its parents. A double ring marks a merge. |
| **Click the commit** | The list stays open. Check which branches contain this commit, then review its files. For a merge, switch parents to change the comparison. |
| **Open a file** | Read the line-by-line diff or compare small images side by side. Use the arrows to move between files. |

The sidebar opens away from the agent. When space is tight, the preview fits inside the sidebar. The subject appears from loaded history while Git reads file statistics.

While visible, Git Grove watches local Git metadata. Committing, switching branches or fetching new refs updates the graph. If a read fails, Git Grove keeps the previous graph and retries.

Use the branch name at the bottom to compare two branches. Search by author, subject, ID, date or path. With the history focused, use ↑ and ↓ to preview, Enter to inspect, and Esc to dismiss.

## What the graph can tell you

- **Committed work.** Git Grove shows commits. Unsaved edits, working-tree changes and deployment status are outside the graph.
- **Branch membership.** “Included” means the commit is an ancestor of the branch tip. A squash, rebase or cherry-pick may carry the same code under a different ID.
- **Remote main stays visible.** The followed graph includes the conversation branch and `origin/main` (or `origin/master`). Merges from other workspaces appear when that remote-tracking ref updates, without moving local `main`. Branch counts show commits unique to each side.
- **Optional background fetch.** Off by default, with a per-repository switch in More actions. While viewing an enabled repository, Git Grove fetches only the origin main branch every two minutes. It preserves working files, the index, local branches, tags and `FETCH_HEAD`; it never pulls, stages, commits, merges or pushes. Authentication failures retain the current history and retry with a delay. Changing the origin URL requires enabling again. With fetch off, remote refs reflect the last local fetch by your existing tools.
- **Attribution.** Names come from Git authors and co-author trailers. Git history alone cannot identify which agent performed a task.

## Privacy and compatibility

Use trusted repositories. The app serves its UI on `127.0.0.1` (port 17643 on Mac, an automatically assigned port on Windows and Linux) and stores project paths and temporary connection information locally. Keep local access links private. Opening a GitHub commit link takes you to GitHub.

Docking uses the foreground application and window bounds. Chat matching uses recognized window titles and selected local client metadata. Git Grove does not capture screen images or scan transcripts. The optional hook discards prompt text locally. The demo uses sample conversations and the actual Git Grove interface with a disposable repository. The interface uses English by default and Chinese on Chinese-language systems. Commit messages and file names always retain their original text.

Focused history starts with 128 commits and loads up to 1,500 more at a time. A slow first read can show a verified prefix while Git orders the graph. Text diffs are limited to 2 MB or 14,000 lines per file, and image previews to 6 MB each.

## Build from source

### Windows and Linux

Build on the target system with x64 Node.js 22.12 or later. Run commands from the repository root.

- **Windows** requires Visual Studio C++ x64 build tools with the Windows SDK and MSYS2 UCRT64. In the UCRT64 shell, install the build dependencies with `pacman -S --needed make tar xz curl diffutils mingw-w64-ucrt-x86_64-gcc`, then run `bash desktop/build-win-git.sh`. Return to PowerShell for the npm steps.
- **Linux** requires a C++17 compiler, X11 development headers and zlib development files. The [build workflow](.github/workflows/macos.yml) lists the Ubuntu packages.

```sh
npm ci --prefix desktop
npm --prefix desktop run package
```

The installer is written to `desktop/dist/`. GitHub Actions installs it on a fresh runner and exercises the sidebar with a temporary Git repository.

### Mac

Use an Apple silicon Mac with Apple’s command line tools, Python 3 with pip, Git and the official Node.js 22 arm64 distribution (22.12 or later, with its bundled license). Run these commands from a clone of this repository.

```sh
npm test
npm run package:mac
cd dist
shasum -a 256 -c SHA256SUMS.txt
```

The build downloads and verifies the Git source archive, compiles Git, and creates a DMG and ZIP in `dist/`. It checks the disk image and tests window placement, commit history and file diffs in an isolated repository. The same checks run in [GitHub Actions](.github/workflows/macos.yml).

For a browser-only view, run `npm run web` and open the local link it prints. Only one Git Grove service can use port 17643 at a time.

<details>
<summary>Optional Codex plugin and visual checks</summary>

Run `npm run package` to prepare a local Codex plugin marketplace. The plugin needs Node.js and Git on your machine. It can select a working tree for the running companion.

```sh
codex plugin marketplace add ./review/git-grove-plugins
codex plugin add git-grove@git-grove-local
```

Install development dependencies with `npm ci`. The browser checks use Google Chrome. Run `npm run check` for interaction and transparency checks on macOS. Run `npm run bench -- --stress` for a temporary benchmark repository. Use `npm run package:bridge` on macOS with zip and unzip to build the optional integrations. The standalone `npm run poster` example uses FFmpeg to create an earlier branch-comparison walkthrough.

</details>

## License

Git Grove is an independent project under the [MIT license](LICENSE), unaffiliated with OpenAI. The Mac app bundles Node.js with its license notices. Each desktop app runs a separate Git executable under GPLv2. The [release assets](https://github.com/MUWINGWANG/git-grove/releases/latest) include the matching Git source archive. See the build scripts for [Mac](scripts/build-git.js), [Windows](desktop/build-win-git.sh) and [Linux](desktop/prepare.js). The Windows package also includes the zlib source archive and license.

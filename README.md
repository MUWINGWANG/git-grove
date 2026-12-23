# Git Grove

[![Download for Mac](docs/download-mac.svg)](https://github.com/MUWINGWANG/git-grove/releases/latest/download/Git-Grove-macOS-arm64.dmg) [![Download for Windows](docs/download-windows.svg)](https://github.com/MUWINGWANG/git-grove/releases/latest/download/Git-Grove-Windows-x64.exe) [![Download for Linux](docs/download-linux.svg)](https://github.com/MUWINGWANG/git-grove/releases/latest/download/Git-Grove-Linux-amd64.deb)

[Mac ZIP](https://github.com/MUWINGWANG/git-grove/releases/latest/download/Git-Grove-macOS-arm64.zip) · [SHA-256](https://github.com/MUWINGWANG/git-grove/releases/latest/download/SHA256SUMS.txt) · [简体中文](README.zh-CN.md)

> The Mac app has an ad hoc signature and is not notarized. The Windows installer is unsigned. Your system may block installation or launch.

**Your coding agent says “done.” What changed, and did it reach `main`?**

Git Grove puts a read-only Git graph beside your AI chat. If you build software in Codex and rarely open an IDE, you can check the actual commits without leaving the conversation.

![A 16-second walkthrough. A watering counter changes four files on feature/streak. The commit has yet to reach main. Opening calendar.js reveals the new label.](docs/git-grove.gif)

[View a still image](docs/git-grove.png)

## Who it’s for

- **Product managers, designers and founders who build by prompting.** Before a demo, check which files changed and whether the new feature made it into your main branch.
- **Developers who work in an agent window.** Follow a commit from its summary to the exact lines it changed without opening a separate IDE.
- **People running several agents in parallel.** Compare branches and worktrees to see which commits each branch contains and where the histories split.

## Install

**Every installer includes Git.** Download the package for your desktop. You can use Git Grove without installing Git, Node.js, an IDE or a plugin. No GitHub sign-in or API key is required.

| Desktop | Installation |
| --- | --- |
| Windows x64 | Run the EXE installer, then open **Git Grove**. |
| Linux amd64 · Ubuntu 24.04 | Open the DEB in your software installer or run `sudo apt install ./Git-Grove-Linux-amd64.deb` in the download folder. |
| Mac · Apple silicon · macOS 13+ | Open the DMG, drag **Git Grove** into **Applications** and launch it. |

## Place the sidebar

1. Choose a trusted local repository. On Mac, click the menu bar icon and select **Choose Git Project…**.
2. Bring your agent to the front and leave space on one side. The graph follows the height of the agent window. Drag the top handle to either outside edge of the agent window to switch sides. Hover over the line to expand the list.
3. To move the list freely and keep it expanded, click the handle or **⋯** and choose **Float**. Choose **Auto**, **Dock left** or **Dock right** to reattach.

On Windows and Linux, the tracker recognizes supported Codex, ChatGPT and Claude desktop windows. **Linux docking requires X11 or an agent running through XWayland.** Use **Float** for a native Wayland agent. Its window position is unavailable to the X11 tracker.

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
- **Last known remote state.** `origin/main` reflects your last fetch. Git Grove never fetches, stages, commits, merges or pushes. Branch counts show commits unique to each side.
- **Attribution.** Names come from Git authors and co-author trailers. Git history alone cannot identify which agent performed a task.

## Privacy and compatibility

Use trusted repositories. The app serves its UI on `127.0.0.1` (port 17643 on Mac, an automatically assigned port on Windows and Linux) and stores project paths and temporary connection information locally. Keep local access links private. Opening a GitHub commit link takes you to GitHub.

Docking uses application identity, focus and window bounds. Git Grove does not read your conversations. When you change repositories in your agent, switch projects in Git Grove too. The interface uses English by default and Chinese on Chinese-language systems. Commit messages and file names always retain their original text.

History loads in batches of 1,500 commits. Text diffs are limited to 2 MB or 14,000 lines per file, and image previews to 6 MB each.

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

Use an Apple silicon Mac with Apple’s command line tools, Git and the official Node.js 22 arm64 distribution (22.12 or later, with its bundled license). Run these commands from a clone of this repository.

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

Install development dependencies with `npm ci`. The browser checks use Google Chrome. Run `npm run check` for interaction and transparency checks on macOS. With FFmpeg installed, `npm run poster` rebuilds the looping GIF and a self-contained HTML animation from a disposable Git repository.

</details>

## License

Git Grove is an independent project under the [MIT license](LICENSE), unaffiliated with OpenAI. The Mac app bundles Node.js with its license notices. Each desktop app runs a separate Git executable under GPLv2. The [release assets](https://github.com/MUWINGWANG/git-grove/releases/latest) include the matching Git source archive. See the build scripts for [Mac](scripts/build-git.js), [Windows](desktop/build-win-git.sh) and [Linux](desktop/prepare.js). The Windows package also includes the zlib source archive and license.

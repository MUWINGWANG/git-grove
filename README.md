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

The graph updates when you commit, switch branches or fetch new refs. It watches Git metadata while visible and leaves your files alone. If a read fails, it keeps the existing graph and retries.

**Windows x64** — Install [Git for Windows](https://git-scm.com/downloads/win) 2.45 or later in its default folder if needed. Run the Git Grove installer, launch the app and choose a local Git project.

**Linux amd64** — Open the DEB in your software installer or run `sudo apt install ./Git-Grove-Linux-amd64.deb` from the download folder. Git is included. Tested on Ubuntu 24.04.

On Windows and Linux, place the standalone window beside your agent. Select a commit to see its files, then select a file for its diff. The animation above shows the Mac sidebar. Window docking and hover cards are currently available on Mac only.

### Mac with Apple silicon and macOS 13 or later

1. Open the [disk image](https://github.com/MUWINGWANG/git-grove/releases/latest/download/Git-Grove-macOS-arm64.dmg) and drag **Git Grove** into **Applications**.
2. Launch the app. Click its menu bar icon, then **Choose Git Project…**. Select the folder containing your local Git repository.
3. Bring Codex to the front and leave a little space beside the window. Hover over the graph to expand it.

The app includes Git and Node.js. You can download it without a GitHub account. No IDE, terminal setup, plugin or API key is needed to use the desktop app.

## Read a change in the Mac sidebar

| In the graph | What to look for |
| --- | --- |
| **Hover over a dot** | Each dot represents one commit. See its author, message, branch labels and line counts. Follow the lines down to its parents. A double ring marks a merge. |
| **Click the commit** | The list stays open. Check which branches contain this commit, then review its files. For a merge, switch parents to change the comparison. |
| **Open a file** | Read the line-by-line diff or compare small images side by side. Use the arrows to move between files. |

Drag the handle to either outside edge of the agent window to dock the graph. Choose **Float** to keep the list open when you move away. The graph uses the available space and stacks details under the list when room is tight.

Use the branch name at the bottom to compare two branches. Search by author, subject, ID, date or path. With the history focused, use ↑ and ↓ to preview, Enter to inspect, and Esc to dismiss.

## What the graph can tell you

- **Committed work.** Git Grove shows commits. Unsaved edits, working-tree changes and deployment status are outside the graph.
- **Branch membership.** “Included” means the commit is an ancestor of the branch tip. A squash, rebase or cherry-pick may carry the same code under a different ID.
- **Last known remote state.** `origin/main` reflects your last fetch. Git Grove never fetches, stages, commits, merges or pushes. Branch counts show commits unique to each side.
- **Attribution.** Names come from Git authors and co-author trailers. Git history alone cannot identify which agent performed a task.

## Privacy and compatibility

Use trusted repositories. The app serves its UI on `127.0.0.1` (port 17643 on Mac, an automatically assigned port on Windows and Linux) and stores project paths and temporary connection information locally. Keep local access links private. Opening a GitHub commit link takes you to GitHub.

The Mac app checks the foreground app and window bounds for docking. It does not read conversations. It follows the window, so switch projects manually when you change repositories. The interface uses English by default and Chinese on Chinese-language systems. Commit messages and file names always retain their original text.

Docking has been tested with Codex on Apple silicon. Other desktop agents and Intel Macs remain unverified. History loads in batches of 1,500 commits. Text diffs are limited to 2 MB or 14,000 lines per file, and image previews to 6 MB each.

## Build from source

For the Windows or Linux desktop app, use a native x64 runner with Node.js 22.12+ and run `npm ci --prefix desktop` followed by `npm --prefix desktop run package`. Installers are written to `desktop/dist/`. The [build workflow](.github/workflows/macos.yml) lists Linux dependencies and installs each package before testing the running app.

For the Mac sidebar, use an Apple silicon Mac with Apple’s command line tools, Git and the official Node.js 22 arm64 distribution (22.12 or later, with its bundled license). Run these commands from a clone of this repository.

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

Git Grove is an independent project under the [MIT license](LICENSE), unaffiliated with OpenAI. The Mac app bundles Node.js with its license notices. Mac and Linux run a separate Git executable under GPLv2. The [release assets](https://github.com/MUWINGWANG/git-grove/releases/latest) include the matching Git source archive. See the build scripts for [Mac](scripts/build-git.js) and [Linux](desktop/prepare.js).

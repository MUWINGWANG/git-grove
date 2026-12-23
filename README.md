# Git Grove

[简体中文](README.zh-CN.md) · [Mac builds](https://github.com/MUWINGWANG/git-grove/actions/workflows/macos.yml) · [Still image](docs/git-grove.png)

**See what your AI agent committed and whether it reached `main`, without opening an IDE.**

![An animated Git Grove walkthrough. A watering counter changes four files on feature/streak. The commit has yet to reach main. Opening calendar.js reveals the new label.](docs/git-grove.gif)

When you build in a chat window, “done” can mean a change is sitting on a feature branch. Git Grove puts the commit graph beside the conversation so you can check for yourself. It reads the Git history on your Mac. Your code stays there.

## Try it on a Mac

The desktop preview runs on **Apple silicon with macOS 13 or later**. You need a working Git installation. The app includes Node.js.

1. Open the [Mac build history](https://github.com/MUWINGWANG/git-grove/actions/workflows/macos.yml). Choose a successful run, sign in to GitHub and download **Git-Grove-macOS-arm64** under **Artifacts**.
2. Unzip the artifact. It contains `SHA256SUMS.txt` and `Git-Grove-macOS-arm64.zip`. Unzip the latter to get **Git Grove.app**.
3. Open Git Grove. From its menu bar icon, choose **Choose Git Project…** and select a local repository. Bring Codex to the front and leave some space beside the window.

The preview uses an ad hoc signature. Apple has not notarized it, so macOS may block a downloaded copy. You can [build it from source](#build-from-source). GitHub keeps the preview artifacts for 14 days.

## Read a change in three steps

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

Use trusted repositories. The companion serves the UI on `127.0.0.1:17643` and stores project paths and temporary connection information locally. Keep local access links private. Opening a GitHub commit link takes you to GitHub.

The Mac app checks the foreground app and window bounds for docking. It does not read conversations. It follows the window, so switch projects manually when you change repositories. The interface uses English by default and Chinese on Chinese-language systems. Commit messages and file names always retain their original text.

Docking has been tested with Codex on Apple silicon. Other desktop agents, Intel Macs, Windows and Linux remain unverified. History loads in batches of 1,500 commits. Text diffs are limited to 2 MB or 14,000 lines per file, and image previews to 6 MB each.

## Build from source

Use Apple’s command line tools, Git and the official Node.js 22 arm64 distribution (22.12 or later, with its bundled license). Run these commands from a clone of this repository.

```sh
npm test
npm run package:mac
cd dist
shasum -a 256 -c SHA256SUMS.txt
```

The build verifies the extracted app, tests window placement, and starts the embedded service on an isolated port. The same checks run in [GitHub Actions](.github/workflows/macos.yml).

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

Independent project. Git Grove is not affiliated with OpenAI. [MIT license](LICENSE).

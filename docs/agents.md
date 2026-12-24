# Follow an agent

Open a repository you trust in Git Grove. Start two conversations that use different local branches or worktrees. Bring one to the front, then hover over the rail. **The branch at the bottom and the first commit should change together.** Switching the view leaves your checkout alone.

## What each client can share

| Client | How Git Grove chooses a project |
| --- | --- |
| Codex desktop | Git Grove matches the visible window title to a named local chat, then checks that chat’s working directories and recorded branch. |
| Cursor | A local workspace can identify the selected composer. When the client exposes it, Git Grove uses that composer's worktree or tracked branch. With only a folder, it follows the workspace. |
| Claude Code | A recognized terminal title can match a named, running local session. A prompt hook can supply the session and working directory when titles are generic. |
| VS Code, Windsurf, Trae, Antigravity | Use a unique workspace name in the title or install the optional extension to identify a trusted local folder. |
| Zed | Match a local project by its unique name in the window title, or link the window manually. |
| ChatGPT and Claude desktop | Dock to the window and link a branch manually. An identifiable Claude Code session can supply its folder. |

The clients control what metadata is available. A generic window title, duplicated project name, unsupported client version or remote workspace can prevent an automatic match. Git Grove never picks the last edited chat as a substitute. Two chats in one checkout with no separate branch information can legitimately display the same history. Git cannot assign a commit to a conversation by itself.

**On Mac**, if the footer says **Manual**, click it and choose **Allow window titles…**. macOS may request Screen Recording access to expose other apps’ window titles. Choose whether to grant it in System Settings, then reopen Git Grove if requested. Git Grove uses window metadata and does not capture screen images. You can leave access off and choose a project manually. When existing Accessibility permission provides a focused window title, Git Grove can use that too.

**On Windows and Linux**, add each trusted root in Git Grove once. Linux tracking works with X11 and supported XWayland windows. Use **Float** when an agent runs only on native Wayland.

## How a Codex chat picks a checkout

When two chats open the same project, each can run commands in a different Git worktree. Git Grove keeps the project name visible and follows the branch and commits in the worktree for the selected chat. This changes only the sidebar. Git Grove never switches your checkout.

1. A branch you linked manually takes priority. Next comes a worktree explicitly assigned to the chat.
2. Codex may keep the original project folder even after work moves elsewhere. If the last two commands in this chat ran in another project you added to Git Grove, the sidebar follows that project’s current `HEAD`. One visit to another folder does not establish a new project. Automatic discovery alone cannot authorize this switch.
3. Within the original repository, Git Grove checks the most recent matching directory against Git’s worktree registration in both directions. It uses the linked worktree’s current `HEAD` or the branch recorded for the original checkout. When no branch was recorded, it uses the checkout’s current `HEAD`.

A forked chat can inherit an older conversation’s directory history. When the local index includes creation times, Git Grove ignores commands from before the fork. It uses the new chat’s own branch until the chat starts working elsewhere.

An attached thread with the same title and workspace as its parent can appear twice in the local index. Git Grove treats that pair as the parent window. It can follow a separately named side chat independently. If independent chats share a title, give them distinct names so the window title identifies the right one.

## Find main

Blue marks the branch you are following. Orange marks `main` and its remote counterpart. When `main` and `origin/main` share a commit, the cloud stays on that one dot. Hover to see both names.

If a tip is offscreen or behind a preview, hover over its label at the bottom to read the commit. Click to locate it in the graph or open its details if it lies outside the selected branch’s history. Your branch stays in view.

The followed graph also includes locally recorded `origin/main`, or `origin/master` when there is no `origin/main`. This exposes merges from other workspaces even when the selected local branch has not moved. Other main markers use the locally recorded default branch, `master` or sole tracked upstream under its actual name. Remote labels reflect the last local fetch.

Background fetch is off by default. More actions contains a per-repository switch; linked worktrees share it. While the repository is being viewed, enabling it fetches only the origin main branch every two minutes, without merging or changing files, the index or local branches. A changed remote URL requires enabling again. Failures retain local history and retry with increasing delays.

## Link a branch yourself

1. Bring the target chat to the front. In Git Grove, choose the project, then use the bottom branch button to select the branch you want to read.
2. Open **⋯**. Check whether the status says **Chat**, **Workspace** or **Window**. Click **Link branch to chat** or **Link branch to window**.
3. Switch away and return. Use **Remove link** to restore automatic selection. Turn off **Follow active chat** for a fixed manual view.

A chat link uses a local digest of the session identifier and can survive a restart. A window link lasts only for this run. A generic title may be shared by all conversations in that window. If two conversations have the same name, rename one in the client before linking. A deleted branch or missing worktree requires another selection.

## Optional editor extension

[Download Git-Grove-Editor.vsix](https://github.com/MUWINGWANG/git-grove/releases/latest/download/Git-Grove-Editor.vsix). In a compatible editor, open **Extensions → ⋯ → Install from VSIX…** and choose the file. Open a trusted local folder and bring the editor to the front. After restarting Git Grove, use **Git Grove: Follow This Workspace** from the command palette to send it again.

The extension uses [editor focus and workspace events](https://code.visualstudio.com/api/references/vscode-api). In a multi-root workspace it can use the active editor or a terminal with shell integration. It ignores remote and untrusted workspaces. It reports the editor name and local folder to the running companion on this machine. This identifies a workspace, which can contain multiple chats.

## Optional prompt hook

The standalone desktop app includes Git. **Only this optional hook needs a separate Node.js installation.** Save [git-grove-agent.cjs](https://github.com/MUWINGWANG/git-grove/releases/latest/download/git-grove-agent.cjs) in a trusted location outside your projects. Read the [source](../integrations/agent.cjs) before enabling it. Use absolute paths and quote paths containing spaces.

| Client | Event | Command |
| --- | --- | --- |
| [Claude Code](https://code.claude.com/docs/en/hooks) | `UserPromptSubmit` | `node "/absolute/path/git-grove-agent.cjs" claude-code` |
| [Codex](https://developers.openai.com/codex/hooks/) | `UserPromptSubmit` | `node "/absolute/path/git-grove-agent.cjs" codex` |
| [Cursor](https://cursor.com/docs/agent/hooks) | `beforeSubmitPrompt` | `node "/absolute/path/git-grove-agent.cjs" cursor` |

For example, merge this entry into your existing Claude Code user settings. Replace the path first. Keep any other hooks you already use.

```json
{
  "hooks": {
    "UserPromptSubmit": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "node \"/absolute/path/git-grove-agent.cjs\" claude-code"
          }
        ]
      }
    ]
  }
}
```

Start Git Grove first. The next submission in a supported foreground client can identify its session and folder. The hook only reports on submission. Switching tabs silently requires a client that exposes the new selection separately. For Cursor, the hook requires a single local workspace root. Use the editor extension for a multi-root window.

A client may pass the full hook input, including prompt text, to the local script over standard input. The script discards the prompt and sends only the source, folder and a digest of the session ID over a separate, authenticated loopback channel. It does not log the payload, invoke Git, launch a model or forward input to a remote service. Remove the hook entry to stop running it.

## Local state

The desktop process resolves recognized window titles and local metadata on this machine. It reads selected fields from Codex thread metadata, Cursor workspace and composer metadata, or Claude Code session files. These local formats can change. The graph renderer receives a validated project and branch, without the raw window title or session ID. Git Grove does not search chat text.

For a recognized Codex chat in a trusted project, a read-only SQLite query requests only the `cwd` field from up to 12 recent `commandExecution` entries within the latest 128 positions in that chat’s local index. It compares creation timestamps when available. The query returns no commands, outputs or messages. The entry format and database are optional. When the chat changes or following stops, Git Grove stops tracking the previous selection.

Git Grove stores linked project identifiers and branch names in `follow.json`. The temporary `bridge.json` is separate from the main service's `connection.json`. Keep both private. On Mac the app uses `~/Library/Application Support/Git Grove`. A standalone plugin service uses `~/.git-grove`. Windows and Linux use the app data directory under `projects`.

`fetch-settings.json` stores opt-in state keyed by a digest of the common Git directory, bound to a digest of the origin URL. It does not store remote credentials. Enabling fetch connects to the configured origin using existing Git credentials; Git Grove does not collect or request those credentials.

# Agentopia

Agentopia is a Linux desktop office for a local Codex installation. Select a project, give Codex a task and click a moving employee to inspect its actual thread. The office renders events from Codex App Server. No hosted backend or second model account is required.

## Launch

Open **Agentopia** from the application menu, or run the following from a project directory.

```sh
agentopia .
```

Install the signed-in Codex CLI separately. The launcher searches the normal PATH and ~/.local/bin. A desktop session with a different PATH can use an absolute AGENTOPIA_CODEX_BIN. Use a project you trust. Codex, installed plugins and configured MCP tools retain their normal access and network behavior. Local storage does not make model inference offline.

## Master Orchestrator

In the main **Codex** conversation, describe the outcome once. With the optional global coordinator installed, complex requests can use native specialists and a persistent task queue. Simple work stays inline. Install from the checkout with `python3 -I orchestration/install.py`, then start a fresh Codex session or restart Agentopia. See [setup, recovery and verification](docs/MASTER_ORCHESTRATOR.md).

## Install on Zorin OS 18 x86-64

Download the Debian package from the private GitHub release. Choose one installation method.

- System installation with APT from the download directory

  ```sh
  sudo apt install ./agentopia_0.3.0_amd64.deb
  ```

- Per-user installation from this checkout with the package in release/

  ```sh
  bash linux/install-user.sh
  ```

The per-user installer extracts a version into ~/.local/share/agentopia and registers ~/.local/bin/agentopia and a desktop entry. It retains previous installs to avoid deleting user data. The executable is called agentopia.

## First task

1. Use **Open project** or Ctrl O. To create a directory, use **Settings**, enter a folder name and choose **New project**. The picker asks for its parent.
2. In **Conversation**, ask Codex to inspect the project and summarize test coverage. Enter sends, Shift Enter inserts a line. Ctrl J focuses the conversation. Use F11 for fullscreen.
3. For a delegation check, ask Codex to have one native explorer summarize the test entry points, wait for its response and verify the answer. Delegation is chosen by the runtime and its instructions.
4. Select a sprite, its assigned desk, or the focus list. Native replies go through the parent. An independent worker accepts its own messages. **Interrupt** targets a running managed turn.
5. Inspect **Approvals** before granting any request. A declined operation can still be followed by a successfully completed conversation. Read the report, test output and diff before accepting work.
6. Drag the horizontal and vertical dividers to resize the conversation and inspector. Drag the office to pan, double-click to center, or use the scale buttons. Coffee breaks are a user-selected idle pose. New activity takes precedence.

## Office floors

Each agent gets a desk in its department. As teams grow, additional rooms open on numbered floors. The **Office floor** selector shows the number of agents on each floor. Use **Focus office agent** to jump to a person across floors. Meetings and breaks temporarily move agents away from their desks. Removing sessions releases space automatically. More desks do not change the project’s concurrency limit or permissions.

## Subagent work pipeline

Click a subagent or worker in the office to see **Work pipeline** in the right inspector. The timeline starts collapsed. Click **Work pipeline** to open or close it. The current status appears above the five most recent steps. Expand a step to read the recorded command, output, file paths or message. Nonzero exit codes and errors are highlighted. Use **Show all** to see older steps from the latest turn. The timeline uses the project's rolling event history, so older steps can expire and some restored activity may appear as thread history.

## Project permissions

Choose permissions in **Agents** or **Workflows** when creating an independent session. Each role starts with its configured read-only or workspace setting. Roles without either setting start read-only. The selection stays with that session across restarts. It does not change the role file or other agents.

| Mode | Access |
| --- | --- |
| Read-only | Inspect files. Agentopia blocks approvals to leave the sandbox. |
| Workspace edit | Edit project files under the Codex workspace sandbox. Operations beyond it may need approval. |
| Full access | Request unrestricted commands, file and network access without routine approval. |

The role’s written instructions and mandatory Codex restrictions still apply. Reassigning a queued task resets its permissions to the new role’s default. **Settings → Project permissions** controls Codex and older editable sessions on their next turn. Running turns and pending requests keep their permissions.

## Code Review

Open **Code Review** in the sidebar to compare old and new lines. Green (+) marks additions, amber (~) pairs modified lines and red (−) marks removals. Each section has its own **Accept All** and **Reject All**.

- **Pending file requests** shows edits that Codex has paused for approval. Accept lets Codex apply a request. Reject declines it. Codex makes one decision per request, which can include multiple files. Approved operations can still fail. Check the resulting changes. Your session permissions determine which edits require approval. Changes already allowed by those permissions can go directly to disk.
- **Auto-Accept** starts off. Enable it only for trusted work. Until Agentopia restarts, it approves future eligible file requests in that project, including deletions, even while viewing another project. It leaves command and permission requests alone. Read-only workers, incomplete or redacted operations, access grants, and paths outside the project or through symbolic links are excluded.
- **Unstaged Git changes** compares tracked working files with the Git index. Use **Refresh diff** to pick up external edits. Accept stages a diff block. **Reject discards that block from disk, including edits you made yourself.** Bulk rejection of multiple blocks asks for confirmation. These actions do not commit or push. Auto-Accept never stages files. Untracked files, binary changes and unsupported patches are excluded. Diffs larger than 4 MB are unavailable.

## Live changes

Open **Git** in the bottom panel to see uncommitted changes across the repository. It checks every two seconds while open. New untracked files appear by name. Stage them to include their contents in the diff.

The other **Git** views refresh every 10 seconds while open. **Commits** shows the latest 60 commits across all refs, including author, local time and branch or tag labels. **Branches** marks the current branch and shows upstream tracking status. **Pushes** lists up to 40 remote branch updates recorded as pushes in this checkout’s reflog. A single push can update several branches. Expired records and pushes made elsewhere may be missing. These views are read-only and use local Git data. Fetch separately to update remote tracking information.

Click **Terminal** beside **Preview** to open a local shell in the selected project. Type your development command (for example, `composer run dev` or `npm run dev`) and press Enter. Commands run with your Linux user permissions, independently of Codex approvals. The shell stays running when you switch tabs. Return to **Terminal** and press Ctrl+C to stop the server. **CLI** opens a separate Codex session.

When Terminal prints a recognized local server address, **Preview** opens automatically and fills the address. In Laravel projects, Agentopia waits for the application server and ignores Vite’s asset URL. You can also open **Preview**, enter a local address and click **Open preview**. The page updates automatically if the server supports live reload. Otherwise use the reload button. The server must allow embedding. Preview opens on the right while the office and tools stay on the left. Drag the vertical divider or focus it and use the arrow keys. Double-click to reset. Expand the website for a full-width view and restore the split without reloading it. The header buttons open navigation and the inspector. Close Preview to restore the normal workspace.

## Parallel work

- In **Agents**, select permissions and choose **Add agent** to open a new chat or **Assign** to prepare a workflow. From a read-only worker, **New editable session** opens a separate workspace-edit chat with your draft or last task text for review. Reattach previous files or images if needed.
- Save prompt templates and optional model presets per project. Select dependencies and require review where appropriate. A reviewed task releases its dependants when you accept it. Reassign queued tasks from **Tasks**. Pausing keeps running work intact.
- Use **Settings → Create worktree** to create an independent branch named agentopia/NAME from HEAD. It opens as a new project. Uncommitted edits stay in the original checkout. **Git** refreshes status, checks for overlapping changed paths among open worktrees and shows tracked changes. Resolve conflicts, review and integrate explicitly with Git.
- **CLI** opens a separate interactive Codex process with its own terminal prompts. It holds the scheduling slot for that project until it exits. The office's structured event stream covers App Server conversations. The app does not infer tasks or approval decisions from terminal text.

## Build and test

Development was verified with Node 26, npm 11, Git, Python 3, make, g++, dpkg-deb and Xvfb. Build on Linux x86-64. Electron downloads its binary and node-pty builds a native module.

```sh
npm ci
npm run build
npm start -- .
npm test
npm run e2e
npm run linux
npm run deb
```

Run `npm run live` separately to exercise native delegation, follow-up, independent sessions, restart and a declined pwd approval. This uses actual Codex quota and expects the locally installed frontend-developer and backend-developer roles. Tests use temporary directories and isolated Electron profiles. The Linux test creates a temporary Git repository and worktree. See [verification results](docs/VERIFICATION.md).

Read [architecture](ARCHITECTURE.md), [implementation checklist](IMPLEMENTATION_PLAN.md), [Codex integration](docs/CODEX.md), [events](docs/EVENTS.md), [compatibility](docs/COMPATIBILITY.md), [troubleshooting](docs/TROUBLESHOOTING.md) and [third-party notices](THIRD_PARTY.md).

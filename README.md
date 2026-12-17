# Agentopia

Agentopia is a Linux desktop office for a local Codex installation. Select a project, give Codex a task and click a moving employee to inspect its actual thread. The office renders events from Codex App Server. No hosted backend or second model account is required.

## Launch

Open **Agentopia** from the application menu, or run the following from a project directory.

```sh
agentopia .
```

Install the signed-in Codex CLI separately. The launcher searches the normal PATH and ~/.local/bin. A desktop session with a different PATH can use an absolute AGENTOPIA_CODEX_BIN. Use a project you trust. Codex, installed plugins and configured MCP tools retain their normal access and network behavior. Local storage does not make model inference offline.

## Install on Zorin OS 18 x86-64

Download the Debian package from the private GitHub release. Choose one installation method.

- System installation with APT from the download directory

  ```sh
  sudo apt install ./agentopia_0.1.0_amd64.deb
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

## Parallel work

- **Agents** discovers global role files. Add a read-only employee without starting a turn, or assign a task under **Workflows**. The same role may have multiple sessions.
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

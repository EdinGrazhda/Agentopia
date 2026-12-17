# Troubleshooting

**No models, skills or MCP tools.** Check `codex --version` and `codex login status` in a terminal. Open the correct project and refresh the relevant directory. A configured MCP entry is not proof that it connected. Inspect its startup in the Codex CLI without sharing its environment or credentials.

**Codex cannot launch from the menu.** Try `AGENTOPIA_CODEX_BIN="$(command -v codex)" agentopia .`. Desktop environments may not load interactive shell startup files. If Codex depends on nvm, ensure its Node binary is also on the launcher's PATH.

**No response from a worker.** Check the project approval count, pause state, token threshold, dependencies, review gates and CLI tab. End the independent CLI to release the checkout. A read-only worker cannot accept a sandbox expansion. Submit a new appropriately scoped task instead.

**Disconnected or blocked job.** Review output and inspect Git first. A lost acknowledgement may mean a command already ran. Select the existing conversation and ask for the current status. Retry a job only when safe. A restored queue is paused by design. The app does not replay earlier approval requests.

**Missing history.** Use the exact folder that created the thread. Native handles and externally active threads cannot be resumed as independent editable sessions. Local UI history is stored in the Electron user data folder, normally ~/.config/Agentopia/office.sqlite. Close the app before backing it up. Keep the backup private.

**Worktree creation failed.** Ensure the project has a commit, its parent directory is writable, and the chosen branch name is new. Use a short name starting with a letter or digit, with optional hyphens and underscores. Never discard changes to fix a failed creation.

**Build failed.** Install build-essential, Python 3, Git and the current Node toolchain. Reinstall from the lockfile on the same Linux architecture. If package scripts are restricted, inspect the required Electron and node-pty installation steps. Do not disable the Electron sandbox. For display failures, run the packaged binary from a terminal in a graphical session and inspect errors before changing settings.

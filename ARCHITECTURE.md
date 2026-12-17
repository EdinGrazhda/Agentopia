# Agentopia architecture

## Process boundaries

- Electron main in src/main.ts owns the OS directory chooser, project registry, Git subprocesses, Codex adapters and SQLite. Canonical project paths are granted by the picker, launcher, existing recent entries or a worktree created by a constrained operation. Actions carry a project path checked against the active project. No general filesystem or shell API crosses the bridge.
- A single isolated preload exposes request, snapshot and scoped terminal listener functions. src/rpc.ts validates each action with Zod. The UI is local, sandboxed, without Node integration. Navigation, extra windows and permission requests are denied. Content Security Policy restricts scripts to application resources. Output renders as text.
- React and Zustand consume batched snapshots. Plain CSS controls the compact panel layout. PixiJS composites original low-resolution canvas textures with nearest-neighbor sampling. A two-layer canvas fallback handles unavailable WebGL. An explicit tile grid provides four-way routing without a game physics engine. The renderer reserves seats and occupied cells. It can drop frames without changing a task.
- src/runtime.ts launches a local Codex App Server over stdio for each open project. Thread creation is lazy. Independent role sessions share that project's server. Native children are observed through protocol events and bounded reconciliation reads.
- src/pty.ts launches only Codex in a separate PTY. xterm.js owns a bounded display and never parses terminal data as orchestration instructions. Switching projects uses an in-memory replay of up to 128 KiB. No terminal replay is stored in the database.

## Execution and recovery

The scheduler scans project jobs in insertion order, waits for completed dependencies and reserves a slot before asynchronous startup. One managed write-capable task can run per project, alongside explicitly read-only sessions. A second editable project can run in a separate worktree. Native fan-out remains under Codex policy. Role definitions supply model, effort, instructions and read-only restrictions, without copying credential config.

SQLite stores a bounded event tail, projects, job ownership, thread IDs, review gates, templates and per-project settings. Writes occur on actions and on a dirty-state interval. Incomplete jobs become blocked on restart. Pending approvals are never restored as grants. Queued tasks return paused. A follow-up resumes the saved thread after checking its directory. No failed turn is automatically resent.

## Security and operating limits

User prompts, project content and command output can be sensitive. The local database is private to the OS user, unencrypted. Redaction covers common token and key formats and cannot identify every secret. Do not paste credentials into prompts. Codex and MCP servers manage their own histories, authentication and sandbox settings. The app does not read auth.json, edit Codex configuration or grant unrequested MCP privileges. Opening a project is a trust decision because Codex and Git can consult local config.

Git operations use argument arrays and disable hooks and fsmonitor for host operations. No automatic merge, branch deletion, force push, discard or shutdown is implemented in the app. See docs/COMPATIBILITY.md for boundaries of concurrency and resource controls.

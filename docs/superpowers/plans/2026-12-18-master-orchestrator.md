# Master Orchestrator implementation plan

**Goal** Coordinate complex work from one request while preserving simple inline tasks and existing permission boundaries.

1. Global branch. Test the installer against disposable homes. Add the global role, scoped instruction block, entry point and durable per-workspace queue. Verify repeat installation, recovery, dependencies, concurrency, role reassignment and conflict prevention with Python unittest.
2. Desktop branch. Capture app-server start/resume payloads with Vitest. Load coordinator guidance only for the main conversation. Preserve independent specialists, native children, history imports and sessions without the role.
3. Exercise a live disposable project with Codex. Require real child activity, direct checks of results, saved evidence and restart recovery. Review the assembled changes, correct defects and rerun affected tests.
4. Merge both branches into main. Build a Linux package, test in isolation, restart the desktop app and publish a tagged release with checksums and reusable global installer.

Decisions and verification are recorded in docs/MASTER_ORCHESTRATOR.md. No user configuration, chat logs or actual project checkpoints belong in Git.

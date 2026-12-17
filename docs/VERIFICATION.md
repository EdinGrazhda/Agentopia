# Verification on Zorin OS 18.2

The 17 December 2026 release checks used the installed Codex CLI 0.178.0 and an existing authenticated account. App tests ran under Xvfb on the laptop. Live prompts used disposable folders and no implementation work was delegated to those test threads. Previews were inspected for the active office, selected child and approval UI.

| Check | Observed result |
| --- | --- |
| TypeScript, Vite and host bundling | Passed in npm run deb |
| Vitest | 24 tests passed in four files |
| npm audit | Zero known vulnerabilities reported for the locked graph at test time |
| npm run e2e | Real catalog, isolated renderer, backlog and relaunch passed |
| npm run linux | PTY launched and exited, Git diff displayed, new worktree isolated changes, stale project request rejected, actual missing-binary failure visible |
| Live packaged app | Six turns finished, including a deliberately declined command request |
| Desktop entry | desktop-file-validate passed. The user launcher opened the existing Agentopia checkout in a window titled Agentopia |
| Configuration integrity | Checksums of global config.toml, AGENTS.md and 23 role definitions matched before and after the final test sequence |

## Acceptance evidence

1. The per-user Debian extraction launched under Playwright Electron. A separate invocation of agentopia . opened a real window on the host.
2. The launcher stored the existing checkout's canonical path. The Git test opened an existing temporary repository with a dirty file.
3. The packaged catalog returned 23 roles and 64 skills.
4. A prompt entered through the main conversation reached the signed-in Codex runtime.
5. The main thread delegated to a real native explorer.
6. The explorer appeared as a separate native employee.
7. The test saw a walking pose and measured screen displacement. The office suite found paths to all 18 desks. The screenshot showed the explorer in its department.
8. Runtime events selected working, waiting and completed states. The pose tests also exercise approval, command, idle and completion behavior.
9. Clicking the moving employee's selectable target opened its actual ORBIT output.
10. The parent relay produced a LUNAR message on the same child thread.
11. Separate frontend and backend sessions completed with overlapping lifetimes. A snapshot showed both jobs in progress together.
12. The approval center showed the proposed pwd escalation. Decline cleared the request and Codex reported the command was declined. Acceptance and duplicate-response handling were also verified with a test-only protocol fixture.
13. Pointing the test launch at a missing binary produced an actual Failed task and a visible error.
14. Terminal turns appeared on the task board and in the employee state. An operation decline did not fabricate a failed or successful command.
15. Four finished jobs survived a full app restart. A follow-up on the saved main session returned RESUMED.
16. The final configuration checksum comparison passed. No test project trust entry was added by the tests.
17. Production launches use Codex App Server or the selected Codex executable. The fake protocol executable exists only under tests and is excluded from the application bundle.

Use AGENTOPIA_PACKAGE with the path to a packaged executable to run the Electron scripts against that installation. Otherwise the scripts use the local development build. Test evidence is scoped to this environment. See COMPATIBILITY.md for remaining limitations.

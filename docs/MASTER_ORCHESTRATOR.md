# Master Orchestrator

## Give Codex one request

In a fresh Codex session or Agentopia’s **Codex** conversation, give the outcome and constraints. For example, “Implement the export API and its frontend download button, cover permissions and test both.” The main session chooses relevant specialists, assigns scopes, waits for evidence and integrates the work. Simple questions stay in the main session. You do not have to create workers first.

For an explicit entry point in a trusted checkout, run one of the following.

```sh
master-orchestrator "Implement the export feature and verify it"
master-orchestrator exec "Continue my interrupted export work from the verified checkpoints"
```

The first command starts interactive Codex. The second uses noninteractive Codex and inherits its approval and sandbox behavior. Neither command grants extra permissions. Use `~/.local/bin/master-orchestrator` if that directory is outside PATH.

## Install or remove

Requires Linux, Python 3.11+, a signed-in Codex with native agents enabled and an existing set of specialist roles. Run this once from the checkout or extracted release archive, without sudo.

```sh
python3 -I orchestration/install.py
```

Restart Agentopia or start a new Codex session. The Debian package alone leaves your personal Codex configuration untouched. To remove the integration, use the same installation source and Codex home.

```sh
python3 -I orchestration/install.py --remove
```

The installer preserves config.toml, skills, hooks, MCP settings and other roles. It installs the following for the current user.

- A managed block in the active global AGENTS.md or AGENTS.override.md under CODEX_HOME (default ~/.codex), plus agents/master-orchestrator.toml.
- A launcher in ~/.local/bin and private support files in ~/.local/share/master-orchestrator, including the original instructions backup when present.

Rerunning updates only known managed content. A conflicting role, edited managed file or changed instruction block stops installation. Removal preserves other instructions and local queue history.

## Routing and permissions

Codex CLI 0.178.0 on the tested machine has native agents enabled with a maximum depth of one and two concurrent children. The coordinator therefore runs in the root. Spawning master-orchestrator as a native child only yields scoped analysis. The installer leaves these limits unchanged. Agentopia reads the global role’s instructions at main thread start and resume, preserving main model and permissions. Independent specialist sessions use their own roles. Standalone Codex uses [global instruction discovery](https://developers.openai.com/codex/guides/agents-md/) and [native subagent delegation](https://developers.openai.com/codex/subagents/).

This is instruction-driven routing. There is no background daemon, replacement of the codex executable or forced routing in clients that ignore global instructions. Applicable project rules, admin policies and available tools still control execution. Use the launcher when a client needs an explicit delegation request. Roles, skills and MCP availability depend on the current session. The workflow uses existing Superpowers skills where relevant, including planning, debugging, review, testing and verification. It never installs missing tools automatically.

## Recover interrupted work

From the same project directory, ask Codex to continue the original request. The coordinator should check outstanding work, validate saved evidence against current files and resume only after previous workers have stopped. For manual inspection or explicit recovery, replace RUN with the identifier shown by status.

```sh
master-orchestrator queue status
master-orchestrator queue status RUN
master-orchestrator queue resume RUN
```

Resume requeues active attempts and preserves verified ones. It does not restart processes. Tell Codex to continue after manual recovery. Do not resume while a worker is still running. Changes to the checkout can invalidate older evidence.

The queue lives under .agentopia-queue in the working directory, separate from the desktop task board. It is private to the OS user and self-ignored by Git. Use one consistent root per checkout. Avoid storing secrets or raw transcripts. In read-only environments without a writable queue, coordination can continue in memory with limited recovery.

Each plan records task IDs, role names, goals, relative write scopes and dependencies. Claims across runs in the same directory are serialized, capped at two and reject overlapping declared write paths. The queue is advisory for processes that ignore it. A failed attempt can be retried with another role. Verification requires nonempty evidence supplied by the coordinator, which must inspect results and run checks. The queue itself cannot establish that evidence is truthful or detect arbitrary changes to the checkout. See [the role instructions](../orchestration/master-orchestrator.toml) for the complete command protocol.

## Verify

```sh
python3 -B -m unittest discover -s orchestration
npm test
```

The optional live check uses Codex credits, the installed global workflow and a temporary Git repository. It requires Python and Node.js, two child threads and workspace writes. It checks actual spawn events, successful sandbox command output, files, dependency tracking and saved verification evidence.

```sh
python3 -I orchestration/live_check.py
```

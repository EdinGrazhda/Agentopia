# Codex integration

The adapter was built against codex-cli 0.178.0 using its generated TypeScript bindings. To compare a future version without changing the checked-in snapshot, run `codex app-server generate-ts --out "$(mktemp -d)"` and compare the generated client requests, server requests and notifications with protocol/.

The client starts `codex app-server --listen stdio://` in the project folder, negotiates initialize and initialized with human approval support and uses the existing Codex login. All messages are newline-delimited JSON. Requests use monotonically increasing IDs, response matching and a 45-second request timeout. The transport rejects oversized frames. It has no listening HTTP port.

| Purpose | Protocol |
| --- | --- |
| Discovery | skills/list, mcpServerStatus/list, model/list, thread/list |
| Lifecycle | thread/start, thread/read, thread/resume, thread/items/list |
| User input | turn/start, turn/steer, turn/interrupt |
| Requests | item/commandExecution/requestApproval, item/fileChange/requestApproval, item/permissions/requestApproval, item/tool/requestUserInput |

The main session receives coordination guidance to follow AGENTS.md and use relevant workflows. Codex loads instructions using its own trust and precedence rules. Worker launches use the global TOML directory under CODEX_HOME or ~/.codex. Symlinked role files and project-provided developer instructions are excluded from the independent launcher. Project roles remain under Codex's own native resolution. A file watcher and directory refresh update the directory. Role files need a name and description.

Parent relationships come from the subAgent thread source, subAgentActivity and collabAgentToolCall items. When a child is not fully streamed, the adapter requests bounded thread/item snapshots. Selecting a native agent relays a follow-up through its owning thread. Native child threads have no invented terminal or direct send capability. Agentopia does not tail rollout files.

Server requests are matched to a known thread, assigned local one-shot keys and checked against the original operation at reply time. Unavailable, changed, secret-bearing or oversized operations cannot be accepted. Read-only worker descendants cannot approve expansion. Permission grants are turn scoped. Secret input, MCP elicitation and unsupported requests are rejected instead of being silently approved.

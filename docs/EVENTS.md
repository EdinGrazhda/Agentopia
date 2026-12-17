# Event protocol

src/types.ts defines Update, Person, Catalog and Approval. src/core.ts maps updates into ordered Entry records. The renderer consumes a snapshot at most once per 90 ms while events are arriving. Each entry carries a local sequence, wall-clock timestamp in milliseconds, project, employee ID and type. Session, job, turn and item IDs provide correlation when available. The orchestrator uses a stable main ID within each project. Codex thread IDs remain separate.

| Source | Internal event or state |
| --- | --- |
| User submission | user, task assigned, thinking |
| thread/started and collaboration items | child, status, collaboration |
| turn/started | started and active turn binding |
| item/started and item/completed | command, test, tool, file, plan, message |
| item/agentMessage/delta | delta, folded into a final message |
| Command or patch output delta | output |
| turn/diff/updated | diff |
| thread/tokenUsage/updated | usage with cumulative token count |
| Server request and serverRequest/resolved | approval, resolved |
| turn/completed | completed, error or interrupted |
| Transport closure | disconnected |

Completed item IDs and turn endings are deduplicated in the adapter. Replay and prior-turn usage cannot bind a new task. Current job state is derived from authoritative events, separate from character poses. Approval state takes priority. Presentation-only motion follows the path to a desk, a shared waiting area, or the meeting room during a reported collaboration wait. The inspector retains the last outcome after the celebration settles.

The database retains up to 600 recent entries per project. The conversation view renders a 160-entry tail. A summary and incremental output may both be available. History is best-effort with bounded server reads. An abrupt process failure can lose recent buffered events. The event tail is for inspection, not a durable audit trail.

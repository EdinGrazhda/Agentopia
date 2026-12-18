<!-- agentopia:master-orchestrator:start -->
## Master Orchestrator

For every top-level request, act as master-orchestrator. Understand the goal, constraints, applicable instructions and success checks. Handle simple tasks directly. For substantial multi-step work, **use native subagents** for useful bounded tasks without asking for individual prompts. Before dispatch, read the developer_instructions in `${CODEX_HOME:-$HOME/.codex}/agents/master-orchestrator.toml` and follow its queue, coordination and verification workflow. On continuation check saved progress first. Respect explicit no-delegation rules, native tool availability, skills with special handling and stricter project or platform limits. Never delegate from a child. Independent specialists follow their assigned scope.
<!-- agentopia:master-orchestrator:end -->

# Third-party materials

No game art, character sheets, maps, music or reference implementation code were imported from the example offices. Agentopia's sprites, rooms and launcher icon are drawn from original shapes. Generated protocol declarations under protocol/ come from the installed OpenAI Codex CLI. See [the Apache license](docs/APACHE-2.0.txt).

## Research notes

| Reference | License check and design decision |
| --- | --- |
| [OpenAI Codex](https://github.com/openai/codex) | Apache-2.0. Use the installed App Server protocol and existing login. |
| [Superpowers](https://github.com/obra/superpowers) | MIT. Workflows stay in the user's existing skill installation. |
| [VoltAgent subagents](https://github.com/VoltAgent/awesome-codex-subagents) | MIT. Global role definitions supply employee metadata. |
| [Pixel Office](https://github.com/frankshane/pixel-office) | No repository license identified. Compared read-only rollout monitoring with supported thread events. No reuse. |
| [Pixel Agents](https://github.com/pixel-agents-hq/pixel-agents) | MIT repository. Separate art licensing concerns led to entirely original artwork. |
| [Pixel City](https://github.com/jkasun/pixel-city/blob/main/LICENSE) | FSL-1.1-Apache-2.0. Evaluated terminal-centric sessions, without importing implementation or assets. |
| [Agent Office](https://github.com/bas3line/agent-office) | MIT. Compared activity indicators and session discovery. No log scraping in this implementation. |

The desktop package contains Electron's LICENSE and LICENSES.chromium.html and a THIRD_PARTY.txt built from installed runtime dependencies. Generate the latter with `node linux/notices.mjs`. Exact versions and integrity hashes are in package-lock.json.

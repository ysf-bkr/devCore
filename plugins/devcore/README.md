# DevCore V2 Plugin Runtime Adapter (experimental)

Typed OpenCode plugin tools that wrap the deterministic tracker
(`.devcore/scripts/track.mts`). The plugin is a **thin transport** — the evidence
chain stays exactly where it is: in `track.mts` (ROADMAP ground rule #3: *the
evidence chain is sacred*).

## Why

Agent permission patterns that match shell **command text** are not a hard sandbox
(see `SECURITY.md`, "Known limitations"). Typed tools remove free-form command
strings from the agent's hands:

| Risk (command-text world) | This plugin |
| --- | --- |
| Agent writes `node .devcore/scripts/track.mts assign ...` — the allow-list matches raw text | Agent calls `devcore_assign` with typed arguments; the plugin builds the argv itself |
| Quoting/interpolation tricks could reshape tracker flags | `spawnSync("node", [trackPath, ...args])` — argv array, **no shell, no interpolation** |
| Agent-supplied values could smuggle `--flags` | Runtime guards reject any value starting with `--`, plus enum/required/type checks on every field |
| Role rules live only in markdown | Mutation tools are **role-gated by the calling agent identity** (`context.agent`), fail-closed when identity is unknown |
| Evidence actor could be spoofed via `--owner` text | The caller identity is recorded as the actor (`DEVCORE_ACTOR`) |

## Tools

| Tool | Maps to | Allowed callers |
| --- | --- | --- |
| `devcore_assign` | `track.mts assign` (locks criteria + verification command + file ownership + dependencies) | `DevCore` only |
| `devcore_finish` | `track.mts finish` — `PASS` never accepts a command: the tracker runs the command recorded at assign time and PASSes only on exit 0 | workers; the orchestrator additionally records `implemented` + `FAIL` (result-aware gate) |
| `devcore_retry` | `track.mts retry` (new attempt after FAIL; max 3, then escalate) | `DevCore` only |
| `devcore_status` | `track.mts summary/report/next/show/list` (read-only) | any agent |

Timeouts: 30 s default; `finish` gets 10 min (it executes the recorded
verification command). Tool output is capped at 20 000 chars.

## Status & activation

**Wired into every installer** (`install.mjs` primary; `install.py`, `install.sh`,
`install.ps1` fallbacks), **local mode only**: `--global` skips the plugin with a notice, because the plugin
resolves `.devcore/scripts/track.mts` from its load location
(`ctx.location.directory`). `verify.sh §4h` + cross-file consistency checks lock
the wiring and the safety markers (argv-array spawn, role gates, `--`-shape
rejection, no `any`, clean security scan). `install.json` records a `plugins` key.

After installing — or after manually copying `index.ts` to
`<project>/.opencode/plugins/devcore.ts` — run `opencode service restart`.
A freshly added plugin file is **not** reliably evaluated by a running service
on its own (observed 2026-12-19 on v2.6.4: the file loaded only after the
installer's `opencode.json` rewrite triggered a config reload; a restart is the
deterministic path — or `opencode run --standalone` for a private server). Agent instructions (DevCore, Tester) prefer the typed tools; the
allowlisted shell commands remain the fallback.

## Compatibility evidence (OpenCode v2.6.4, 2026-12-19)

Platform probe (scratch project, logged `execute.before`/`after` plugin):

- Sub-agent tool calls **do** fire plugin hooks. Event fields:
  `agent, codemode, id, info, input, messageID, sessionID, tool`. The historical
  concern (`anomalyco/opencode#5894`, Dec 2025, v1.0.182) does not reproduce:
  thread investigation showed hooks always fired for sub-agents (the original
  repro wrapped grep in `bash`), and the real bypass (batch tool calling
  `tool.execute()` without `Plugin.trigger()`) was fixed by hook
  centralization (`#13524`, closed Apr 2026). Agent identity in hook input
  (`#15403`) is present in v2.6.4.
- V1 plugin code does **not** run on V2 (`Plugin.define` + `ctx.*` API); this
  plugin targets V2 only.

End-to-end skeleton probe (scratch project, real `track.mts`, free
`opencode/deepseek-v4.1-flash-free` model):

1. `DevCore` agent → `devcore_assign` ×2 → `assigned: #1 Backend`, `assigned: #2 Tester`, both `owner DevCore` (identity from `context.agent`).
2. `Tester` agent → `devcore_finish {"id":"2","result":"PASS"}` → `finished: #2 -> PASS (exit=0)`; tracker ran the recorded command itself, stored evidence, and the propagation guard correctly refused to pass `#1` (still `assigned`, not `implemented`).
3. `Boss` agent (outside every allow-list) → `devcore_status kind=report` worked (read-only) → `TASK-1 … VERIFIED`; `devcore_assign` → `denied: … restricted to: DevCore (caller: general)` — the gate named the **subagent-originated** caller correctly and failed closed.

## Limitations / next steps

- Local-mode installs only (`--global` skips the plugin — load-location
  resolution); global adoption would need a session-aware tracker path.
- Tracker path resolves once from `ctx.location.directory` (project-local
  placement required).
- `node` must be on the server's `PATH` (same requirement as `track.mts`
  itself: Node ≥ 22.5, `node:sqlite`).
- Worktree isolation per subagent (ROADMAP phase 4 / `core/workspace`) is
  intentionally out of scope here.

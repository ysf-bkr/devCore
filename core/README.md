# core/ — Planned Engine Code (NOT wired)

**Status (v0.1.0): this tree is a design prototype, not the live runtime.**
No working code imports `core/` — the live engines are the zero-dependency `.mts`
scripts under `scripts/` (installed per project as `.devcore/scripts/`), and the live
OpenCode integration is the discovery layer (`.opencode/` agents/commands/skills) plus
the experimental plugin runtime adapter (`plugins/devcore/`).

| Module here | Prototypes | Live counterpart today |
| --- | --- | --- |
| `tracker/` | Tracker engine | `scripts/track.mts` |
| `router/` | Specialist routing | `scripts/router.mts` |
| `scheduler/` | Batch scheduling | `scripts/scheduler.mts` |
| `runtime/` | `RuntimeAdapter` + `ForgeAgent` contract | OpenCode discovery layer + `plugins/devcore/` (`runtime/opencode/` is an empty placeholder) |
| `orchestrator/` | Orchestration loop | `agents/devcore.md` instructions |
| `evidence/` | Evidence chain | `track.mts` evidence storage |
| `security/` | Pattern scans | `scripts/security-check.mts` |
| `workspace/` | Git-worktree isolation | none yet — `index.mts` helpers exist, imported nowhere (ROADMAP phase 4/6 candidate) |

Why it exists: the platform-agnostic `RuntimeAdapter` contract is a roadmap direction
(ROADMAP phases 4/6). Why it is not wired: the scripts are proven, gated by
`verify.sh`, and dependency-free — replacing them is a deliberate phase, not an accident.

**Anti-drift rule:** `core/` and `scripts/` must never become two sources of truth.
When a module here is promoted to live, its script counterpart is retired in the same
change and the `verify.sh` gates move with it.

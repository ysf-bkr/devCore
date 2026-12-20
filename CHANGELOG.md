# Changelog

> Historical entries below use the file names valid **at the time of each change** (e.g.
> `track.mjs`). The current scripts are TypeScript `.mts` — see the conversion entry in
> Unreleased. Historical records are intentionally not rewritten.

## Unreleased

### Full-project review fixes (2026-12-20)

- **Tracker**: `retry` now carries the file claim over to the new attempt (the
  file-ownership guard previously lost the retried task's files); `report`
  reflects the LATEST attempt per role (a live retry no longer reads as its
  older FAILED attempt); `heartbeat` refuses closed (PASS/FAIL) records — a
  dead lease can no longer be revived; a timed-out verification command is
  labelled as a timeout (rc 124) instead of a mystery failure; usage text
  lists `heartbeat`/`next`.
- **Engines**: `openapi-check.mts` resolves the spec positionally (flags and
  their values before the spec no longer hijack the filename), counts a
  declared `200` OR `201` as the happy path (was: both), and accepts Swagger
  2.0 `securityDefinitions`; `scheduler.mts` accepts `--max-parallel` before
  the plan path; `security-check.mts` never follows symlinks (cycle-safe).
- **Agents**: `devcore.md` corrected — `devcore_finish` authority (orchestrator
  records `implemented` + `FAIL`, never PASS), plan schema path, and Tester-FAIL
  semantics (no propagation on failure).
- **Docs**: bilingual README (README.md English + README.tr.md Türkçe);
  `database/README.md` marks the planned SQL schema NOT wired (live schema is
  inline in `track.mts`); SECURITY.md `.mts` name; backup path in CHANGELOG;
  README installer side-effects + full documentation index; ARCHITECTURE
  engine table + manifest keys; ROADMAP env-var name; Node version parity.
- Gates: 9 new regression gates (retry-files, report-latest, heartbeat-closed,
  timeout label, symlink skip, scheduler/openapi argument order, 200-only
  happy path). Suite: 150 ok / 0 fail.

### Bugfixes (found by the live E2E dogfood run, 2026-12-19)

- **Plugin shadow-DB bug**: `devcore_*` typed tools spawned `track.mts` without pinning `cwd`; `track.mts` resolves its DB from `process.cwd()` and runs recorded verification commands in its own cwd — typed tools could write a shadow `tracker.db` under the OpenCode server's cwd and execute verification in the wrong directory (false PASS/FAIL risk). `runTracker` now pins `cwd` to the project root derived from the tracker path. Proven live by rowid evidence (typed assign reported `#1` while the canonical DB was empty); gate added in `verify.sh` §4h.
- **File-ownership guard vs the documented Phase-2 pattern**: `agents/devcore.md` assigns the specialist AND the Tester record with the same `--files`, but the guard compared against every active record — including same-`task_ref` rows — and refused the documented pattern. The guard now exempts the same `task_ref` (one unit of work); cross-task conflicts stay refused, matching SECURITY.md's threat model ("two live tasks"). Regression gates added in `verify.sh` §4c.
- **cwd-pin off-by-one (caught by E2E-2)**: the first cwd fix walked two levels up from `track.mts`, landing in `.devcore/` — the shadow DB merely moved to `.devcore/.devcore/tracker.db`. The resolution now walks three levels to the project root; `verify.sh` §4h gates the three-level expression.
- **Result-aware finish gate v2 (caught by E2E-2)**: the gate blocked the orchestrator from recording `FAIL` on a blocked specialist report — an action `agents/devcore.md` Phase 2 explicitly requires. `FAIL`/`implemented` are now open to workers + orchestrator; `PASS` stays with the workers (the tracker still enforces Tester-only PASS).

### Repo hygiene & dogfooding (post-review)

- **CI fixed**: `.github/workflows/ci.yml` ran `bash scripts/verify.sh` — a path that does not exist (the suite lives at the repo root); every CI run since the initial commit failed. It now runs `bash verify.sh`.
- `core/README.md`: the planned-engine tree is explicitly marked **NOT wired** (no live code imports it; the working engines are `scripts/*.mts`) with a module→counterpart map and an anti-drift rule.
- `docs/AGENT-ROADMAP.md`: dated addendum (DeveloperCore → DevCore rename, `install.mjs`, plugin adapter) — same pattern as `AUDIT.md`.
- `agents/devcore.md`: **Small-Task Mode** cost threshold — single small tasks skip scheduler/parallel-round machinery but keep the plan-check gate and the evidence chain.
- Dogfooding: the repo now carries its own `AGENTS.md` (house rules adapted from the template) and `tasks/` scaffolding (local state, gitignored); the tracker is initialized.

### Node.js installer — primary path

- `install.mjs`: pure Node ESM installer (zero runtime dependencies) with the same behavior as `install.py` — bundle detection, backups, legacy cleanup, model overrides, manifest (with `plugins` key), `opencode.json` merge, and local-only plugin wiring. `install.py` / `install.sh` / `install.ps1` remain fallbacks; `install.bat` now prefers Node.
- README: quick-start switched to `node /tmp/dc-install.mjs`; new **One-Prompt Install** section — a copy-paste prompt that makes OpenCode install, configure, and verify DevCore itself (Node ships with OpenCode — no Python).
- `verify.sh` §1 syntax-checks `install.mjs` and §2b runs it against temp projects (files + manifest + plugin present; `--global` skips the plugin with a notice); consistency guards cover `install.mjs`.
- Installer validation parity across all four installers: malformed and unknown-agent `--model` items are warned and skipped everywhere (`install.py` previously crashed on malformed items); `install.sh` / `install.ps1` manifests now record the applied models; `--runtime` is rejected outside `opencode` in `install.mjs` / `install.sh` too (py/ps1 already validated). Gated by `verify.sh` §2c.

### V2 plugin runtime adapter (experimental skeleton)

- `plugins/devcore/index.ts`: typed `devcore_assign` / `devcore_finish` / `devcore_retry` / `devcore_status` tools wrapping `.devcore/scripts/track.mts` — arguments validated (JSON schema + runtime guards that reject `--`-shaped values), tracker spawned as an argv array (no shell, no interpolation), mutation tools role-gated by the calling agent identity (`context.agent`, fail-closed), caller recorded as evidence actor (`DEVCORE_ACTOR`). The evidence chain stays in `track.mts` (ground rule #3).
- Compatibility verified on OpenCode v2.6.4 (2026-12-19): sub-agent tool calls fire plugin hooks with agent identity — the historical concern that subagent calls might bypass plugin enforcement does not reproduce on this version. Live E2E probe: two `assign` records (owner recorded), Tester `finish PASS` (exit 0, evidence stored, propagation guard held), read-only `status report`, and a role-gate denial that correctly named a subagent-originated caller.
- Wired into all three installers (local mode; `--global` skips with a notice — the plugin resolves `.devcore` from its load location) and gated by `verify.sh §4h` + cross-file consistency checks (argv-array spawn, role gates, `--`-shape rejection, no `any`, clean security scan, installer wiring, agent guidance). `install.json` now records a `plugins` key.
- Result-aware finish gate: the orchestrator may record `implemented` only (specialist reports) — PASS/FAIL stay with the workers, mirroring `track.mts` semantics. (Superseded later by the v2 gate — see above: the orchestrator also records `FAIL` for blocked specialist reports; PASS still stays with the workers.)
- Agent instructions (DevCore, Tester) prefer the typed tools; the allowlisted shell commands remain the fallback. After installing, run `opencode service restart` so the service evaluates the new plugin file. Details + evidence: `plugins/devcore/README.md`.

### Deterministic install + startup self-check

- All installers (mjs/py/sh/ps1) write `.devcore/install.json` (version, source, timestamp, target, agents, scripts, commands, skills, plugins, models, tokeneconomizer) — the agent's startup check reads it instead of guessing. Missing/incomplete install now produces an actionable message, never "file not found".
- `/install` and `/developercore` prompts no longer ask the user for a target directory or to choose models — always the current project root, bundled defaults, `--model` only on explicit request. (Those prompts were later superseded by `/devcore`; the no-prompt install policy carries over.)
- DeveloperCore gained an "Install check" startup step; `check-consistency.mts` and `verify.sh` lock the new behaviour.

### Orchestrator discipline (delegation-only)

- `agents/developercore.md`: new binding **orchestration-only policy** — the orchestrator never writes/edits source code, tests, or config; every implementation is dispatched to the matching specialist via `subagent` and the orchestrator waits for the report (previously both paths were permitted, and the live test showed the agent implementing the work itself). After a failed attempt the orchestrator opens a `retry`; it never takes over the work.
- Orchestrator permissions hardened: shell is now **catch-all deny first** with a narrow allow list (tracker, security scan, read-only git, installer/model tooling for `/install`) — no build/test-runner/arbitrary file-writing access. Edit denied on `.opencode/**`: the tracker, agent definitions, templates, and commands are read-only for every agent, closing the observed "orchestrator edits `track.mjs`" hole.
- Specialists (Backend/Frontend/Database/Mobile/Security): edit denied on `.opencode/**` and `track.mjs` shell access denied — a specialist that could `assign` a Tester record with an arbitrary `--command` could forge its own PASS (same escalation path previously closed for the Tester).
- README updated to document the delegation-only policy and the read-only orchestration machinery.
- Project boundary check: before any analysis the orchestrator verifies the cwd is a real project; from a home/temp directory it stops and asks the user instead of treating installed tooling (e.g. `~/TokenEconomizer`) as a project.
- First-round compliance gate: if implementation/test work starts without the two `track.mjs assign` records, the orchestrator stops and reports the policy failure instead of continuing silently.
- Orchestrator shell hardened further: the broad `bash *` / `python3 *` / `curl *` / `powershell *` allows were replaced with narrow, documented installer commands — arbitrary file writes via shell are no longer available even during normal sessions.
- `check-consistency.mjs` now guards all of the above (project boundary, compliance gate, no broad shell allows, tracker/edit denials across all agents).
- Repo-root `opencode.json` now uses a relative `instructions` path (portable across machines).
- Installers now back up existing agent files before replacement (`install.py`, `install.sh`, `install.ps1`; `install.bat` delegates to them) — custom model lines and local edits are recoverable under `.devcore/.backups/<timestamp>/agents/` instead of being silently overwritten. `verify.sh` checks this dynamically; `check-consistency.mjs` guards all three installers.
- All installers now warn (never block) when the target directory is the home/temp folder or has no project markers — prevents silent installs into the wrong root while still allowing a brand-new empty project.
- Specialists can no longer edit `tasks/**` (permission deny + Forbidden rule): task records are the orchestrator's single source of truth — specialists report back in their final response instead. Guarded by the consistency gate.
- `install.py` model fallback now filters obvious non-chat models (embedding/rerank/ASR/OCR/guard/...) before choosing a fallback, so an agent can no longer silently end up on a transcription or embedding model when its bundled default is unavailable.
- **Scripts converted to TypeScript**: `track.mjs`, `security-check.mjs` and `check-consistency.mjs` are now `track.mts`, `security-check.mts`, `check-consistency.mts` — typed (row/statement interfaces, typed signatures), ESM-explicit via the `.mts` extension (no MODULE_TYPELESS warning), executed directly through Node type-stripping (Node >= 22.6, no build step, no tsc, still zero-dependency). All references updated across agents (permission patterns now `node .opencode/scripts/track.mts*`), slash commands, README, skill docs, installers and `verify.sh`; `verify.sh` smoke-runs the `.mts` sources (`node --check` does not strip types). Old `.mjs` files are removed from installs by the scripts-dir backup/replace.

- **v0.2 — Phase 5 (Verification Engine, v1 additive)**: `track.mts report` — a read-only verification-coverage report grouped by `task_ref` (per-task specialist/Tester status, evidence presence, and a `VERIFIED` / `PENDING` / `FAILED` / `! PASS-NO-EVIDENCE` verdict). It surfaces test coverage and flags any PASS without evidence, and it deliberately does **not** alter the proven Tester→specialist propagation. `verify.sh` gates it. Criteria-level recording and a deliberate design for tightening PASS propagation remain.
- **v0.2 — Phase 3 (Automatic Agent Router, v1)**: `scripts/router.mts` — deterministic specialist-alignment validator (zero deps, `.mts`, not an AI agent). The planner proposes each task's `specialist`; the router checks it against file/keyword signals (database/mobile/frontend/backend via `files`, security via auth keywords, Tester always fits) and logs per-task reasoning. Advisory by default; `--strict` turns a clear mismatch into a failure. Orchestrator gained a "route-check" step + permission; `verify.sh` §4e locks it. Complements the planner (which specialist) and `plan-check.mts` (valid specialist).
- **v0.2 — Phase 4 (Dependency Resolver & Scheduler, v1)**: `scripts/scheduler.mts` — deterministic rule engine (zero deps, `.mts`, not an AI agent). Reads `tasks/PLAN.md` and computes execution batches: topological order (a task runs only after its `dependsOn`), at most `--max-parallel N` tasks per batch (default 3 / `DEVELOPERCORE_MAX_PARALLEL`), and no two same-`file` tasks in one batch; cycles/unmet dependencies are reported, never scheduled. Orchestrator gained a "schedule" step + `scheduler.mts` shell permission; `verify.sh` §4d locks parallel batching, topological order, cycle rejection and file-clash splitting. Complements the Tracker's runtime `--depends-on`/`next` readiness.
- **v0.2 — Phase 2 (Automatic Task Planner, v1)**: `scripts/plan-check.mts` — deterministic plan validator (zero deps, `.mts`). Parses the embedded ```` ```plan ```` JSON block of `tasks/PLAN.md` and enforces a hard gate: unique stable `TASK-N` ids, valid specialist, non-empty `criteria` + `command`, `dependsOn` must reference existing tasks and form a DAG (no cycles), and no two independent tasks may target the same file. Soft warnings for missing `files` / duplicate criteria. Orchestrator gained a draft→validate→assign planning step and the `plan-check.mts` shell permission; `verify.sh` §4c locks the behavior (valid plan passes; cycle / file-clash / missing-block rejected).
- **v0.2 prep — Phase 1 (protect the current system)**: `ROADMAP.md` added (phased plan; version stays 0.1.0 until v0.2 is deliberately released). Regression gate locked in `check-consistency.mts`: DeveloperCore is the only `primary` agent, the 6 specialists + Tester are `mode: subagent`, and the orchestrator holds a `subagent` allow rule for each — subagents can never become user-selectable again.

## 0.1.0 — 2026-12-18

First public release: multi-agent, evidence-driven orchestration for OpenCode.

### Package

- 7 agents: DeveloperCore orchestrator (primary) + Backend / Frontend / Database / Mobile / Security specialists + Tester (subagents; single-direction chain)
- 15 skills (Node/TS/Go/Rust, React/Vue/Next/RN, security, testing, theming, MCP)
- 7 slash commands (`/tasks`, `/task-add`, `/task-filter`, `/task-show`, `/task-finish`, `/task-retry`, `/security-scan`)
- SQLite evidence tracker (`scripts/track.mjs`, zero dependencies, `node:sqlite`): PASS exists only on Tester records; the verification command is locked at assign time and executed by the tracker itself (exit 0 required); append-only event log; retry limit 3 per (task id, agent) with escalation
- Installers for macOS/Linux/Windows (Python optional — bash, PowerShell and Node fallbacks; dynamic model resolution against the real `opencode models` list)
- Optional TokenEconomizer plugin linkage (`--no-tokeneconomizer` to skip)
- Local verification suite: `scripts/verify.sh` (32 checks) + `scripts/check-consistency.mjs` cross-file consistency gate, wired into the pre-commit hook

### Defaults

- Bundled default models are OpenCode's free `opencode/*` models (no API key needed): `opencode/nemotron-3.5-super-vl-free` for the verification chain (DeveloperCore + Tester), `opencode/deepseek-v4.1-flash-free` for the specialists

### Hardening included in this release

- Tester shell permissions: catch-all deny ordered first (OpenCode "last match wins"); tracker access narrowed to `finish`/`show`/`list`/`summary` (no `assign`/`retry` — closes a self-assignment escalation path); Go/Rust test runners and monorepo `npm --prefix` patterns added
- PASS propagation applies **only** to specialist records that reached `implemented`; unfinished records are surfaced to the orchestrator instead of silently passing
- Specialist implementation notes are preserved on propagation (`original note | via Tester #id`)
- An already-FAIL record cannot be re-FAILed without `retry` — failure reasons are never overwritten
- Stable task ids (`TASK-N`) mandated as the tracker `task_ref` (attempt counting and propagation key on it)
- Phase-1 parallel tracking: `assign` is an atomic claim (`BEGIN IMMEDIATE`, WAL + busy_timeout) keyed by `(task_ref, agent)` — no double assignment; `heartbeat` refreshes leases; `--depends-on` blocks unmet prerequisites; `--files` refuses a second live task on the same target file; `next` lists ready assignments; every event records an `actor`. Existing DBs are migrated in place. Parallel **execution** (several specialists at once) is enabled only for isolated tasks.
- 40-check verification suite now includes concurrent-assign, owner/actor, lease, dependency and `next` gates (6 new dynamic checks).
- Live two-task trial in a sandbox project (free `opencode/*` models): two parallel DeveloperCore rounds with disjoint files (`apps/a.js`, `apps/b.js`) both delegated to Backend subagents, both verified by Tester subagents, all four tracker records PASS with exit=0 evidence, zero file conflicts and zero `.opencode/**` edits. Based on that evidence, `developercore.md` gained a **Parallel rounds** section: 2–3 ready tasks per round, all records opened before dispatch, all specialists/Testers launched in parallel batches, evidence handled per task; overlapping files or shared test state force sequential rounds.
- Second live trial (single session, real models): one DeveloperCore round completed TASK-3 + TASK-4 in parallel — four records opened before dispatch (`--files` ownership), both Backend specialists and both Testers launched in parallel batches, all 8 tracker records PASS with exit=0 evidence (8/8 and 7/7 tests), zero file conflicts, orchestrator wrote no code.
- Installer consistency: canonical `/install` command text shared by all three installers; backup-before-replace in every installer (under `.opencode/.backups/`, outside discovery paths); provider merge semantics aligned (project config wins); PowerShell reads/writes files via .NET UTF-8 (no ANSI corruption, JSON written **without BOM**); `install.bat` prefers the `py` launcher over the Microsoft Store `python` stub
- `security-check.mjs`: prose files (`.md`, `.txt`) skipped to avoid documentation false positives; per-line opt-out via `security-check:ignore`
- Missing `LICENSE.txt` files added for `theme-factory`, `webapp-testing` (Apache-2.0) and `react-native-best-practices` (MIT)
- `templates/AGENTS.md` mobile list guidance aligned with the RN skill (FlashList)

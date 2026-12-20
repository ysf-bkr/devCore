# DevCore Roadmap

**Current version:** 0.1.0 · **Target:** v0.2 — Automatic Orchestration

Direction: not "more features fast", but making the existing system **smarter, more
trustworthy, and more automatic** — without ever breaking what already works. Every
phase is gated by the evidence discipline the project is built on: a change is only
done when the verification suite (`verify.sh`, repo root) and the consistency gate stay green.

---

## Phase 1 — Protect & analyze the current system  *(in progress)*

Goal: develop without breaking the working system.

- [x] Compare GitHub version with the local working tree (`git fetch`; local == `origin/main`).
- [x] Review all agent instructions (`agents/*.md`).
- [x] Review skill files (`skills/*/SKILL.md`).
- [x] Analyze `scripts/track.mts` functions.
- [x] Test the current task flow end-to-end (tracker gates in `verify.sh`).
- [x] Run the existing tests and record results (`verify.sh` → 42/42 green).
- [x] Ensure critical files are recoverable (Git history + `.devcore/.backups/` on install).
- [x] Add regression tests that preserve current behavior:
  - agent **modes** — DevCore is the only `primary`; the 6 specialists + Tester are `subagent`;
    orchestrator holds a `subagent` allow rule for each (locked in `check-consistency.mts`).

## Phase 2 — Automatic Task Planner  *(P0 — in progress)*

Analyze the user's request automatically; split big tasks into small ones with explicit
acceptance criteria; decide which specialists are needed; detect dependencies and missing
requirements; validate the plan before executing; record the plan in the Tracker.

Principle (matches the router note): **the AI proposes, deterministic rules validate** — no
separate AI planner agent; the validator is testable and cannot be talked out of a "no".

**Built (v1 — deterministic gate):**
- `scripts/plan-check.mts` — validates `tasks/PLAN.md` (embedded ```` ```plan ```` JSON). Hard
  rules: unique stable `TASK-N` ids, valid specialist, non-empty `criteria` + `command`,
  `dependsOn` references exist and form a **DAG**, no two independent tasks share a file.
  Soft warnings: missing `files`, duplicate criteria, empty `request`. Exit 0 = assignable.
- Orchestrator: a planning step (draft → validate → assign) + `plan-check.mts` shell permission.
- `verify.sh` §4c gates: valid plan passes; dependency cycle / file clash / missing plan block rejected.

**Next:** dependency/matrix refinement, optional `plan_ref` linkage in the Tracker, and
missing-requirement heuristics.

## Phase 3 — Automatic Agent Router  *(P0 — v1 built)*

Route each task to the right specialist: task-type selection, tech-stack detection,
file/folder-based matching, multi-specialist tasks, supported-technology fallback, and
logged reasoning. First version = deterministic rules that validate an AI-proposed choice,
not a separate AI agent.

**Built (v1):**
- `scripts/router.mts` — deterministic specialist-alignment validator (zero deps, `.mts`, not
  an AI agent). The planner proposes each task's `specialist`; the router checks it against
  file/keyword signals (database/mobile/frontend/backend via `files`; security via auth
  keywords; Tester always fits). Logs per-task reasoning; advisory by default, `--strict`
  turns a clear mismatch into a failure.
- Orchestrator: a "route-check" step + `router.mts` shell permission.
- `verify.sh` §4e gates: matching plan passes; `--strict` rejects a mismatch; advisory warns.

**Complements:** the planner decides *which* specialist; `plan-check.mts` rejects unknown
specialists; `router.mts` catches *mis*assignments. **Next:** multi-specialist tasks and
tech-stack-aware fallback.

## Phase 4 — Dependency Resolver & Scheduler  *(P0 — in progress)*

Build the task dependency graph; run independent tasks in parallel; order dependent tasks;
detect agents writing to the same file and prevent clashes; block downstream tasks when a
dependency fails; configurable max-parallelism; recovery for half-finished tasks.

Principle: **a rule engine, not an AI agent** — deterministic, testable, zero dependencies.

**Built (v1):**
- `scripts/scheduler.mts` — reads `tasks/PLAN.md` and computes execution batches: topological
  order (a task runs only after its `dependsOn`), at most `--max-parallel N` per batch
  (default 3 / `DEVCORE_MAX_PARALLEL`), and no two same-`file` tasks in one batch.
  Cycles / unmet dependencies are reported, never scheduled. Exit 0 = schedulable.
- Orchestrator: a "schedule" step (validate → schedule → run each batch as a Parallel round)
  + `scheduler.mts` shell permission.
- `verify.sh` §4d gates: parallel batching, topological order, cycle rejection, file-clash split.

**Complements (not replaces) the Tracker:** `track.mts --depends-on` + `next` give runtime
readiness; the scheduler gives the upfront batch order. Recovery of half-finished tasks
reuses the existing retry/lease machinery.

**Next:** downstream blocking on a *failed* dependency (not just pending), and wiring the
scheduler output straight into Parallel-round dispatch.

## Phase 5 — Verification Engine & Tracker integrity  *(P0 — in progress)*

Per-task acceptance criteria; record which criteria the Tester verified; specialist-level
PASS/FAIL; **prevent a PASS from silently spreading to other specialists**; store real test
output; report coverage; record failure reasons; block "unverified = done". Tracker:
transactional state changes, atomic events, owner-checked heartbeat, safe lease expiry,
crash recovery, preserved retry history, per-task evidence links, SQLite migration tests.

**Already enforced by the Tracker (0.1.0):** per-task `criteria`, real command output stored
as `evidence`, FAIL requires a concrete reason, PASS only on exit 0 (blocks "unverified =
done"), guarded Tester→specialist propagation.

**Built (v1, additive — does not touch the proven propagation):**
- `track.mts report` — read-only verification-coverage report grouped by `task_ref`: per-task
  specialist/Tester status, evidence presence, and a verdict (`VERIFIED` / `PENDING` /
  `FAILED` / `! PASS-NO-EVIDENCE`). Surfaces coverage and flags any PASS without evidence.
- `verify.sh` gate: the report command emits coverage verdicts.

**Next:** criteria-level verification recording, and a careful design for tightening PASS
propagation (high-risk — touches the evidence chain, so it is designed deliberately, not rushed).

## Phase 6 — Security & OpenCode compatibility

Safe shell execution (remove `shell: true` where possible), isolated test environment,
file-access boundaries, path-traversal checks, no secrets in logs, centralized permission
validation, a threat model. Keep the OpenCode integration intact: agent definitions, skill
system, standardized inter-agent messaging, non-breaking install, model choice in config,
multi-provider compatibility tests, version-compatibility checks, install/uninstall tests.

**Started (experimental):** `plugins/devcore/` — V2 plugin runtime adapter: typed
`devcore_assign/finish/retry/status` tools wrapping `track.mts` (validated arguments,
argv-array spawn — no shell text patterns, role gating by calling-agent identity,
`DEVCORE_ACTOR` evidence attribution). The evidence chain stays in `track.mts`
(ground rule #3). Verified on OpenCode v2.6.4 (2026-12-19): sub-agent tool calls
pass plugin hooks with agent identity (the historical subagent-bypass concern
does not reproduce on this version);
E2E probe: assign ×2 → Tester finish PASS (exit 0, propagation guard held) →
status report → role-gate denial naming a subagent-originated caller.
**Wired:** all three installers copy the plugin to `.opencode/plugins/devcore.ts`
(local mode; `--global` skips with a notice — the plugin resolves `.devcore` from
its load location); `verify.sh §4h` + consistency guards lock the wiring and the
plugin's safety markers; agent instructions (DevCore, Tester) prefer the typed
tools with the allowlisted shell as fallback; the finish gate is result-aware
(orchestrator records `implemented` + `FAIL` for specialist reports — never PASS;
PASS stays with the workers).
See `plugins/devcore/README.md`.

## Phase 7 — Open-source v0.2

ARCHITECTURE.md · ROADMAP.md · CONTRIBUTING.md · SECURITY.md · CHANGELOG.md · GitHub Actions
CI · Linux/Windows/macOS tests · sample project & usage scenarios · install documentation.

---

## Done outside the phased plan (0.1.0 hardening)

- **Node.js installer (primary path)**: `install.mjs` — pure Node ESM, zero runtime
  dependencies; `install.py` / `sh` / `ps1` remain fallbacks; `install.bat` prefers
  Node. `verify.sh` §1/§2b gate it; consistency guards cover it. README carries a
  one-prompt OpenCode install flow.
- **Deterministic install**: all installers write `.devcore/install.json` (version, source,
  installed_at, target, scope, opencode_dir, runtime, agents, scripts, commands, skills,
  plugins, models, tokeneconomizer). The orchestrator's
  "Install check" verifies it on startup; missing/incomplete installs produce an actionable error.
  `/install` asks neither a directory nor a model choice — always cwd, bundled defaults.
- **Priority-A runtime evidence** (see `docs/AUDIT.md`): specialist scope (I-1), `finish` ownership
  (I-2) and evidence/secret scan (I-3) were tested and upgraded from `[I]` to `[V]`. No code change.

---

## Ground rules (apply to every phase)

1. `bash verify.sh` must stay green — it is the regression baseline.
2. No phase ships without its own regression tests for the new behavior.
3. The evidence chain (PASS only via Tester, command locked at assign, tracker runs the
   command) is sacred — later phases may strengthen it, never bypass it.
4. Version stays **0.1.0** until v0.2 is deliberately released.

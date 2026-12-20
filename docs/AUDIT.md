# DeveloperCore Audit — Claims vs. Evidence

**Version:** 0.1.0 · **Date:** 2026-12-19 · **Scope:** verification of the existing system only.
No code, agent, or skill was added or changed to produce this document.

> **Addendum (later the same day, post-audit):** the project was renamed **DeveloperCore → DevCore**
> (agent `DevCore`, repo `ysf-bkr/devCore`). Changes made after this audit snapshot: `install.mjs`
> (Node.js — OpenCode ships with Node) became the primary installer (`install.py`/`sh`/`ps1` remain
> fallbacks); the experimental **plugin runtime adapter** (`plugins/devcore/`, typed `devcore_*`
> tools) was added and wired into all installers; `verify.sh` grew §2b/§4h gates and the consistency
> gate grew plugin guards. Check counts quoted below are as of the audit date (the suite now lives
> at the repo root: `verify.sh`). One factual correction found on post-audit review: the install
> record lives at `.devcore/install.json` — the `.opencode/install.json` path quoted in section 9.1
> was an error in the audit round, not a second location.

## 1. Purpose and method

The goal is to **prove the current system is correct**, not to add features. Evidence comes from
four sources, and this document deliberately labels every claim with the class of evidence that
supports it:

- **`[V] Verified`** — observed through command output or a live session in this audit.
- **`[I] Inferred`** — concluded from reading code/frontmatter; the behaviour was **not**
  runtime-tested. This is an assumption until a test proves it.
- **`[N] Not testable here`** — environment limitation (e.g. Windows).

Verification sources: `scripts/verify.sh` (55 checks, 0 fail), targeted tracker tests against a
throwaway `DEVELOPERCORE_TRACK_DB`, code inspection of agent frontmatter and `track.mts`, and
live OpenCode sessions from earlier in this project's history.

> **Why this distinction matters:** a check backed by command output is evidence. A check backed
> by "I read the code and it looks right" is a hypothesis. Mixing the two would overstate what
> has actually been proven — the exact failure mode this project exists to prevent.

## 2. Current agent structure

| Check | Class | Result |
| --- | --- | --- |
| The 7 agents' task definitions are correct | `[V]` | Frontmatter names: Backend, Database, DeveloperCore, Frontend, Mobile, Security, Tester. Each body scopes one domain; live sessions launched them as primary + 6 subagents. |
| Responsibilities overlap | `[I]` | Analysis: the orchestrator reviews diffs (main loop step 4), Security audits, Tester tests. This is **defence in depth by design**, not a contradiction — but it is a judgement, not a measured behaviour. |
| Each agent works only in its specialty | `[I]` | Prompt says "implement only this item"; frontmatter gives specialists `edit: "*"`. Scope is **prompt-level**, not permission-level. Whether a specialist actually stays in scope was **not runtime-tested** — see Finding I-1. |
| Agent instructions are mutually consistent | `[I]` | Code inspection found no contradiction: one task, evidence, report back. Not a runtime test. |
| Orchestrator selects the right agent | `[V]` | `router.mts` was tested with a matching plan (pass) and a mismatched plan (`--strict` rejects, advisory warns); live trials delegated to Backend/Tester correctly. |

## 3. Orchestrator and the two models

| Check | Class | Result |
| --- | --- | --- |
| The two models' roles are clearly separated | `[V]` | Agent files + installer output: DeveloperCore/Tester share the verification-chain model; the five specialists share the economical model. Roles are defined in agent bodies. |
| Orchestrator splits tasks correctly | `[V]` | `plan-check.mts` gates (ids, criteria, DAG, file clash) are in `verify.sh` and were exercised with valid/invalid plans. |
| Specialists receive sufficient context | `[I]` | The context package is *written into* the subagent prompt in the orchestrator instructions; whether the delivered context was sufficient in a real task was **not measured**. |
| Wrong agent selection is detectable | `[V]` | `router.mts --strict` turned a deliberate Frontend-file/Backend-specialist mismatch into a failure; advisory mode warned. |
| Specialist results are really verified | `[V]` | Tester cannot edit production code; `track.mts` runs the recorded command itself and requires exit 0; live trials produced linked PASS records. |

## 4. Task Tracker and SQLite

| Check | Class | Result |
| --- | --- | --- |
| Task ownership is checked correctly | `[I]` | `owner`/`lease` exist and `heartbeat` refreshes them, but reading `finish` shows **no owner check**. Not runtime-tested — Finding I-2. |
| One agent can finish another agent's task | `[I]` | At tracker level, technically yes (no owner check). At permission level, specialists cannot invoke `track.mts` at all and the Tester is limited to `finish/show/list/summary`. Both conclusions come from code inspection. |
| Concurrent operations keep data consistent | `[V]` | WAL + `busy_timeout` + atomic claim; `verify.sh` runs two concurrent `assign` calls and asserts exactly one wins. |
| Task states advance correctly | `[V]` | Targeted test: `assign → start → implemented`, Tester `finish PASS`, linked specialist → PASS. Invalid transitions rejected by the tracker. |
| Tasks recover after restart | `[V]` / `[I]` | `[V]`: the tracker gates for lease/`next`/stale claims are in `verify.sh`. `[I]`: an actual interrupted live session was **not** replayed in this audit. |

## 5. PASS / FAIL system

| Check | Class | Result |
| --- | --- | --- |
| PASS without a test | `[V]` | **Impossible by code**: PASS only on a Tester record, command locked at assign, tracker runs that exact command, exit 0 required. Multiple negative gates in `verify.sh`. |
| One task's PASS affects other tasks | `[V]` | Propagation is limited to `implemented` records with the **same `task_ref`**; a verify gate covers out-of-order/unimplemented cases. |
| FAIL handled correctly | `[V]` | FAIL requires a concrete reason; re-FAIL without `retry` is refused; attempt limit escalates to the user (verify gates). |
| Evidence linked to TASK-ID | `[V]` | `task_ref`, `files`, `evidence`, and append-only `events` are columns on the record; `report`/`show` display them. |
| Tester verifies independently | `[V]` | Tester `edit` deny for production code; the tracker — not the agent — executes the command and stores the output. |

**Verified critical distinction:** `PASS` means *acceptance criteria were verified by command
output*, not *the agent said it finished*. This is enforced in `track.mts` code.

## 6. Security

| Check | Class | Result |
| --- | --- | --- |
| File access limited | `[V]` | Orchestrator edit limited to `tasks/`, `docs/`, `AGENTS.md`; `.opencode/**` closed to all; verified by permission gates and a clean repo self-scan. |
| Terminal commands safe | `[V]` | Orchestrator shell is a narrow allow-list; `sqlite3*`, `python3 -c *`, `python -c *` hard-denied. |
| Shell-injection risk | `[I]` | The command is locked at assign time and cannot be swapped later, but the command text itself is **not sanitized**. Code inference, not a runtime exploit test. |
| Secrets in logs | `[I]` | Evidence stores command output; a command that prints a secret would persist it. Code inference — Finding I-3. |
| Agent instructions changed without authorization | `[V]` | `.opencode/**` is read-only for every agent; consistency gate locks agent definitions. |
| Secrets leak into test evidence | `[I]` | Same as "Secrets in logs" — possible by design of evidence capture; not observed in a real run. |

## 7. OpenCode compatibility

| Check | Class | Result |
| --- | --- | --- |
| All agents load correctly | `[V]` | Live sessions: 1 primary + 6 subagents; clean-install test produced all 7 files. |
| Model settings applied | `[V]` | Installer output + `/api/agent` showed the two-tier model assignment. |
| Agent permissions work | `[V]` | Live runs produced real permission denials exactly where configured (e.g. orchestrator shell). |
| Clean install succeeds | `[V]` | `verify.sh` both installer paths; fresh-project install + `track.mts init`. |
| Installer files consistent | `[V]` | Internal consistency gate 42/42 across install.py/sh/ps1/bat, rosters and README. |
| `verify.sh` succeeds | `[V]` | 55 ok, 0 fail at the time of this audit. |

## 8. Documentation

| Check | Class | Result |
| --- | --- | --- |
| README describes the current system accurately | `[I]` | Read and cross-checked against code; not a machine-verified equivalence. |
| Agent definitions match documentation | `[V]` | Consistency gate checks roster names across agents, tracker, installers and README. |
| Installation instructions current | `[V]` | Fresh-project install followed the documented flags and succeeded. |
| Known limitations stated openly | `[V]` | `SECURITY.md` ("Known limitations") lists coarse-scan, Windows, single-machine, pattern-permission limits. (The audit round cited a README "Honest limitations" section that no longer exists — limitations moved to SECURITY.md; corrected on post-audit review.) |
| **Assumptions separated from real findings in AUDIT/ROADMAP** | **`[V]` after this revision** | This document labels every check `[V]`/`[I]`/`[N]`; section 9 separates verified findings from inferred assumptions. `AGENT-ROADMAP.md` does the same. |

## 9. Findings — separated by evidence class

### 9.1 Empirically verified findings `[V]`

- PASS is impossible without a recorded command exiting 0; negative gates reject ad-hoc commands.
- Propagation is confined to the same `task_ref`; unfinished records are never auto-passed.
- Concurrent `assign` yields exactly one claim; dependency cycles and clashes are refused.
- State transitions, retries and the attempt limit behave as documented.
- The repo's own scripts scan clean with `security-check.mts` after the Phase 6 hardening.
- Clean install produces 7 agents, all scripts/commands, and a working tracker.
- GitHub language bar reports TypeScript (after `.gitattributes` took effect).
- Install determinism verified: all three installers write `.opencode/install.json`; `verify.sh`
  asserts the manifest fields/counts and that the agent's start-up check exists. `/install` prompts
  contain no directory/model questions (consistency gate).

### 9.2 Inferred assumptions — runtime-tested in this audit round `[I → V]`

Three Priority-A tests were executed against live tracker state on 2026-12-19:

| Test | Command / method | Result | Class now |
| --- | --- | --- | --- |
| **I-1 Specialist scope** | `/api/agent` live query on kentOS: Backend/Frontend report `edit:*=allow`, then `edit:.opencode/**=deny`, `edit:tasks/**=deny` | Confirmed: **no permission-level file-scope limit** for specialists; only prompt discipline. Tester has `edit:*=deny`. | `[V]` |
| **I-2 `finish` ownership** | Throwaway DB: `assign TASK-OWN Backend --owner A`; then `DEVELOPERCORE_ACTOR=B track.mts finish 1 implemented "B'nin iddiasi"` | Confirmed: record became `implemented`, `owner: A` remained, note recorded B's claim. **No owner check in `finish`**; access control relies on agent permissions. | `[V]` |
| **I-3 Evidence/secret** | SQLite scan of kentOS (24 records) + users-api-e2e (2 records) for `ghp_/gho_/sk-/Bearer <value>/api_key=/secret=` | 15 coarse matches in kentOS were **false positives** (`sk-` from `@kentos/server`, "password"/"token" from test output). Zero real secrets found. | `[V]` (no leak observed in current data; risk remains structural) |

- **I-4 Shell-injection:** commands are locked at assign time but not sanitized; no exploit test. `[I]`
- Candidate-agent overlap/cost scores in `AGENT-ROADMAP.md` are analysis, not measured facts. `[I]`

**Interpretation:** I-1 and I-2 are confirmed design limitations, not bugs in the evidence chain —
PASS still requires a Tester record with exit 0, so B's `implemented` claim cannot become a PASS
without verification. No code change was made; these are now evidence-backed findings.

### 9.3 Not testable in this environment `[N]`

- Windows installer behaviour (`install.bat`, `install.ps1`) — syntax-checked only.
- Real multi-user concurrent sessions beyond the scripted concurrent-assign test.
- Model-judgement items ("analyses correctly", "stays in scope by judgement").

## 10. Verdict

The core invariant — **claims are not accepted; only command output counts** — is implemented in
code and empirically verified. Section 9.1 is evidence-backed. Section 9.2's three Priority-A
assumptions (I-1, I-2, I-3) were runtime-tested and upgraded to `[V]`; they are confirmed design
limitations that do not weaken the invariant. The remaining `[I]` items (I-4, candidate scores)
and section 9.3 are honest limits. No code was changed as a result.

## 11. Scope note

Verification only. No feature, agent, or skill was added. Improvement priorities are in
`AGENT-ROADMAP.md`, where inferred findings are explicitly marked as requiring a test first.

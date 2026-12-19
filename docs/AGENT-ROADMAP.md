# Agent Roadmap — Analysis Only (no implementation)

**Version:** 0.1.0 · **Date:** 2026-12-19 · **Status:** planning document.
No agent, skill, or code was added to produce this document.

> **Addendum (later the same day, post-analysis):** the project was renamed
> **DeveloperCore → DevCore** (agent `DevCore`, repo `ysf-bkr/devCore`). Changes after
> this analysis: `install.mjs` (Node.js — ships with OpenCode) is the primary installer;
> the experimental **plugin runtime adapter** (`plugins/devcore/`) exposes typed
> `devcore_*` tracker tools; `verify.sh` grew installer/plugin/validation gates. Names
> and counts quoted below are as of the analysis date.

Evidence classes (same as `AUDIT.md`):
- **`[V] Verified`** — observed through command output or a live session.
- **`[I] Inferred`** — concluded from reading code/frontmatter; not runtime-tested.
- **`[N] Not testable here`** — environment limitation.

## 1. Current structure `[V]`

### Agents (7)

| Agent | Mode | Required skill | Responsibility |
| --- | --- | --- | --- |
| DeveloperCore | primary | — | plan, write tasks, dispatch, review, record (never writes code) |
| Backend | subagent | backend-dev-guidelines | API, services, business logic |
| Frontend | subagent | frontend-design, theme-factory | UI/UX, theming, accessibility |
| Database | subagent | backend-dev-guidelines | schema, migrations, queries |
| Mobile | subagent | react-native-best-practices | React Native / Expo |
| Security | subagent | security-and-hardening | OWASP, auth, validation |
| Tester | subagent | webapp-testing | real tests, evidence-based PASS/FAIL |

### Skills (15) `[V]`

`backend-dev-guidelines`, `frontend-design`, `go-backend`, `mcp-builder`, `nextjs-fullstack`,
`react-frontend`, `react-native-best-practices`, `rust-backend`, `security-and-hardening`,
`security-monitor`, `skill-creator`, `theme-factory`, `typescript`, `vue-frontend`, `webapp-testing`.

All 15 are stack/framework-oriented. None covers git, GitHub, DevOps, documentation, research,
code review, performance, QA, desktop, or AI/ML as a discipline.

## 2. Gaps in the current 7 agents — evidence-labelled

| Agent | Gap | Class |
| --- | --- | --- |
| DeveloperCore | No dedicated arbiter for contradictory model decisions; retry-limit escalation is the only fallback | `[I]` — design observation |
| DeveloperCore | Holds plan + dispatch + review + record; large context surface at scale | `[I]` — scale judgement |
| Backend / Frontend / Database / Mobile / Security | Scope boundary is prompt-level (`edit: "*"`), not permission-level | `[I]` — AUDIT I-1, no runtime test |
| Database | Migration rollback safety is a prompt rule, not a tracker gate | `[I]` |
| Mobile | "Never claim live without device evidence" is an AGENTS.md rule, not a tracker gate | `[I]` |
| Security | `security-check.mts` is a coarse pattern filter — no taint analysis, no dependency audit | `[V]` — documented and observed |
| Tester | Criteria verification is field-based (`criteria` + `report`), not per-criterion checkboxes | `[V]` — observed in code |
| All 6 specialists | `shell: "*"` makes reverting another agent's change technically possible; mitigated by orchestrator diff review | `[I]` — AUDIT I-1 |

**Important:** none of these `[I]` gaps has been proven with a runtime test. They are reasons to
*test*, not yet reasons to change code.

## 3. New agent candidates — overlap and cost analysis `[I]`

Scope requested earlier: **Code Review, Documentation, Research, DevOps, Desktop, AI/ML**.
Git/GitHub, Performance and QA remain inside existing agents' responsibilities.

| Candidate | Overlap with existing | Skill status | Integration cost | Value now |
| --- | --- | --- | --- | --- |
| Code Review | High — orchestrator reviews diffs; Security audits; Tester tests | none | ~6 touchpoints | Low (duplicates) |
| Documentation | Medium — orchestrator writes `AGENTS.md`, `docs/`, `tasks/` | none | ~6 | Medium |
| Research | Medium — built-in `explore`/`general` subagents already research | none | ~6 | Low–medium |
| DevOps | Medium — orchestrator + shell handle it; CI exists | none | ~6 | Medium |
| Desktop | Low — Mobile covers RN, not Electron/Tauri | none | ~6 | Niche |
| AI/ML | Low–medium — Backend handles LLM integrations; `mcp-builder` exists | mcp-builder (partial) | ~6 | Niche |

"~6 touchpoints" per agent = definition file + tracker `VALID_AGENTS` + three installers +
consistency gate + README + orchestrator roster/subagent permissions.

**Every cell in this table is `[I]` analysis** — overlap and cost are judgements from code
inspection, not measured behaviour. This table is a planning aid, not a finding.

### Analysis conclusion `[I]`

Five of six candidates substantially overlap with existing capabilities; the remaining two are
niche and would need skills that do not exist. Adding them would raise complexity and token
surface while duplicating the proven 7-agent loop. **Focus on existing-system quality first.**

## 4. Assumptions vs. findings — explicit separation `[V after this revision]`

| Category | Items | Evidence class |
| --- | --- | --- |
| **Verified findings** | PASS/exit-0 gates, narrow propagation, atomic claim, state transitions, retry limit, clean install, consistency gate, clean repo security scan, TypeScript language bar | `[V]` — command output |
| **Inferred assumptions** | Specialist out-of-scope edits (I-1), `finish` owner check (I-2), evidence-secret leak (I-3), shell-injection surface (I-4), all overlap/cost scores in section 3, orchestrator context sufficiency | `[I]` — code reading only |
| **Not testable here** | Windows install behaviour, real multi-user sessions, model-judgement items | `[N]` |

No item in the "inferred" column has been used to justify a code change in this document.

## 5. Prioritized improvement roadmap (no new agents/skills)

The current objective is **prove correctness, not add features**. Therefore every Priority A item
starts with a **test**, and code changes happen only if the test confirms the inferred gap.

### Priority A — existing-system quality

1. **Specialist scope (AUDIT I-1)**
   - Step 1: a runtime test that attempts an out-of-scope edit by a specialist and records the
     actual outcome. Only if the gap is confirmed, design a permission/verification mitigation.
   - Design question: task scope is dynamic (`--files`) while OpenCode permissions are static
     patterns — can the two be reconciled without a new mechanism?
2. **`finish` ownership (AUDIT I-2)**
   - Step 1: a clean test where agent B calls `finish` on agent A's record; record what actually
     happens. Only then decide whether tracker-level enforcement is needed.
   - Note: access is already restricted at the agent-permission layer.
3. **Evidence/secret hygiene (AUDIT I-3)**
   - Step 1: verify whether any real evidence record contains secret-looking output.
   - If not, this stays a documentation warning, not a code change.
4. **Windows verification (AUDIT `[N]`)**
   - Add a Windows CI job that at least runs the installer; true verification needs a Windows
     runner, which this environment cannot provide.

### Priority B — agent additions, only if a real gap remains after A

Sequence by lowest overlap first: **Desktop**, **AI/ML**, then **Documentation**, **DevOps**.
Code Review / Research should stay inside the orchestrator + built-in `explore` unless a concrete
need is demonstrated. Every addition must ship with its own skill and full integration updates.

### Priority C — model-behaviour items

Accept as prompt-level `[N]`. Strengthen the **evidence backstop** instead of trying to verify
model intent deterministically.

## 6. Explicit scope note

This is a planning document. It does **not** add agents, skills, or code. Verified findings and
inferred assumptions are separated in section 4. The next step is Priority A test-first work,
not roster expansion.

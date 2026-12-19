# DevCore — House Rules

**Stack**: TypeScript (`.mts`, zero runtime dependencies, Node type-stripping) / Bash / Python installer fallbacks
**Package Manager**: none by design (zero runtime dependencies — Node built-ins only)
**Test Runner**: `bash verify.sh` — the full local suite (137+ gates)
**Lint/Typecheck**: no separate linter; `verify.sh` §1 syntax gates + §5 consistency gate

## Directory Structure

```
devCore/
├── agents/           # 7 agent definitions (DevCore + 6 subagents)
├── commands/         # 7 slash commands
├── skills/           # 15 technology skills
├── plugins/devcore/  # V2 plugin runtime adapter (typed devcore_* tools, experimental)
├── scripts/          # deterministic engines (.mts) + git hooks
├── core/             # planned engine code — NOT wired (see core/README.md)
├── templates/        # AGENTS.md + tasks/ scaffolding for target projects
├── database/         # SQLite schema + migrations
├── instructions/     # skill auto-load instructions (source; installed copy: .devcore/instructions/)
├── tasks/            # DevCore task files (local state — gitignored)
├── .devcore/         # DevCore orchestration state (installed — gitignored)
└── AGENTS.md         # this file
```

## Code Style

- **TypeScript (.mts)**: strict mode, no `any`, discriminated unions; zero runtime dependencies (Node built-ins only); run directly via Node type-stripping — no build step
- **Plugin source** (`plugins/devcore/index.ts`): strict TS discipline, `@opencode/plugin` V2 API only
- **Bash**: `set -euo pipefail`; CI runs macOS bash 3.2 — keep suites portable
- **General**: conventional commits; CI green required before merge

## Verification Commands

| Check | Command |
| --- | --- |
| Full suite (regression baseline) | `bash verify.sh` |
| Consistency gate alone | `node scripts/check-consistency.mts` |
| Security scan (changed files) | `node scripts/security-check.mts <file>` |
| Installer syntax | `node --check install.mjs && bash -n install.sh && python3 -m py_compile install.py` |
| Tracker smoke test | `DEVCORE_TRACK_DB=/tmp/dc-smoke.db node scripts/track.mts summary` |

## Security Rules

- No secrets in code or in tracker commands — evidence stores command output verbatim
- `.env*` stays gitignored; `security-check.mts` on changed files (coarse pattern filter — not a full SAST suite; see `SECURITY.md`)
- OWASP Top 10 mitigations via the `security-and-hardening` skill
- Installer changes must keep backups-before-replace and the cross-installer symmetry gates green

## DevCore Rules

- **Orchestrator only plans/dispatches/verifies** — never implements
- **Specialists implement only** — never run the tracker or verification
- **Tester verifies only** — never writes production code
- **Evidence chain**: PASS only via Tester with command exit 0
- **Parallel rounds**: max 2–3 tasks, disjoint files, isolated commands; single small tasks may use **Small-Task Mode** (see `agents/devcore.md`)
- **No examples-only** — prove it with command output

## Required Skills by Role

| Role | Skills |
| --- | --- |
| Backend | `backend-dev-guidelines`, `go-backend`, `rust-backend`, `typescript` |
| Frontend | `frontend-design`, `react-frontend`, `vue-frontend`, `nextjs-fullstack`, `theme-factory`, `typescript` |
| Database | `backend-dev-guidelines` |
| Mobile | `react-native-best-practices` |
| Security | `security-and-hardening`, `security-monitor` |
| Tester | `webapp-testing`, `backend-dev-guidelines`, `frontend-design`, `react-native-best-practices`, `security-and-hardening` |

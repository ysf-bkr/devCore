# Contributing

Thanks for your interest in improving DevCore. The ground rule: **don't break the working
system** — every change keeps `verify.sh` (repo root) green and adds regression gates for new behavior.

## Development setup

Requirements: **Node ≥ 22.6** (for `.mts` type-stripping and `node:sqlite`) and **Python 3**
(optional — only enriches the installer; the shell/PowerShell fallbacks need no Python).

```bash
git clone https://github.com/ysf-bkr/devCore.git
cd devCore
bash verify.sh                # the full local suite — must be green before you start
```

`verify.sh` is the regression baseline: syntax (incl. `install.mjs`), the installer paths
(Node primary + Python/bash fallbacks), install-manifest gates, plugin runtime adapter gates (§4h),
tracker gates, security scan gates, plan/router/scheduler/report gates, and the cross-file
consistency gate. A pre-commit hook runs it too:

```bash
git config core.hooksPath scripts/git-hooks   # activate once per clone
```

## Project layout

- `agents/` — the 7 agent definitions (frontmatter permissions + body instructions).
- `scripts/*.mts` — zero-dependency TypeScript tools (tracker, planner, router, scheduler, checks).
- `commands/` — slash commands. `skills/` — domain skills. `instructions/` — skill auto-matching.
- `templates/` — `AGENTS.md` + `tasks/` scaffolding copied into target projects.
- `plugins/devcore/` — V2 OpenCode plugin runtime adapter (typed `devcore_*` tools; experimental).
- `core/` — runtime-agnostic engine code (runtime types, tracker, router, scheduler, workspace).
- `install.{mjs,py,sh,ps1,bat}` — installers; `install.mjs` (Node.js — ships with OpenCode) is
  primary, plain ESM so it runs on any Node. Keep them in sync (the consistency gate checks
  mjs/py/sh/ps1).

## Conventions

- **TypeScript, zero dependencies.** Scripts are `.mts`, run directly via Node type-stripping —
  no build step, no `tsc`, no runtime deps. Keep it that way.
- **Evidence chain is sacred.** Never weaken `track.mts`'s guarantees (PASS only on Tester,
  command locked at assign, tracker runs the command, append-only events). New phases may
  strengthen it, never bypass it.
- **Least privilege.** New agents/permissions follow the existing pattern: broad rules first,
  narrow exceptions after ("last match wins"). `.devcore/**` stays read-only for all agents.
- **Cross-file consistency.** Rosters, models, skill/command counts, and installer case-maps are
  checked by `check-consistency.mts`. If you add/rename an agent, skill, or command, update every
  mirror (agents, `track.mts` `VALID_AGENTS`, installers, README, `skill-auto.md`).

## Commit style

Conventional Commits, imperative mood, ≤ 72-char subject:

```
feat: Phase 4 Dependency Resolver & Scheduler (deterministic batching)
test: lock agent-mode invariants
chore: declare source languages for GitHub Linguist
```

## Where to contribute

See `ROADMAP.md`. The open phases (v0.2 — Automatic Orchestration):

- **Phase 5** — criteria-level verification recording; a deliberate design for tightening PASS
  propagation (high-risk: touches the evidence chain, design before coding).
- **Phase 6** — deeper security hardening and OpenCode version-compatibility tests.
- **Phase 7** — multi-platform (Linux/Windows/macOS) install + verify coverage.

Good first issues: extending `verify.sh` gates, improving `security-check.mts` patterns, and
docs. Open an issue first for anything large.

## Reporting bugs / security

- Bugs: open a GitHub issue with reproduction + the `verify.sh` output.
- Security: see `SECURITY.md` — **do not** open a public issue for vulnerabilities.

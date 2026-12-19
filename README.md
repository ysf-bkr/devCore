# DevCore v0.1.0

**Independent Orchestration & Background Management Layer** built on top of **OpenCode**.

DevCore runs on top of OpenCode and provides:
- **Deterministic planning** with validation, routing, and scheduling
- **Evidence-based verification** — PASS only when commands exit 0
- **OpenCode-native integration** — primary orchestrator + 6 specialized subagents, slash commands, and skills
- **SQLite tracker** (`node:sqlite`) with immutable audit trail, file-conflict detection, parallel batches, and lease heartbeats

| Agent | Role |
| --- | --- |
| **DevCore** | Primary orchestrator — plans, routes, schedules, dispatches, reviews evidence (never edits source code) |
| **Backend** | Rust, Go, Node.js, Python, Java, C#, PHP, Kotlin, Ruby, Elixir, C++, Scala |
| **Frontend** | React, Next.js, Vue, Nuxt, Angular, Svelte, Astro, HTML, CSS, TypeScript |
| **Database** | PostgreSQL, MySQL, SQLite, MongoDB, Redis, Cassandra |
| **Mobile** | React Native, Expo, Flutter, Dart, Swift, Kotlin, Android, iOS |
| **Security** | OWASP, auth, pentest, secrets, dependency security |
| **Tester** | Unit, integration, E2E, regression, performance, evidence verification |

## Quick Start

OpenCode ships with Node.js — the installer needs **no Python**.

```bash
# Install in your project root (local .opencode/ + .devcore/)
curl -sL https://raw.githubusercontent.com/ysf-bkr/devCore/main/install.mjs -o /tmp/dc-install.mjs
node /tmp/dc-install.mjs

# Or install OpenCode discovery globally (~/.config/opencode/) with per-project state (.devcore/)
node /tmp/dc-install.mjs --global

# Initialize DevCore in your project (inside OpenCode)
/devcore
```

Fallbacks with identical behavior: `install.py` (Python), `install.sh` (bash),
`install.ps1` (PowerShell).

## One-Prompt Install (paste into OpenCode)

Paste this prompt into OpenCode at your **project root** (or inside this repo)
and it will install, configure, and verify DevCore for you:

```text
Install DevCore in this project. Bundle: if a DevCore repo is already available
locally, use it; otherwise run
`git clone --depth 1 https://github.com/ysf-bkr/devCore.git /tmp/devcore-bundle`.
Then run `node <bundle-dir>/install.mjs` from my project root. Use the bundled
default models unless I explicitly name others (--model Agent=provider/model).
After the install, verify: .devcore/install.json exists and lists 7 agents and
1 plugin, and `opencode debug agents` shows DevCore (primary) plus Backend,
Frontend, Database, Mobile, Security, Tester (subagents). Then tell me to finish
with `opencode service restart` and `/devcore` to initialize the project.
Never commit or push anything.
```

The same flow works globally: pass `--global` to install discovery under
`~/.config/opencode/` (the plugin runtime adapter stays project-local).

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    DevCore Orchestrator                      │
│  Planning · Routing · Scheduling · Background Management    │
└─────────────────────────┬───────────────────────────────────┘
                          │ OpenCode Runtime
                          ▼
              ┌───────────────────────┐
              │  Development Environment │
              │  Project Files · Git   │
              │  Terminal · Tests · Build │
              └───────────┬───────────┘
                          │
                          ▼
              ┌───────────────────────┐
              │    DevCore SQLite     │
              │ Assignments · Events  │
              │ Evidence · Leases     │
              └───────────────────────┘
```

## Key Principles

| Principle | Enforcement |
| --- | --- |
| **Orchestrator never implements** | Permissions deny edit on source files |
| **Specialists never verify** | Tracker runs verification commands |
| **Tester never writes production code** | Permissions deny edit outside test files |
| **PASS only via exit 0** | Tracker re-runs recorded command |
| **Evidence is immutable** | SQLite WAL + append-only events |
| **Parallel safety** | File ownership + isolated commands |

## Commands

| Command | Agent | Description |
| --- | --- | --- |
| `/devcore` | DevCore | Initialize project, create AGENTS.md, tasks/ |
| `/plan <request>` | DevCore | Create validated task plan in tasks/PLAN.md |
| `/dispatch [--parallel N] [--strict]` | DevCore | Route-check, schedule, dispatch to specialists |
| `/verify <TASK-N> [PASS\|FAIL]` | Tester | Run verification command, record evidence |
| `/status [--ready] [--coverage]` | DevCore | Show task progress, ready tasks, verification coverage |
| `/openapi <spec> [--task TASK-N]` | DevCore | Validate OpenAPI/Swagger (8 deterministic checks) |
| `/security-scan [path]` | Security | Pattern-based SAST (secrets, injection, XSS, crypto) |

## Installation

**`install.mjs` (Node.js) is the primary installer** — OpenCode ships with Node,
so no Python is required. `install.py` / `install.sh` / `install.ps1` are
fallbacks with identical behavior. The installer supports **local** (default)
and **`--global`** OpenCode discovery:

```
# OpenCode discovery (.opencode/ in project, or ~/.config/opencode/ with --global)
├── agents/              # 7 agent definitions (DevCore + 6 subagents)
├── commands/            # 7 slash commands
├── skills/              # 15 technology skills
└── plugins/             # devcore.ts — typed tracker tools (experimental; local installs only)

# DevCore engine & state (.devcore/ in project root)
├── database/            # SQLite schema + migrations
├── instructions/        # Skill auto-load instructions
├── scripts/             # 7 deterministic engines (.mts)
├── templates/           # AGENTS.md template + tasks/ templates
├── vendor/              # Offline vendored dependencies (yaml)
├── install.json         # Machine-readable install record
└── tracker.db           # SQLite database (created on init)
```

Your existing `opencode.json` is preserved — only `instructions` and `/devcore` command are added.

## Verification

```bash
# Run the full regression suite
bash verify.sh
```

The suite validates: syntax, install paths, tracker gates, security scan, plan/router/scheduler gates, OpenAPI engine, and cross-file consistency.

## Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) — System architecture, runtime adapter pattern, data flow
- [CONTRIBUTING.md](CONTRIBUTING.md) — Development setup, verification suite, contribution guidelines
- [CHANGELOG.md](CHANGELOG.md) — Version history
- [ROADMAP.md](ROADMAP.md) — Phased roadmap with test-first milestones
- [SECURITY.md](SECURITY.md) — Security model, threat model, vulnerability reporting

## License

MIT — see [LICENSE](LICENSE)
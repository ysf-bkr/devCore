# DevCore Architecture

## Overview

DevCore is an **independent orchestration & background management layer** built on top of **OpenCode**. It provides deterministic planning, routing, scheduling, background task/lease management, and evidence-based verification.

## Core Principles

1. **Orchestrator never implements** — only plans, dispatches, reviews, records
2. **Specialists never verify** — only implement; tracker runs verification commands
3. **Tester never writes production code** — only writes/runs tests and records evidence
4. **PASS only via exit 0** — tracker re-runs recorded command, stores real stdout/exit code
5. **Evidence is immutable** — SQLite WAL + append-only events table
6. **Parallel safety** — file ownership + isolated verification commands

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────────┐
│                        DevCore Orchestrator                        │
│  ┌─────────────┐ ┌─────────────┐ ┌─────────────┐ ┌─────────────┐   │
│  │   Planner   │ │   Router    │ │  Scheduler  │ │   Tracker   │   │
│  └──────┬──────┘ └──────┬──────┘ └──────┬──────┘ └──────┬──────┘   │
│         │               │               │               │          │
│         └───────────────┼───────────────┼───────────────┘          │
│                         ▼               ▼                          │
│              ┌───────────────────────────────┐                    │
│              │       OpenCode Runtime         │                    │
│              │   (Agents · Commands · Tools)  │                    │
│              └───────────────┬────────────────┘                    │
└──────────────────────────────┼────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────────┐
│                    Development Environment                           │
│  ┌─────────┐ ┌──────────┐ ┌──────────┐ ┌─────────┐ ┌──────────┐    │
│  │ Project │ │   Git    │ │ Terminal │ │ Tests   │ │  Build   │    │
│  │ Files   │ │          │ │          │ │         │ │          │    │
│  └─────────┘ └──────────┘ └──────────┘ └─────────┘ └──────────┘    │
└─────────────────────────────────────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────────┐
│                      DevCore SQLite                                │
│  ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌────────────┐       │
│  │ Assignments│ │   Events   │ │  Evidence  │ │ Migrations │       │
│  └────────────┘ └────────────┘ └────────────┘ └────────────┘       │
└─────────────────────────────────────────────────────────────────────┘
```

## Runtime Adapter Pattern

DevCore defines a **RuntimeAdapter** interface that each platform implements:

```typescript
interface RuntimeAdapter {
  name: "opencode";
  initialize(config: AdapterConfig): Promise<void>;
  spawnAgent(agent: ForgeAgent, context: AgentContext): Promise<AgentHandle>;
  waitForCompletion(handle: AgentHandle): Promise<AgentReport>;
  terminateAgent(handle: AgentHandle): Promise<void>;
  createWorktree?(taskId: string, basePath: string): Promise<string>;
  cleanupWorktree?(path: string): Promise<void>;
  runCommand(cmd: string, cwd: string): Promise<CommandResult>;
}
```

### OpenCode Adapter (built-in)

- Translates `ForgeAgent` → OpenCode agent config (permissions, model, mode)
- Uses OpenCode SDK for agent lifecycle
- Leverages git worktrees for isolation
- Registers slash commands (`/devcore`, `/plan`, `/dispatch`, etc.)

### Adding a New Adapter

1. Implement `RuntimeAdapter` interface
2. Register in `core/runtime/registry.mts`
3. Add adapter directory under `adapters/<name>/`
4. Update installer `--runtime` flag

## Data Flow

### Task Lifecycle

```
1. PLAN
   User request → DevCore creates tasks/PLAN.md (validated by plan-check.mts)

2. ROUTE
   router.mts verifies specialist matches file/keyword signals

3. SCHEDULE
   scheduler.mts → topological batches (parallel-safe, file-conflict-free)

4. ASSIGN
   tracker.assign() → specialist + tester assignments (atomic, owner-checked)

5. DISPATCH
   RuntimeAdapter.spawnAgent() → specialist subagent with context package

6. IMPLEMENT
   Specialist writes code → reports "implemented" → tracker.finish(implemented)

7. VERIFY
   Tester runs verification command → tracker.finish(PASS/FAIL) → evidence stored

8. PROPAGATE
   Tester PASS → specialist auto-verified (if still implemented)

9. NEXT
   tracker.next() → ready tasks (deps met, files disjoint, commands isolated)

10. REPEAT until all tasks VERIFIED
```

### Evidence Chain

```
Assignment.created
  → Assignment.started (agent spawned)
  → Assignment.finished (specialist: implemented)
  → Tester.assignment.created
  → Tester.assignment.finished (PASS/FAIL with command output)
  → Evidence recorded (exit code, stdout, stderr, timestamp)
  → Specialist propagated (if Tester PASS)
  → Events appended (immutable audit trail)
```

## Deterministic Engines (Zero AI, Zero Shell)

| Engine | Purpose | Input | Output |
| --- | --- | --- | --- |
| `track.mts` | Assignment tracker | CLI commands | SQLite state + evidence |
| `plan-check.mts` | Plan validator | `tasks/PLAN.md` | Exit 0/1, error list |
| `router.mts` | Specialist alignment | `tasks/PLAN.md` | Match/warn/error per task |
| `scheduler.mts` | Dependency scheduler | `tasks/PLAN.md` | Parallel batches |
| `security-check.mts` | SAST scanner | File/directory | Findings (critical→low) |
| `openapi-check.mts` | OpenAPI validator | Spec file (YAML/JSON) | 8 checks, evidence JSON |

All engines:
- Written in TypeScript (`.mts`), run with Node.js type stripping
- No external dependencies (except `yaml` for OpenAPI, vendored offline)
- Exit 0 = success, 1 = failure
- Deterministic — same input always produces same output

## Verification Model

```
DevCore (Orchestrator)
  ├── assigns specialist + tester per task
  │
  ├── Specialist implements → reports "implemented"
  │
  └── Tester verifies:
       ├── Runs recorded command
       ├── Captures real stdout/stderr/exit code
       ├── Records PASS (exit 0) or FAIL (non-zero + note)
       └── Tracker re-runs command, stores evidence

PASS propagates to specialist only if:
  1. Specialist status = "implemented"
  2. Tester PASS recorded
  3. Evidence stored

FAIL → retry (same or different specialist) or escalate
```

## Parallel Execution Safety

A parallel round is valid only when:
- All tasks in batch have **disjoint target files** (tracker enforces via `--files`)
- All tasks have **independent verification commands** (no shared DB, port, test fixture)
- Max 2–3 tasks per round
- If any task fails verification → round stops, failed tasks retry sequentially

## Project Structure

```
.devcore/
├── agents/              # 7 agent definitions (V2 format)
├── adapters/opencode/   # OpenCode runtime adapter
├── commands/            # 7 slash commands
├── database/            # SQLite schema + migrations
├── scripts/             # 6 deterministic engines (.mts)
├── skills/              # 6 technology skills
├── templates/           # AGENTS.md template + tasks/ templates
├── install.json         # Machine-readable install record
└── tracker.db           # SQLite database (WAL mode)
```

## Installation Model

The installer is **project-local**: it always targets the current working directory's `.devcore/` and never asks the user for a path. It merges into the project's `opencode.json` while preserving existing settings; global config is read by the installer only. At the end it writes `.devcore/install.json` — a machine-readable record (version, source, timestamp, target, agents, scripts, commands, skills, models, runtime). The orchestrator's "Install check" reads this record on startup: a missing or incomplete install yields a clear, actionable error instead of a confusing "file not found".

## Security Model

- **Orchestrator**: shell allow-list only (tracker, git, plan-check, router, scheduler, security-check, openapi-check)
- **Specialists**: file write allow-list per role, shell allow-list per language, `.devcore/**` denied
- **Tester**: test file writes only, test runners + openapi-check, `.devcore/**` and task control files denied
- **All agents**: read-all, secrets denied (`*.env*`), subagent deny (except orchestrator)
- **Tracker**: atomic claims (BEGIN IMMEDIATE), WAL mode, busy timeout, actor recorded, heartbeat lease

## Extension Points

1. **New Specialist**: Add to `FORGE_AGENTS` in `core/runtime/types.mts`, create agent definition, add skill requirements
2. **New Engine**: Add `.mts` to `scripts/`, register in `verify.sh`, update orchestrator to use it
3. **New Runtime**: Implement `RuntimeAdapter`, register in `core/runtime/registry.mts`, add adapter directory
4. **New Skill**: Add directory under `skills/` with `SKILL.md`, reference in `instructions/skill-auto.md`
---
description: Dispatch tasks from the current plan to specialists
agent: DevCore
---

Dispatch tasks from the validated plan to their assigned specialists. Runs route-check and scheduler, then launches each specialist as a subagent.

Usage:
```
/dispatch [--parallel N] [--strict]
```

Options:
- `--parallel N` — max parallel tasks per batch (default: 3)
- `--strict` — make specialist mismatch a hard failure

The command:
1. Validates the plan (`plan-check.mts`)
2. Runs route-check (`router.mts`) — warns on specialist/file mismatches
3. Schedules tasks (`scheduler.mts`) — topological order, file conflict avoidance, parallel batches
4. For each batch: assigns in tracker, spawns specialist subagents, waits for reports
5. After specialist reports `implemented`: assigns Tester, waits for verification
6. Tracker propagates PASS/FAIL automatically

Run repeatedly until all tasks are `VERIFIED`.
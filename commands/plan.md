---
description: Create and validate a task plan
agent: DevCore
---

Create a task plan for the current request. The plan is written to `tasks/PLAN.md` with a machine-readable JSON block.

Usage:
```
/plan <request description>
```

Example:
```
/plan Build user authentication API with JWT tokens, including register, login, refresh, and logout endpoints
```

The plan includes:
- Stable `TASK-N` ids
- Explicit acceptance `criteria`
- One `specialist` per task (backend, frontend, database, mobile, security, tester)
- Target `files` for conflict detection
- Verification `command` (run by tracker)
- `dependsOn` for dependencies
- `testScenario` for Tester context
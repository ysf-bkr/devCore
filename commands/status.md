---
description: Show project status and task progress
agent: DevCore
---

Show the current status of all tasks, assignments, and verification coverage.

Usage:
```
/status [--ready] [--coverage]
```

Options:
- `--ready` — show only tasks ready to be dispatched (dependencies met, no file conflicts)
- `--coverage` — show verification coverage report (VERIFIED, PENDING, FAILED, PASS_NO_EVIDENCE)

Output includes:
- Task ID, specialist, status, attempt
- Tester assignment status
- Evidence presence
- Blocked tasks with reasons
- File conflicts
- Overall progress summary
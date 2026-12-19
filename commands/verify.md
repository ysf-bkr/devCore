---
description: Run verification for a specific task
agent: Tester
---

Run the verification command for a task and record the result in the tracker. This is typically invoked automatically by the Tester agent after implementation.

Usage:
```
/verify <TASK-N> [PASS|FAIL] [--note "reason"]
```

Examples:
```
/verify TASK-3 PASS
/verify TASK-3 FAIL --note "API returns 500 on invalid token"
```

The command:
1. Looks up the Tester assignment for the task
2. Runs the recorded verification command
3. Captures stdout/stderr/exit code as evidence
4. Records PASS (exit 0) or FAIL (non-zero) with evidence in tracker
5. On PASS: propagates to specialist if they reported `implemented`

Do not run manually — the Tester agent handles this.
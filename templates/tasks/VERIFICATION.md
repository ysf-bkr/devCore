# VERIFICATION — Test Evidence

| Task | Criterion | Command | Exit Code | Output Summary | PASS/FAIL | Date |
|------|-----------|---------|-----------|----------------|-----------|------|

## Evidence Format

Each verification entry must include:
- **Task ID** — stable `TASK-N` reference
- **Criterion** — which acceptance criterion was tested
- **Command** — exact verification command run
- **Exit Code** — 0 = PASS, non-zero = FAIL
- **Output** — relevant stdout/stderr (truncated if >50KB)
- **Result** — PASS or FAIL
- **Timestamp** — ISO 8601

## Tracker Verification

```bash
# Record PASS (tracker reruns command)
node .devcore/scripts/track.mts finish <assignment_id> PASS

# Record FAIL with note
node .devcore/scripts/track.mts finish <assignment_id> FAIL --note "which criterion, which command, which error"
```
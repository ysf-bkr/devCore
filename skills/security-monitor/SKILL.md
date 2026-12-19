---
name: security-monitor
description: Basic static security scanning for DevCore projects. Runs pattern-based checks (SQL injection, eval, hardcoded secrets, shell injection, XSS sinks, weak crypto) over source files or stdin via scripts/security-check.mts. Optional, on-demand — use after code changes or as a verification gate on tasks. Not a full SAST suite.
---

# Security Monitor (optional, on-demand)

Coarse static pattern scanner. Zero dependencies, Node only. Coarse by design —
it catches the common footguns, not sophisticated vulnerabilities.

## Usage

```bash
# Scan a file or directory tree (skips node_modules, .git, dist, lock files)
node .devcore/scripts/security-check.mts src apps

# Scan code piped in (e.g. a diff or a single snippet)
cat some-file.js | node .devcore/scripts/security-check.mts --stdin
```

Exit code: **0 = no findings**, **1 = findings present**. This makes it usable
as a tracker verification command. Note: PASS is Tester-only by design, so the
scan gate is recorded on a Tester assignment (a Security specialist record ends
in `implemented`):

```bash
node .devcore/scripts/track.mts assign "TASK-X" Tester "security gate for src/" \
  --command "node .devcore/scripts/security-check.mts src"
# findings (exit 1) -> tracker records FAIL automatically with the output as reason
```

## Rules scanned

| ID | Pattern |
|---|---|
| SQLI | string-built SQL queries (`query(\`...${...}\`)`, concatenation) |
| EVAL | `eval(` / `new Function(` |
| SECRETS | hardcoded secret-looking strings (api key/password/token ≥ 16 chars) |
| SHELL_INJECT | `exec*()` with template interpolation |
| XSS | `innerHTML` / `outerHTML` / `dangerouslySetInnerHTML` |
| WEAK_CRYPTO | `createHash('md5'/'sha1')` |

## Workflow integration

- **After a specialist finishes code:** run the scan; findings go to the Security
  specialist or back to the implementing agent as FAIL reasons.
- **As a task gate:** assign a Security task with the scan as `--command`;
  the tracker runs it and requires exit 0 for PASS.
- Findings are advisory: false positives happen (e.g. a test that intentionally
  contains `eval`). Record the disposition in the task note, don't silently ignore.

## Limitations (honest)

- Pattern-based only — no data-flow/taint analysis, no dependency audit
  (use `npm audit` separately), no secrets-history scanning.
- Not a security guarantee; a clean scan does not mean "secure".

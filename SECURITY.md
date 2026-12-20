# Security Policy

DevCore is an agent-orchestration package: it coordinates AI specialists and enforces
an evidence chain around "is this task actually done?". Because it runs shell commands and
edits files on your behalf, security and least-privilege are first-class concerns.

## Supported versions

| Version | Supported |
| ------- | --------- |
| 0.1.x   | ✅        |

## Reporting a vulnerability

Please **do not** open a public issue for a security vulnerability. Email the maintainer
(see the GitHub profile) or use GitHub's private vulnerability reporting on the repository.
Include a reproduction, the affected component, and impact. You'll get an acknowledgement
and, if confirmed, a fix + credit.

## Threat model

DevCore's job is to make "done" mean *proven*, not *claimed*. The threat model centers
on preventing false completion and untrusted escalation.

### What it defends against

| Threat | Mitigation |
| --- | --- |
| **False "done"** — a task marked complete without evidence | `PASS` exists only on Tester records; the tracker itself runs the verification command recorded at assign time and requires exit 0. An ad-hoc command (e.g. `true`) is rejected as a mismatch. |
| **Evidence forgery** — inventing output | Evidence is captured by the tracker from the real command run; transitions are append-only; a `PASS` without evidence is flagged by `summary`/`report`. |
| **Overwriting failure history** | A `FAIL` needs a concrete reason and cannot be re-`FAIL`ed without `retry`; each attempt is a separate record; max 3 attempts per `(task_ref, agent)`, then escalate to a human. |
| **Self-assignment escalation** — a specialist forging its own PASS | Specialists have **no** `track.mts` access; the Tester can only `finish/show/list/summary` (never `assign`/`retry`). |
| **Orchestrator writing code** — bypassing the specialist loop | The orchestrator is orchestration-only: shell is a narrow allow-list (tracker, read-only git, installer tooling); it cannot run builds/tests or write source. |
| **Tampering with the enforcement machinery** | `.devcore/**` (tracker, agent definitions, templates, commands) is read-only for every agent. A tracker the agents can rewrite enforces nothing. |
| **Parallel double-assignment / file clashes** | `assign` is an atomic claim (`BEGIN IMMEDIATE`) keyed by `(task_ref, agent)`; `--files` prevents two live tasks from claiming the same target file. |
| **Running in the wrong place** | A project-boundary check stops the orchestrator from treating a home/temp/tooling directory as a project. |

### Known limitations (honest)

- **Permission patterns are not a hard sandbox.** They match command text; a determined agent
  could still find a way. The append-only evidence log is the backstop — tampering leaves a trace.
- **`security-check.mts` is a coarse pattern filter** (SQLi/eval/secrets/XSS/weak-hash). It is
  not a full SAST suite: no taint analysis, no dependency audit (`npm audit` separately), no
  secret-history scanning. A clean scan does **not** mean "secure".
- **Verification runs on one machine/session.** Independent, multi-user validation is limited.
- **Evidence proves exit 0, not criterion coverage.** A recorded `true` or `echo ok` would PASS.
  The evidence chain guarantees the command ran and exited 0 — whether the command actually
  exercises the acceptance criteria rests on the Tester (a second model writes/runs real tests)
  and on review of `tasks/PLAN.md` commands.
- **The shell fallback bypasses the plugin role gates.** The typed `devcore_*` tools gate by
  caller identity; the allowlisted `track.mts` shell commands do not (only DevCore and Tester
  hold them). While the fallback exists, the orchestrator could technically record a Tester
  PASS via shell — instructions forbid it, the plugin enforces it, the shell path does not.
- **`files` / `depends_on` are comma-joined.** A path or task ref containing a comma cannot be
  expressed; use paths without commas.
- **Secrets in commands.** The tracker stores the verification command and its output as evidence;
  avoid putting secrets in commands that get recorded.

## Security design notes

- **Least privilege by default.** Each agent gets only the permissions its role needs; broad
  rules are ordered before narrow exceptions ("last match wins"). One deliberate exception:
  the **Security agent holds an `edit: **/*` allow** — it is the only role that may need to
  patch a vulnerability in any file, and where that file lives cannot be known in advance.
  This is a break-glass grant, not an oversight; every other specialist is scoped to its
  domain tree (e.g. `apps/backend/**`, `apps/mobile/**`) plus test globs.
- **Deterministic gates, not prompts.** The planner/router/scheduler are rule engines; the
  evidence chain is enforced in `track.mts` code, not just agent instructions.
- **Typed plugin tools (experimental).** `plugins/devcore/` exposes `devcore_*` tools that
  wrap the same tracker operations without shell command text (argv-array spawn, role gates
  by calling-agent identity, caller recorded as evidence actor). Enforcement still lives in
  `track.mts` — the plugin is transport, not a second source of truth.
- **Installers back up before replacing** (`.devcore/.backups/`) and warn when run outside a
  recognizable project root.

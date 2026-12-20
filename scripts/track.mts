#!/usr/bin/env node
/**
 * DevCore subagent task tracker (SQLite via node:sqlite, no dependencies).
 *
 * Node port of the original Python tracker — OpenCode always ships with Node, so the
 * tracker needs no Python at all. Same enforcement model:
 *   * PASS exists only on Tester assignments. The tracker itself executes the
 *     verification command recorded at assign time, stores the output and the
 *     exit code, and records PASS only when the exit code is 0.
 *   * Specialist assignments end in `implemented`; when a Tester record passes,
 *     every linked specialist record for the same task_ref that reached
 *     `implemented` is marked PASS (unfinished records are never passed).
 *   * FAIL requires a concrete reason and cannot be re-recorded without a
 *     retry. Retries open a new attempt for the same (task_ref, agent) pair,
 *     at most MAX_ATTEMPTS; then escalate to the user.
 *   * Every transition is appended to an event log; nothing is overwritten.
 *   * Parallel tracking: `assign` is an atomic claim (BEGIN IMMEDIATE) keyed by
 *     (task_ref, agent) — a second live claim for the same pair is refused.
 *     Leases expire (DEVCORE_LEASE_SECONDS, default 3600) and can be
 *     refreshed with `heartbeat`. `depends_on` blocks a task until its
 *     prerequisite task_refs have a PASS; `next` lists ready assignments.
 *     SQLite runs in WAL mode with a busy timeout for concurrent sessions,
 *     and every event records the actor (DEVCORE_ACTOR or --owner).
 *
 * DB: <project>/.devcore/tracker.db (override with DEVCORE_TRACK_DB).
 * Requires Node >= 22.5 with node:sqlite (stable on current releases).
 */
import { DatabaseSync } from "node:sqlite";
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";

/**
 * TypeScript via Node type-stripping (Node >= 22.6 runs .ts directly), so the
 * tracker keeps its zero-dependency design: no build step, no tsc, no
 * @types/node at runtime. The types below are structural and erasable.
 */

interface SqliteStatement {
  run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
}

interface SqliteConnection {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
}

interface AssignmentRow {
  id: number;
  task_ref: string;
  agent: string;
  description: string;
  status: string;
  note: string;
  created_at: string;
  updated_at: string;
  criteria: string;
  command: string;
  evidence: string;
  verification_ref: string;
  attempt: number;
  owner: string;
  lease_until: string;
  depends_on: string;
  files: string;
}

interface EventRow {
  id: number;
  task_id: number;
  from_status: string;
  to_status: string;
  note: string;
  created_at: string;
  actor: string;
}

const DEFAULT_DB = path.join(process.cwd(), ".devcore", "tracker.db");
const DB = process.env.DEVCORE_TRACK_DB || DEFAULT_DB;
const CMD_TIMEOUT = parseInt(process.env.DEVCORE_CMD_TIMEOUT || "600", 10);
const MAX_ATTEMPTS = parseInt(process.env.DEVCORE_MAX_ATTEMPTS || "3", 10);
const LEASE_SECONDS = parseInt(process.env.DEVCORE_LEASE_SECONDS || "3600", 10);
const ACTOR = process.env.DEVCORE_ACTOR || "cli";
const EVIDENCE_MAX = 4000;

const VALID_AGENTS = new Set([
  "DevCore", "Backend", "Frontend", "Database", "Mobile", "Security", "Tester",
]);
const STATES = new Set(["assigned", "running", "implemented", "PASS", "FAIL"]);

// Full ISO-8601 UTC timestamp (with milliseconds and Z) — unambiguous and sortable.
const now = (): string => new Date().toISOString();

function db(): SqliteConnection {
  mkdirSync(path.dirname(DB), { recursive: true });
  const con = new DatabaseSync(DB) as unknown as SqliteConnection;
  // busy_timeout FIRST: the WAL pragma itself takes a write lock, so two
  // sessions initializing a fresh database concurrently would otherwise die
  // with SQLITE_BUSY before the timeout exists.
  con.exec("PRAGMA busy_timeout=5000");
  con.exec("PRAGMA journal_mode=WAL");
  con.exec(`CREATE TABLE IF NOT EXISTS assignments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_ref TEXT NOT NULL,
    agent TEXT NOT NULL,
    description TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'assigned',
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    criteria TEXT NOT NULL DEFAULT '',
    command TEXT NOT NULL DEFAULT '',
    evidence TEXT NOT NULL DEFAULT '',
    verification_ref TEXT NOT NULL DEFAULT '',
    attempt INTEGER NOT NULL DEFAULT 1,
    owner TEXT NOT NULL DEFAULT '',
    lease_until TEXT NOT NULL DEFAULT '',
    depends_on TEXT NOT NULL DEFAULT '',
    files TEXT NOT NULL DEFAULT ''
  )`);
  con.exec(`CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id INTEGER NOT NULL,
    from_status TEXT NOT NULL,
    to_status TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    actor TEXT NOT NULL DEFAULT ''
  )`);
  // Migrate databases created before parallel tracking existed.
  for (const [table, col, decl] of [
    ["assignments", "owner", "TEXT NOT NULL DEFAULT ''"],
    ["assignments", "lease_until", "TEXT NOT NULL DEFAULT ''"],
    ["assignments", "depends_on", "TEXT NOT NULL DEFAULT ''"],
    ["assignments", "files", "TEXT NOT NULL DEFAULT ''"],
    ["events", "actor", "TEXT NOT NULL DEFAULT ''"],
  ] as const) {
    const present = new Set(
      (con.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((r) => r.name)
    );
    if (!present.has(col)) con.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${decl}`); // security-check:ignore (SQLite exec with hardcoded migration identifiers, not shell)
  }
  return con;
}

const fail = (msg: string): never => { console.error(msg); process.exit(1); };

function checkAgent(agent: string): string {
  if (!VALID_AGENTS.has(agent)) {
    fail(`ERROR: unknown agent '${agent}'. Valid: ${[...VALID_AGENTS].sort().join(", ")}`);
  }
  return agent;
}

function getTask(con: SqliteConnection, id: string): AssignmentRow {
  const i = Number(id);
  if (!Number.isInteger(i)) fail(`ERROR: task id must be an integer, got '${id}'`);
  const row = con.prepare("SELECT * FROM assignments WHERE id = ?").get(i) as AssignmentRow | undefined;
  if (!row) fail(`ERROR: no task with id ${i}`);
  return row;
}

function nextAttempt(con: SqliteConnection, taskRef: string, agent: string): number {
  const row = con.prepare(
    "SELECT MAX(attempt) AS a FROM assignments WHERE task_ref = ? AND agent = ?"
  ).get(taskRef, agent) as { a: number | null };
  return (row.a || 0) + 1;
}

function runCommand(cmd: string): { rc: number; evidence: string } {
  let rc: number | null | undefined, out = "";
  let errCode = "";
  try {
    const res = spawnSync(cmd, { shell: true, timeout: CMD_TIMEOUT * 1000, encoding: "utf8" });
    rc = res.status; // null on timeout or spawn error — normalized below
    out = (res.stdout || "") + (res.stderr || "") || (res.error ? String(res.error) : "");
    errCode = res.error instanceof Error && "code" in res.error ? String((res.error as { code?: unknown }).code) : "";
  } catch (e) {
    rc = null; out = String(e);
  }
  if (rc === null || rc === undefined) {
    // Label a timed-out command as 124; a spawn failure (no shell, no binary)
    // keeps bash conventions (127 not found / 126 not executable) so the FAIL
    // evidence is not mislabelled as a timeout.
    if (errCode === "ETIMEDOUT") {
      rc = 124; out = `(timeout after ${CMD_TIMEOUT}s)`;
    } else if (errCode === "ENOENT") {
      rc = 127; out = `command not found: ${cmd}`;
    } else if (errCode === "EACCES") {
      rc = 126; out = `command not executable: ${cmd}`;
    } else {
      rc = 124;
      out = out && !/timed? ?out/i.test(out) ? out : `(no exit code; timeout after ${CMD_TIMEOUT}s)`;
    }
  }
  let evidence = `$ ${cmd}\nexit=${rc}\n${(out || "").trim()}`;
  if (evidence.length > EVIDENCE_MAX) evidence = evidence.slice(0, EVIDENCE_MAX) + "\n(truncated)";
  return { rc, evidence };
}

function leaseDeadline(): string {
  return new Date(Date.now() + LEASE_SECONDS * 1000).toISOString();
}

function activeClaim(con: SqliteConnection, taskRef: string, agent: string): AssignmentRow | undefined {
  return con.prepare(
    "SELECT * FROM assignments WHERE task_ref = ? AND agent = ? " +
    "AND status IN ('assigned','running','implemented') AND lease_until > ? " +
    "ORDER BY id DESC LIMIT 1"
  ).get(taskRef, agent, now()) as AssignmentRow | undefined;
}

function depsSatisfied(con: SqliteConnection, dependsOn: string): boolean {
  if (!dependsOn) return true;
  return dependsOn.split(",").map((s) => s.trim()).filter(Boolean).every((ref) =>
    !!con.prepare("SELECT 1 FROM assignments WHERE task_ref = ? AND status = 'PASS' LIMIT 1").get(ref)
  );
}

function cmdAssign([taskRef, agent, ...rest]: string[]) {
  let criteria = "", command = "", owner = ACTOR, dependsOn = "", files = "";
  const args = [];
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === "--criteria") criteria = rest[++i] ?? "";
    else if (rest[i] === "--command") command = rest[++i] ?? "";
    else if (rest[i] === "--owner") owner = rest[++i] || ACTOR;
    else if (rest[i] === "--depends-on") dependsOn = rest[++i] ?? "";
    else if (rest[i] === "--files") files = rest[++i] ?? "";
    else args.push(rest[i]);
  }
  const con = db();
  checkAgent(agent);
  const description = args.join(" ");
  if (!description) fail("ERROR: assign needs a description");

  // Atomic claim: two sessions racing for the same (task_ref, agent) cannot
  // both succeed. BEGIN IMMEDIATE serialises writers; busy_timeout absorbs the
  // brief wait. Existing databases are migrated in db().
  con.exec("BEGIN IMMEDIATE");
  let info: { lastInsertRowid: number | bigint }, attempt = 0;
  try {
    const active = activeClaim(con, taskRef, agent);
    if (active) {
      throw new Error(`ERROR: '${taskRef}' is already claimed by ${active.agent} #${active.id} ` +
        `(owner=${active.owner || ACTOR}, lease until ${active.lease_until}). ` +
        "Wait for it to finish, or open a retry after a FAIL — no double assignment.");
    }
    if (files) {
      const mine = files.split(",").map((s) => s.trim()).filter(Boolean);
      // The guard targets TWO DIFFERENT live tasks claiming the same files
      // (SECURITY.md threat model). Rows sharing this task_ref are ONE unit of
      // work — the devcore.md Phase-2 pattern assigns the specialist AND the
      // Tester record with the same --files, which must not self-conflict.
      const others = con.prepare(
        "SELECT task_ref, agent, owner, files FROM assignments " +
        "WHERE status IN ('assigned','running','implemented') AND lease_until > ? AND task_ref != ? AND files != ''"
      ).all(now(), taskRef);
      for (const r of others) {
        const clash = mine.filter((f) => r.files.split(",").map((s) => s.trim()).includes(f));
        if (clash.length) {
          throw new Error(`ERROR: file ownership conflict with ${r.agent} on '${r.task_ref}' ` +
            `(owner=${r.owner}): ${clash.join(", ")}. Another task is actively working these files.`);
        }
      }
    }
    if (!depsSatisfied(con, dependsOn)) {
      const missing = dependsOn.split(",").map((s) => s.trim()).filter(Boolean).filter((ref) =>
        !con.prepare("SELECT 1 FROM assignments WHERE task_ref = ? AND status = 'PASS' LIMIT 1").get(ref)
      );
      throw new Error(`ERROR: '${taskRef}' is blocked by unmet dependency: ${missing.join(", ")} (no PASS record yet).`);
    }
    attempt = nextAttempt(con, taskRef, agent);
    if (attempt > MAX_ATTEMPTS) {
      throw new Error(`ERROR: '${taskRef}' already has ${MAX_ATTEMPTS} attempts for ${agent}. ` +
        "Do not assign again — escalate to the user with the failure evidence.");
    }
    const t = now();
    info = con.prepare(
      "INSERT INTO assignments(task_ref, agent, description, status, criteria, command, " +
      "attempt, created_at, updated_at, owner, lease_until, depends_on, files) " +
      "VALUES (?,?,?,'assigned',?,?,?,?,?,?,?,?,?)"
    ).run(taskRef, agent, description, criteria, command, attempt, t, t, owner, leaseDeadline(), dependsOn, files);
    con.prepare(
      "INSERT INTO events(task_id, from_status, to_status, note, created_at, actor) VALUES (?,?,?,?,?,?)"
    ).run(Number(info.lastInsertRowid), "", "assigned", `attempt ${attempt} (owner=${owner})`, t, owner);
    con.exec("COMMIT");
  } catch (e) {
    con.exec("ROLLBACK");
    fail(e.message || String(e));
  }
  console.log(`assigned: #${info.lastInsertRowid} ${agent} | ${taskRef} | attempt ${attempt} | owner ${owner}`);
}

function cmdStart([id]: string[]) {
  const con = db();
  const row = getTask(con, id);
  if (row.status !== "assigned") {
    fail(`ERROR: cannot start #${row.id} from '${row.status}' ` +
      "(only 'assigned' can start; a FAIL must be retried with `retry`)");
  }
  con.prepare("UPDATE assignments SET status='running', updated_at=? WHERE id=?").run(now(), row.id);
  con.prepare("INSERT INTO events(task_id, from_status, to_status, note, created_at, actor) VALUES (?,?,?,?,?,?)")
    .run(row.id, row.status, "running", "", now(), ACTOR);
  console.log(`started: #${row.id}`);
}

function propagatePass(con: SqliteConnection, testerRow: AssignmentRow, evidence: string) {
  // Only records that actually reached 'implemented' may be propagated to PASS.
  // A specialist still 'assigned'/'running' (never finished) must NOT be marked
  // PASS just because a Tester record for the same task_ref passed — that would
  // let zero-work tasks claim a verified PASS. Records already 'FAIL' stay FAIL.
  const linked = con.prepare(
    "SELECT * FROM assignments WHERE task_ref = ? AND agent != 'Tester' " +
    "AND status = 'implemented'"
  ).all(testerRow.task_ref) as AssignmentRow[];
  for (const r of linked) {
    // Preserve the specialist's own implementation note; append the Tester link.
    const keptNote = r.note ? `${r.note} | via Tester #${testerRow.id}` : `via Tester #${testerRow.id}`;
    con.prepare(
      "UPDATE assignments SET status='PASS', evidence=?, note=?, updated_at=? WHERE id=?"
    ).run(evidence, keptNote, now(), r.id);
    con.prepare("INSERT INTO events(task_id, from_status, to_status, note, created_at, actor) VALUES (?,?,?,?,?,?)")
      .run(r.id, r.status, "PASS", `via Tester #${testerRow.id}`, now(), ACTOR);
    console.log(`  linked: #${r.id} (${r.agent}) -> PASS`);
  }
  // Surface (without mutating) any linked specialist that was left unfinished,
  // so the orchestrator notices an out-of-order flow instead of silently losing it.
  const pending = con.prepare(
    "SELECT * FROM assignments WHERE task_ref = ? AND agent != 'Tester' " +
    "AND status IN ('assigned','running')"
  ).all(testerRow.task_ref) as AssignmentRow[];
  for (const r of pending) {
    console.log(`  note: #${r.id} (${r.agent}) is '${r.status}' — not propagated; finish it with 'implemented' first`);
  }
}

function cmdFinish([id, result, ...rest]: string[]) {
  let cmdFlag = "", note = "", verificationRef = "", criteria = "", commandArg = "";
  const positional = [];
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === "--cmd") cmdFlag = rest[++i] ?? "";
    else if (a === "--note") note = rest[++i] ?? "";
    else if (a === "--verification-ref") verificationRef = rest[++i] ?? "";
    else if (a === "--criteria") criteria = rest[++i] ?? "";
    else if (a === "--command") commandArg = rest[++i] ?? "";
    else positional.push(a);
  }
  const text = positional.join(" ");
  const cmd = cmdFlag || (result === "PASS" ? text : "");
  note = note || (result !== "PASS" ? text : "");

  const con = db();
  const row = getTask(con, id);

  if (result === "PASS") {
    if (row.agent !== "Tester") {
      fail(`ERROR: PASS can only be recorded on a Tester assignment (#${row.id} is ${row.agent}). ` +
        "Specialists end with 'implemented'; PASS comes from the Tester record.");
    }
    if (!["assigned", "running"].includes(row.status)) {
      fail(`ERROR: cannot finish #${row.id} from '${row.status}'`);
    }
    const recorded = (row.command || "").trim();
    if (!recorded) {
      fail(`ERROR: no verification command was recorded for #${row.id} at assign time. ` +
        'Re-assign with --command "<verification command>"; PASS cannot run an ad-hoc command.');
    }
    const supplied = (cmd || "").trim();
    if (supplied && supplied !== recorded) {
      fail(`ERROR: command mismatch. Recorded at assign time: '${recorded}'\n` +
        `Supplied at finish time: '${supplied}'\n` +
        "PASS must run the exact command recorded when the task was assigned " +
        "(call finish without a command to run the recorded one).");
    }
    const { rc, evidence } = runCommand(recorded);
    if (rc !== 0) {
      con.prepare("UPDATE assignments SET status='FAIL', evidence=?, note=?, updated_at=? WHERE id=?")
        .run(evidence, `verification command failed (exit=${rc})`, now(), row.id);
      con.prepare("INSERT INTO events(task_id, from_status, to_status, note, created_at, actor) VALUES (?,?,?,?,?,?)")
        .run(row.id, row.status, "FAIL", `exit=${rc}`, now(), ACTOR);
      console.log(`finished: #${row.id} -> FAIL (command exited ${rc})`);
      console.log(evidence);
      return;
    }
    con.prepare(
      "UPDATE assignments SET status='PASS', command=?, evidence=?, verification_ref=?, " +
      "criteria=CASE WHEN ?='' THEN criteria ELSE ? END, updated_at=? WHERE id=?"
    ).run(recorded, evidence, verificationRef, criteria, criteria, now(), row.id);
    con.prepare("INSERT INTO events(task_id, from_status, to_status, note, created_at, actor) VALUES (?,?,?,?,?,?)")
      .run(row.id, row.status, "PASS", `exit=0: ${recorded.slice(0, 120)}`, now(), ACTOR);
    console.log(`finished: #${row.id} -> PASS (exit=0)`);
    propagatePass(con, row, evidence);
    return;
  }

  if (result === "FAIL") {
    // A FAIL may only come from a live record. Re-FAILing an already-FAIL record
    // is refused: each failure must be a distinct attempt opened with `retry`,
    // otherwise the previous failure reason would be silently overwritten.
    if (!["assigned", "running", "implemented"].includes(row.status)) {
      fail(row.status === "FAIL"
        ? `ERROR: #${row.id} is already FAIL. Open a new attempt with 'retry ${row.id}' — ` +
          "each failure must be a separate record, never overwrite the previous reason."
        : `ERROR: cannot finish #${row.id} from '${row.status}'`);
    }
    if (!note.trim()) {
      fail('ERROR: FAIL requires a concrete reason: finish <id> FAIL --note "<what failed and why>"');
    }
    con.prepare("UPDATE assignments SET status='FAIL', note=?, updated_at=? WHERE id=?")
      .run(note, now(), row.id);
    con.prepare("INSERT INTO events(task_id, from_status, to_status, note, created_at, actor) VALUES (?,?,?,?,?,?)")
      .run(row.id, row.status, "FAIL", note.slice(0, 200), now(), ACTOR);
    console.log(`finished: #${row.id} -> FAIL`);
    return;
  }

  if (result === "implemented") {
    if (row.agent === "Tester") fail("ERROR: Tester assignments use PASS/FAIL, not 'implemented'");
    if (!["assigned", "running"].includes(row.status)) {
      fail(`ERROR: cannot finish #${row.id} from '${row.status}'`);
    }
    con.prepare("UPDATE assignments SET status='implemented', note=?, updated_at=? WHERE id=?")
      .run(note, now(), row.id);
    con.prepare("INSERT INTO events(task_id, from_status, to_status, note, created_at, actor) VALUES (?,?,?,?,?,?)")
      .run(row.id, row.status, "implemented", note.slice(0, 200), now(), ACTOR);
    console.log(`finished: #${row.id} -> implemented (awaiting Tester verification)`);
    return;
  }
  fail(`ERROR: invalid result '${result}' (PASS | FAIL | implemented)`);
}

function cmdRetry([id]: string[]) {
  const con = db();
  const row = getTask(con, id);
  if (row.status !== "FAIL") {
    fail(`ERROR: only a FAIL task can be retried (#${row.id} is ${row.status})`);
  }
  const attempt = nextAttempt(con, row.task_ref, row.agent);
  if (attempt > MAX_ATTEMPTS) {
    fail(`ERROR: attempt limit reached (${MAX_ATTEMPTS}) for '${row.task_ref}' / ${row.agent}. ` +
      "Stop and escalate to the user with the collected failure evidence.");
  }
  const t = now();
  // Carry the file claim over: a retried attempt keeps the same target files,
  // so the file-ownership guard must keep protecting them (otherwise a second
  // task could claim the same files while the retry is live).
  const info = con.prepare(
    "INSERT INTO assignments(task_ref, agent, description, status, criteria, command, " +
    "attempt, created_at, updated_at, owner, lease_until, depends_on, files) " +
    "VALUES (?,?,?,'assigned',?,?,?,?,?,?,?,?,?)"
  ).run(row.task_ref, row.agent, row.description, row.criteria, row.command, attempt, t, t,
    ACTOR, leaseDeadline(), row.depends_on, row.files);
  con.prepare("INSERT INTO events(task_id, from_status, to_status, note, created_at, actor) VALUES (?,?,?,?,?,?)")
    .run(Number(info.lastInsertRowid), "", "assigned", `attempt ${attempt} (retry of #${row.id})`, t, ACTOR);
  console.log(`retry: #${row.id} -> new attempt ${attempt} (#${info.lastInsertRowid})`);
}

function cmdShow([id]: string[], asJson: boolean) {
  const con = db();
  const row = getTask(con, id);
  const events = con.prepare(
    "SELECT from_status, to_status, note, created_at, actor FROM events WHERE task_id=? ORDER BY id"
  ).all(row.id) as EventRow[];
  if (asJson) { console.log(JSON.stringify({ ...row, events }, null, 2)); return; }
  console.log(`Task #${row.id}  [${row.status}]  attempt ${row.attempt}`);
  console.log(`  agent:      ${row.agent}`);
  console.log(`  task_ref:   ${row.task_ref}`);
  console.log(`  description: ${row.description}`);
  console.log(`  criteria:   ${row.criteria || "-"}`);
  console.log(`  command:    ${row.command || "-"}`);
  console.log(`  evidence:   ${row.evidence || "(none)"}`);
  console.log(`  note:       ${row.note || "-"}`);
  console.log(`  verify_ref: ${row.verification_ref || "-"}`);
  console.log(`  owner:      ${row.owner || "-"}`);
  console.log(`  lease:      ${row.lease_until || "-"}`);
  console.log(`  depends_on: ${row.depends_on || "-"}`);
  console.log(`  files:      ${row.files || "-"}`);
  console.log(`  created:    ${row.created_at}   updated: ${row.updated_at}`);
  console.log("  history:");
  for (const e of events) {
    console.log(`    ${e.created_at}  ${e.from_status || "-"} -> ${e.to_status}  ` +
      `actor=${e.actor || "-"}  ${(e.note || "").slice(0, 60)}`);
  }
}

function cmdHeartbeat([id]: string[]) {
  const con = db();
  const row = getTask(con, id);
  // Only live assignments hold leases; heartbeating a closed (PASS/FAIL)
  // record would silently revive an expired claim for a finished task.
  if (row.status === "PASS" || row.status === "FAIL") {
    fail(`ERROR: cannot heartbeat #${row.id} — the record is closed ('${row.status}'); ` +
      "leases only apply to live assignments.");
  }
  const until = leaseDeadline();
  con.prepare("UPDATE assignments SET lease_until=?, updated_at=? WHERE id=?")
    .run(until, now(), row.id);
  console.log(`heartbeat: #${row.id} lease until ${until}`);
}

function cmdNext(args: string[]) {
  const con = db();
  const agentFilter = args.includes("--agent") ? args[args.indexOf("--agent") + 1] : undefined;
  const rows = (con.prepare("SELECT * FROM assignments WHERE status='assigned' ORDER BY id").all() as AssignmentRow[])
    .filter((r) => !agentFilter || r.agent === agentFilter)
    .filter((r) => depsSatisfied(con, r.depends_on));
  if (!rows.length) { console.log("(no ready assignments)"); return; }
  console.log("ID   AGENT          TASK REF               OWNER          DEPENDS ON");
  for (const r of rows) {
    console.log(`${String(r.id).padEnd(4)} ${r.agent.padEnd(14)} ${r.task_ref.slice(0, 22).padEnd(22)} ` +
      `${(r.owner || "-").slice(0, 14).padEnd(14)} ${r.depends_on || "-"}`);
  }
}

function cmdList(agent: string | undefined, status: string | undefined, asJson: boolean) {
  const con = db();
  let q = "SELECT * FROM assignments WHERE 1=1";
  const args = [];
  if (agent) { checkAgent(agent); q += " AND agent = ?"; args.push(agent); }
  if (status) {
    if (!STATES.has(status)) fail(`ERROR: invalid status '${status}'. Valid: ${[...STATES].sort().join(", ")}`);
    q += " AND status = ?"; args.push(status);
  }
  q += " ORDER BY id";
  const rows = con.prepare(q).all(...args) as AssignmentRow[];
  if (asJson) { console.log(JSON.stringify(rows, null, 2)); return; }
  if (!rows.length) { console.log("(no assignments)"); return; }
  console.log(`ID   AGENT          STATUS      ATT  EVID  TASK REF               DESCRIPTION`);
  for (const r of rows) {
    const ev = (r.evidence || "").trim() ? "yes" : "no";
    console.log(
      `${String(r.id).padEnd(4)} ${r.agent.padEnd(14)} ${r.status.padEnd(11)} ${String(r.attempt).padEnd(4)} ` +
      `${ev.padEnd(5)} ${r.task_ref.slice(0, 22).padEnd(22)} ${r.description.slice(0, 50)}`
    );
  }
}

function cmdSummary() {
  const con = db();
  const rows = con.prepare(
    "SELECT agent, status, COUNT(*) AS n, " +
    "SUM(CASE WHEN status='PASS' AND evidence='' THEN 1 ELSE 0 END) AS bad_pass " +
    "FROM assignments GROUP BY agent, status ORDER BY agent"
  ).all() as { agent: string; status: string; n: number; bad_pass: number | null }[];
  if (!rows.length) { console.log("(no assignments)"); return; }
  console.log(`AGENT          STATUS      N   NOTE`);
  for (const r of rows) {
    const warn = r.bad_pass ? `  ! ${r.bad_pass} PASS without evidence` : "";
    console.log(`${r.agent.padEnd(14)} ${r.status.padEnd(11)} ${String(r.n).padEnd(4)}${warn}`);
  }
}

// Phase 5 (Verification Engine): read-only verification-coverage report, grouped
// by task_ref. Surfaces which tasks are truly verified vs pending/unverified and
// flags any PASS without evidence. Does NOT alter state or the PASS/propagation
// logic — it only observes.
function cmdReport() {
  const con = db();
  const rows = con.prepare("SELECT * FROM assignments ORDER BY task_ref, id").all() as AssignmentRow[];
  if (!rows.length) { console.log("(no assignments)"); return; }
  const byRef = new Map<string, AssignmentRow[]>();
  for (const r of rows) {
    if (!byRef.has(r.task_ref)) byRef.set(r.task_ref, []);
    byRef.get(r.task_ref)!.push(r);
  }
  console.log("TASK REF               SPECIALIST   TESTER      EVID  VERDICT");
  let verified = 0, pending = 0, failed = 0, flagged = 0;
  for (const [ref, recs] of byRef) {
    // Latest record per role: a FAILed attempt followed by a live retry must
    // report the retry's state (PENDING), not stay stuck on the old FAILED.
    const specialist = [...recs].reverse().find((r) => r.agent !== "Tester");
    const tester = [...recs].reverse().find((r) => r.agent === "Tester");
    const spec = specialist ? specialist.status : "-";
    const test = tester ? tester.status : "-";
    const hasEvidence = recs.some((r) => r.evidence.trim() !== "");
    const anyPassNoEvidence = recs.some((r) => r.status === "PASS" && r.evidence.trim() === "");
    let verdict: string;
    if (anyPassNoEvidence) { verdict = "! PASS-NO-EVIDENCE"; flagged++; }
    else if (tester && tester.status === "PASS" && hasEvidence) { verdict = "VERIFIED"; verified++; }
    else if (spec === "FAIL" || test === "FAIL") { verdict = "FAILED"; failed++; }
    else if (spec === "implemented" || test === "assigned" || test === "running" || spec === "assigned" || spec === "running") { verdict = "PENDING"; pending++; }
    else { verdict = "INCOMPLETE"; }
    console.log(`${ref.slice(0, 22).padEnd(22)} ${spec.padEnd(11)} ${test.padEnd(11)} ${(hasEvidence ? "yes" : "no").padEnd(5)} ${verdict}`);
  }
  console.log(`\n${verified} verified · ${pending} pending · ${failed} failed · ${flagged} flagged (PASS without evidence)`);
}

function main() {
  const [cmd, ...args] = process.argv.slice(2) as string[];
  switch (cmd) {
    case "init": db(); console.log("tracker ready:", DB); break;
    case "assign": cmdAssign(args); break;
    case "start": cmdStart(args); break;
    case "finish": cmdFinish(args); break;
    case "retry": cmdRetry(args); break;
    case "heartbeat": cmdHeartbeat(args); break;
    case "next": cmdNext(args); break;
    case "show": cmdShow(args, args.includes("--json")); break;
    case "list": {
      const agent = args.includes("--agent") ? args[args.indexOf("--agent") + 1] : undefined;
      const status = args.includes("--status") ? args[args.indexOf("--status") + 1] : undefined;
      cmdList(agent, status, args.includes("--json"));
      break;
    }
    case "summary": cmdSummary(); break;
    case "report": cmdReport(); break;
    default:
      fail(`Usage: track.mts {init|assign|start|finish|retry|heartbeat|next|show|list|summary|report} ...\n` +
        "  assign <task_ref> <Agent> <description...> [--criteria c] [--command cmd]\n" +
        "  finish <id> PASS | finish <id> FAIL --note reason | finish <id> implemented [note]\n" +
        "  retry <id> | heartbeat <id> | next [--agent A] | show <id> [--json]\n" +
        "  list [--agent A] [--status S] [--json] | summary | report");
  }
}
main();

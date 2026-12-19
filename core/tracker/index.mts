/**
 * DevCore Tracker — SQLite-based assignment tracker with evidence chain.
 */
import { Database, Statement } from "bun:sqlite";
import type { Assignment, TaskStatus, VerificationResult, VerificationCoverage } from "../runtime/types.mts";
import crypto from "node:crypto";
import path from "node:path";

interface AssignmentRow {
  id: string;
  task_id: string;
  agent_role: string;
  description: string;
  command: string;
  owner: string;
  depends_on: string;
  files: string;
  status: TaskStatus;
  attempt: number;
  created_at: string;
  updated_at: string;
  evidence: string;
  note: string;
  verification_ref: string;
}

export class Tracker {
  private db: Database;

  constructor(config: { dbPath: string }) {
    this.db = new Database(config.dbPath);
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS assignments (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        agent_role TEXT NOT NULL,
        description TEXT NOT NULL,
        command TEXT NOT NULL,
        owner TEXT NOT NULL DEFAULT 'DevCore',
        depends_on TEXT NOT NULL DEFAULT '[]',
        files TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'pending',
        attempt INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        evidence TEXT NOT NULL DEFAULT '',
        note TEXT NOT NULL DEFAULT '',
        verification_ref TEXT NOT NULL DEFAULT ''
      );
      CREATE INDEX IF NOT EXISTS idx_task_agent ON assignments(task_id, agent_role);
      CREATE INDEX IF NOT EXISTS idx_status ON assignments(status);
      CREATE INDEX IF NOT EXISTS idx_owner ON assignments(owner);
    `);
  }

  init(): void {
    // Already initialized in constructor
  }

  assign(params: {
    taskId: string;
    agentRole: string;
    description: string;
    command: string;
    owner: string;
    dependsOn: string[];
    files: string[];
  }): Assignment {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const stmt = this.db.prepare(`
      INSERT INTO assignments (id, task_id, agent_role, description, command, owner, depends_on, files, status, attempt, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', 1, ?, ?)
    `);
    stmt.run(id, params.taskId, params.agentRole, params.description, params.command, params.owner, JSON.stringify(params.dependsOn), JSON.stringify(params.files), now, now);
    return this.getAssignment(id)!;
  }

  private getAssignment(id: string): Assignment | null {
    const row = this.db.prepare("SELECT * FROM assignments WHERE id = ?").get(id) as AssignmentRow | undefined;
    return row ? this.rowToAssignment(row) : null;
  }

  finish(assignmentId: string, result: VerificationResult, note?: string): Assignment {
    const assignment = this.getAssignment(assignmentId);
    if (!assignment) throw new Error(`Assignment ${assignmentId} not found`);

    // Run the verification command
    const { runCommand } = await import("./command-runner.mts");
    const { exitCode, evidence } = runCommand(assignment.command);

    const status: TaskStatus = exitCode === 0 ? "verified" : "failed";
    const newNote = note ?? (exitCode === 0 ? "verification passed" : `verification command failed (exit=${exitCode})`);

    const stmt = this.db.prepare(`
      UPDATE assignments
      SET status = ?, evidence = ?, note = ?, updated_at = ?
      WHERE id = ?
    `);
    stmt.run(status, evidence, newNote, new Date().toISOString(), assignmentId);

    // Propagate PASS to specialist if Tester PASS
    if (result === "PASS" && assignment.agentRole === "tester") {
      this.propagatePass(assignmentId, evidence);
    }

    return this.getAssignment(assignmentId)!;
  }

  private propagatePass(testerAssignmentId: string, evidence: string): void {
    const testerRow = this.db.prepare("SELECT * FROM assignments WHERE id = ?").get(testerAssignmentId) as AssignmentRow;
    if (!testerRow) return;

    // Find specialist assignment for same task
    const specRow = this.db.prepare(`
      SELECT * FROM assignments WHERE task_id = ? AND agent_role != 'tester' AND status = 'implemented'
    `).get(testerRow.task_id) as AssignmentRow | undefined;

    if (specRow) {
      const keptNote = specRow.note || "verified by Tester";
      this.db.prepare(`
        UPDATE assignments SET status = 'verified', evidence = ?, note = ?, updated_at = ? WHERE id = ?
      `).run(evidence, keptNote, new Date().toISOString(), specRow.id);
    }
  }

  retry(assignmentId: string): Assignment {
    const old = this.getAssignment(assignmentId);
    if (!old) throw new Error(`Assignment ${assignmentId} not found`);
    if (old.status !== "failed") throw new Error("Can only retry failed assignments");

    const newId = crypto.randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO assignments (id, task_id, agent_role, description, command, owner, depends_on, files, status, attempt, created_at, updated_at, evidence, note, verification_ref)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, '', '', '')
    `).run(newId, old.taskId, old.agentRole, old.description, old.command, old.owner, old.dependsOn, old.files, old.attempt + 1, now, now);

    return this.getAssignment(newId)!;
  }

  show(assignmentId: string): Assignment | null {
    return this.getAssignment(assignmentId);
  }

  list(): Assignment[] {
    const rows = this.db.prepare("SELECT * FROM assignments ORDER BY created_at").all() as AssignmentRow[];
    return rows.map(this.rowToAssignment);
  }

  next(): { taskId: string; ready: boolean; blockedBy?: string[]; fileConflicts?: string[] }[] {
    // Get all pending assignments
    const pending = this.db.prepare("SELECT * FROM assignments WHERE status = 'pending'").all() as AssignmentRow[];
    const results: { taskId: string; ready: boolean; blockedBy?: string[]; fileConflicts?: string[] }[] = [];

    for (const row of pending) {
      const assignment = this.rowToAssignment(row);
      const deps = JSON.parse(row.depends_on) as string[];
      const unmetDeps = deps.filter((dep) => {
        const depAssignments = this.db.prepare("SELECT * FROM assignments WHERE task_id = ?").all(dep) as AssignmentRow[];
        return !depAssignments.some((d) => ["verified", "implemented"].includes(d.status));
      });

      // Check file conflicts with other pending/active assignments
      const files = JSON.parse(row.files) as string[];
      const activeFiles = this.db.prepare(`
        SELECT files FROM assignments WHERE status IN ('pending', 'assigned', 'implemented') AND id != ?
      `).all(row.id) as { files: string }[];
      const conflicts: string[] = [];
      for (const f of files) {
        for (const a of activeFiles) {
          const af = JSON.parse(a.files) as string[];
          if (af.includes(f)) conflicts.push(f);
        }
      }

      results.push({
        taskId: row.task_id,
        ready: unmetDeps.length === 0 && conflicts.length === 0,
        blockedBy: unmetDeps.length > 0 ? unmetDeps : undefined,
        fileConflicts: conflicts.length > 0 ? conflicts : undefined,
      });
    }

    return results;
  }

  summary(): { total: number; byStatus: Record<TaskStatus, number>; byAgent: Record<string, number> } {
    const rows = this.db.prepare("SELECT status, agent_role FROM assignments").all() as { status: TaskStatus; agent_role: string }[];
    const byStatus: Record<TaskStatus, number> = { pending: 0, assigned: 0, implemented: 0, verified: 0, failed: 0, blocked: 0 };
    const byAgent: Record<string, number> = {};
    for (const r of rows) {
      byStatus[r.status]++;
      byAgent[r.agent_role] = (byAgent[r.agent_role] ?? 0) + 1;
    }
    return { total: rows.length, byStatus, byAgent };
  }

  report(): VerificationCoverage[] {
    // Get all tasks with both specialist and tester assignments
    const rows = this.db.prepare(`
      SELECT task_id, agent_role, status, evidence
      FROM assignments
      ORDER BY task_id, agent_role
    `).all() as { task_id: string; agent_role: string; status: TaskStatus; evidence: string }[];

    const byTask = new Map<string, { specialist?: typeof rows[0]; tester?: typeof rows[0] }>();
    for (const r of rows) {
      if (!byTask.has(r.task_id)) byTask.set(r.task_id, {});
      const entry = byTask.get(r.task_id)!;
      if (r.agent_role === "tester") entry.tester = r;
      else entry.specialist = r;
    }

    const coverage: VerificationCoverage[] = [];
    for (const [taskId, { specialist, tester }] of byTask) {
      const specStatus = specialist?.status ?? "pending";
      const testStatus = tester?.status ?? "pending";
      const hasEvidence = !!(specialist?.evidence?.trim() || tester?.evidence?.trim());

      let verdict: VerificationCoverage["verdict"] = "PENDING";
      if (specStatus === "verified" && testStatus === "verified") verdict = "VERIFIED";
      else if (testStatus === "verified" && !hasEvidence) verdict = "PASS_NO_EVIDENCE";
      else if (testStatus === "failed") verdict = "FAILED";

      coverage.push({ taskId, specialistStatus: specStatus, testerStatus: testStatus, hasEvidence, verdict });
    }
    return coverage;
  }

  private rowToAssignment(row: AssignmentRow): Assignment {
    return {
      id: row.id,
      taskId: row.task_id,
      agentRole: row.agent_role as any,
      description: row.description,
      command: row.command,
      owner: row.owner,
      dependsOn: JSON.parse(row.depends_on),
      files: JSON.parse(row.files),
      status: row.status,
      attempt: row.attempt,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      evidence: row.evidence,
      note: row.note,
      verificationRef: row.verification_ref,
    };
  }

  close(): void {
    this.db.close();
  }
}
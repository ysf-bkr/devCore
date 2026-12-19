-- DevCore Tracker Database Schema
-- SQLite with WAL mode for concurrent access

PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;
PRAGMA foreign_keys = ON;

-- Assignments table: tracks every agent assignment for a task
CREATE TABLE IF NOT EXISTS assignments (
    id              TEXT PRIMARY KEY,           -- UUID
    task_id         TEXT NOT NULL,              -- TASK-N
    agent_role      TEXT NOT NULL,              -- orchestrator|backend|frontend|database|mobile|security|tester
    description     TEXT NOT NULL,
    command         TEXT NOT NULL,              -- verification command
    owner           TEXT NOT NULL DEFAULT 'DevCore',
    depends_on      TEXT NOT NULL DEFAULT '[]', -- JSON array of task IDs
    files           TEXT NOT NULL DEFAULT '[]', -- JSON array of file patterns
    status          TEXT NOT NULL DEFAULT 'pending', -- pending|assigned|implemented|verified|failed|blocked
    attempt         INTEGER NOT NULL DEFAULT 1,
    created_at      TEXT NOT NULL,              -- ISO 8601
    updated_at      TEXT NOT NULL,              -- ISO 8601
    evidence        TEXT NOT NULL DEFAULT '',   -- captured stdout/stderr/exit code
    note            TEXT NOT NULL DEFAULT '',   -- human note
    verification_ref TEXT NOT NULL DEFAULT ''   -- link to tester assignment
);

CREATE INDEX IF NOT EXISTS idx_assignments_task_agent ON assignments(task_id, agent_role);
CREATE INDEX IF NOT EXISTS idx_assignments_status ON assignments(status);
CREATE INDEX IF NOT EXISTS idx_assignments_owner ON assignments(owner);
CREATE INDEX IF NOT EXISTS idx_assignments_task ON assignments(task_id);

-- Events table: immutable audit log of all state changes
CREATE TABLE IF NOT EXISTS events (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    assignment_id   TEXT NOT NULL,
    event_type      TEXT NOT NULL,              -- created|assigned|started|finished|retried|heartbeat|propagated
    old_status      TEXT,
    new_status      TEXT,
    actor           TEXT NOT NULL DEFAULT '',   -- who/what triggered (DevCore|Tester|Specialist|User)
    payload         TEXT NOT NULL DEFAULT '{}', -- JSON details
    created_at      TEXT NOT NULL               -- ISO 8601
);

CREATE INDEX IF NOT EXISTS idx_events_assignment ON events(assignment_id);
CREATE INDEX IF NOT EXISTS idx_events_type ON events(event_type);

-- Evidence table: stores full command output for each finish
CREATE TABLE IF NOT EXISTS evidence (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    assignment_id   TEXT NOT NULL,
    task_id         TEXT NOT NULL,
    agent_role      TEXT NOT NULL,
    command         TEXT NOT NULL,
    exit_code       INTEGER NOT NULL,
    stdout          TEXT NOT NULL,
    stderr          TEXT NOT NULL,
    result          TEXT NOT NULL,              -- PASS|FAIL
    timestamp       TEXT NOT NULL               -- ISO 8601
);

CREATE INDEX IF NOT EXISTS idx_evidence_assignment ON evidence(assignment_id);
CREATE INDEX IF NOT EXISTS idx_evidence_task ON evidence(task_id);
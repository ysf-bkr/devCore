-- Migration 001: Initial DevCore Tracker Schema
-- Applied automatically by tracker on first init

PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS assignments (
    id              TEXT PRIMARY KEY,
    task_id         TEXT NOT NULL,
    agent_role      TEXT NOT NULL,
    description     TEXT NOT NULL,
    command         TEXT NOT NULL,
    owner           TEXT NOT NULL DEFAULT 'DevCore',
    depends_on      TEXT NOT NULL DEFAULT '[]',
    files           TEXT NOT NULL DEFAULT '[]',
    status          TEXT NOT NULL DEFAULT 'pending',
    attempt         INTEGER NOT NULL DEFAULT 1,
    created_at      TEXT NOT NULL,
    updated_at      TEXT NOT NULL,
    evidence        TEXT NOT NULL DEFAULT '',
    note            TEXT NOT NULL DEFAULT '',
    verification_ref TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_assignments_task_agent ON assignments(task_id, agent_role);
CREATE INDEX IF NOT EXISTS idx_assignments_status ON assignments(status);
CREATE INDEX IF NOT EXISTS idx_assignments_owner ON assignments(owner);
CREATE INDEX IF NOT EXISTS idx_assignments_task ON assignments(task_id);

CREATE TABLE IF NOT EXISTS events (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    assignment_id   TEXT NOT NULL,
    event_type      TEXT NOT NULL,
    old_status      TEXT,
    new_status      TEXT,
    actor           TEXT NOT NULL DEFAULT '',
    payload         TEXT NOT NULL DEFAULT '{}',
    created_at      TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_events_assignment ON events(assignment_id);
CREATE INDEX IF NOT EXISTS idx_events_type ON events(event_type);

CREATE TABLE IF NOT EXISTS evidence (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    assignment_id   TEXT NOT NULL,
    task_id         TEXT NOT NULL,
    agent_role      TEXT NOT NULL,
    command         TEXT NOT NULL,
    exit_code       INTEGER NOT NULL,
    stdout          TEXT NOT NULL,
    stderr          TEXT NOT NULL,
    result          TEXT NOT NULL,
    timestamp       TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_evidence_assignment ON evidence(assignment_id);
CREATE INDEX IF NOT EXISTS idx_evidence_task ON evidence(task_id);

-- Migration tracking
CREATE TABLE IF NOT EXISTS migrations (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    name            TEXT NOT NULL UNIQUE,
    applied_at      TEXT NOT NULL
);

INSERT OR IGNORE INTO migrations (name, applied_at) VALUES ('001_initial_schema', datetime('now'));
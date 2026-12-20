# database/ — Planned schema (NOT wired)

> **Status: NOT wired.** The live tracker schema is defined inline in
> `scripts/track.mts` (`db()` — the `CREATE TABLE IF NOT EXISTS assignments /
> events` statements). Nothing in the shipped product reads or migrates the SQL
> files in this directory; installers copy them into `.devcore/database/` as
> reference material only.

The SQL files here describe the **planned** relational layout
(`database/schema.sql`, `database/migrations/001_initial_schema.sql`). They
were drafted before the tracker was implemented and **diverge from the live
schema on purpose**: the live tables use `task_ref`/`agent`/`attempt`/
`lease_until`/`files` columns, the status set `assigned | running |
implemented | PASS | FAIL`, and evidence as an assignments column with an
append-only `events` table — not the UUID/`task_id`/`agent_role` layout here.

## Anti-drift rule

Do not edit these SQL files to "match" the code, and do not edit `track.mts`
to match these files — unless you are actually wiring the migration path
(ROADMAP, database phase). Until then:

- treat `scripts/track.mts` as the single source of truth for the schema;
- treat this directory as design documentation only;
- if you change the live schema in `track.mts`, note the divergence here in
  the same commit.

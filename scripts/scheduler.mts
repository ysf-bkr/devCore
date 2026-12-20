#!/usr/bin/env node
/**
 * DevCore scheduler — "Dependency Resolver & Scheduler".
 * Deterministic, zero dependencies, Node type-stripping (.mts). NOT an AI agent:
 * a rule engine the orchestrator uses to turn a validated plan into execution
 * batches.
 *
 * Reads tasks/PLAN.md (the same ```plan JSON block plan-check.mts validates) and
 * computes an execution schedule:
 *   - a task runs only after every one of its `dependsOn` is done (topological),
 *   - at most `--max-parallel N` tasks run per batch (default 3, or
 *     DEVCORE_MAX_PARALLEL),
 *   - two tasks that share a target `file` never share a batch (no write clash),
 *   - a task whose dependency can never complete (cycle / unmet dep) is reported,
 *     never scheduled.
 *
 * Exit 0 = schedulable (schedule printed). Exit 1 = not schedulable or bad input.
 *
 * Usage: node .devcore/scripts/scheduler.mts [path/to/PLAN.md] [--max-parallel N]
 */
import { readFileSync } from "node:fs";

interface PlanTask {
  id?: unknown;
  dependsOn?: unknown;
  files?: unknown;
}

function extractPlanBlock(text: string): string | null {
  const m = text.match(/```plan\s*\n([\s\S]*?)```/);
  return m ? m[1] : null;
}

function asStringArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

function main(): void {
  const argv = process.argv.slice(2);
  // Resolve the plan positionally, skipping --max-parallel AND its value —
  // otherwise `--max-parallel 2 plan.md` tries to read a file named "2".
  let file: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--max-parallel") { i++; continue; }
    if (!argv[i].startsWith("--")) { file = argv[i]; break; }
  }
  file = file ?? "tasks/PLAN.md";

  let maxParallel = parseInt(process.env.DEVCORE_MAX_PARALLEL || "3", 10);
  const mpIdx = argv.indexOf("--max-parallel");
  if (mpIdx !== -1 && argv[mpIdx + 1] !== undefined) {
    maxParallel = parseInt(argv[mpIdx + 1], 10);
  }
  if (!Number.isFinite(maxParallel) || maxParallel < 1) maxParallel = 3;

  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    console.log(`SCHEDULE: FAIL\n  - cannot read plan file: ${file}`);
    process.exit(1);
  }

  const block = extractPlanBlock(text);
  if (block === null) {
    console.log(`SCHEDULE: FAIL\n  - no \`\`\`plan fenced block found in ${file}`);
    process.exit(1);
  }

  let plan: { tasks?: unknown };
  try {
    plan = JSON.parse(block);
  } catch (e) {
    console.log(`SCHEDULE: FAIL\n  - plan block is not valid JSON: ${(e as Error).message}`);
    process.exit(1);
  }

  if (!Array.isArray(plan.tasks) || plan.tasks.length === 0) {
    console.log("SCHEDULE: FAIL\n  - `tasks` must be a non-empty array");
    process.exit(1);
  }

  const tasks = (plan.tasks as PlanTask[]).map((t, i) => ({
    id: typeof t.id === "string" && t.id ? t.id : `task[${i}]`,
    dependsOn: asStringArray(t.dependsOn),
    files: asStringArray(t.files),
  }));
  const idSet = new Set(tasks.map((t) => t.id));

  // Greedy topological batching.
  const placed = new Set<string>();          // tasks already assigned to a batch
  const batches: string[][] = [];
  let guard = 0;

  while (placed.size < tasks.length) {
    if (++guard > tasks.length + 1) {
      console.log("SCHEDULE: FAIL\n  - scheduling did not converge (dependency cycle?)");
      process.exit(1);
    }
    // Eligible: not yet placed, and every dependency already completed.
    const eligible = tasks.filter(
      (t) => !placed.has(t.id) && t.dependsOn.every((d) => idSet.has(d) && placed.has(d))
    );
    if (eligible.length === 0) {
      const stuck = tasks.filter((t) => !placed.has(t.id)).map((t) => t.id);
      console.log(
        `SCHEDULE: FAIL\n  - cannot schedule; unmet dependency or cycle among: ${stuck.join(", ")}`
      );
      process.exit(1);
    }

    const batch: string[] = [];
    const batchFiles = new Set<string>();
    for (const t of eligible) {
      if (batch.length >= maxParallel) break;
      if (t.files.some((f) => batchFiles.has(f))) continue; // would clash in this batch
      batch.push(t.id);
      for (const f of t.files) batchFiles.add(f);
    }

    batches.push(batch);
    for (const id of batch) placed.add(id);
  }

  console.log(`SCHEDULE  max-parallel=${maxParallel}  tasks=${tasks.length}`);
  batches.forEach((batch, i) => {
    const parallel = batch.length > 1 ? " (parallel)" : "";
    console.log(`Batch ${i + 1}${parallel}: ${batch.join(", ")}`);
  });
  process.exit(0);
}

main();

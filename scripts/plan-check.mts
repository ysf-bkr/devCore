#!/usr/bin/env node
/**
 * DevCore plan validator — Phase 2 "Automatic Task Planner" gate.
 * Deterministic, zero dependencies, Node type-stripping (.mts).
 *
 * Reads a tasks/PLAN.md, extracts the embedded ```plan JSON block, and validates
 * it against the plan contract. This is a HARD GATE: exit 0 means the plan is
 * valid and its tasks may be assigned; exit 1 means invalid — the orchestrator
 * must fix the plan, never bypass the gate.
 *
 * Hard rules (any violation => FAIL):
 *   1. A ```plan fenced block exists and contains valid JSON.
 *   2. `tasks` is a non-empty array.
 *   3. Every task id matches /^TASK-\d+$/ and ids are unique.
 *   4. Every task has a non-empty `criteria` list.
 *   5. Every task has a non-empty `command` (verification command).
 *   6. Every task `specialist` is one of the implementation specialists.
 *   7. Every `dependsOn` entry references an existing task id.
 *   8. Dependencies form a DAG (no cycles).
 *   9. No two tasks share a target file unless one depends on the other
 *      (directly or transitively) — i.e. independent tasks never clash.
 *
 * Soft rules (warnings, do not fail): tasks without `files`, duplicate criteria
 * across tasks (possible merge), empty `request`.
 *
 * Usage: node .devcore/scripts/plan-check.mts [path/to/PLAN.md]
 *        (default: tasks/PLAN.md)
 */
import { readFileSync } from "node:fs";

const VALID_SPECIALISTS = new Set(["Backend", "Frontend", "Database", "Mobile", "Security", "Tester"]);
const ID_RE = /^TASK-\d+$/;

interface PlanTask {
  id?: unknown;
  title?: unknown;
  criteria?: unknown;
  specialist?: unknown;
  files?: unknown;
  command?: unknown;
  dependsOn?: unknown;
  test?: unknown;
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0;
}

function asStringArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

function extractPlanBlock(text: string): string | null {
  const m = text.match(/```plan\s*\n([\s\S]*?)```/);
  return m ? m[1] : null;
}

// Reachability over the dependsOn graph: can we get from `from` to `to`?
function reaches(from: string, to: string, deps: Map<string, string[]>): boolean {
  const seen = new Set<string>();
  const stack = [from];
  while (stack.length) {
    const cur = stack.pop() as string;
    if (cur === to) return true;
    if (seen.has(cur)) continue;
    seen.add(cur);
    for (const next of deps.get(cur) ?? []) stack.push(next);
  }
  return false;
}

// DFS cycle detection; returns the first cycle as a list of ids, or null.
function findCycle(ids: string[], deps: Map<string, string[]>): string[] | null {
  const state = new Map<string, number>(); // 0=unvisited, 1=in-stack, 2=done
  const path: string[] = [];
  let cycle: string[] | null = null;
  const dfs = (id: string): boolean => {
    state.set(id, 1);
    path.push(id);
    for (const next of deps.get(id) ?? []) {
      if (cycle) return true;
      const st = state.get(next) ?? 0;
      if (st === 1) {
        cycle = [...path.slice(path.indexOf(next)), next];
        return true;
      }
      if (st === 0 && dfs(next)) return true;
    }
    path.pop();
    state.set(id, 2);
    return false;
  };
  for (const id of ids) {
    if ((state.get(id) ?? 0) === 0 && dfs(id)) break;
  }
  return cycle;
}

function main(): void {
  const file = process.argv[2] ?? "tasks/PLAN.md";
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    console.log(`PLAN: FAIL\n  - cannot read plan file: ${file}`);
    process.exit(1);
  }

  const block = extractPlanBlock(text);
  if (block === null) {
    console.log(`PLAN: FAIL\n  - no \`\`\`plan fenced block found in ${file}`);
    process.exit(1);
  }

  let plan: { request?: unknown; tasks?: unknown };
  try {
    plan = JSON.parse(block);
  } catch (e) {
    console.log(`PLAN: FAIL\n  - plan block is not valid JSON: ${(e as Error).message}`);
    process.exit(1);
  }

  const errors: string[] = [];
  const warnings: string[] = [];

  if (!Array.isArray(plan.tasks) || plan.tasks.length === 0) {
    console.log("PLAN: FAIL\n  - `tasks` must be a non-empty array");
    process.exit(1);
  }
  const tasks = plan.tasks as PlanTask[];
  if (!isNonEmptyString(plan.request)) warnings.push("empty `request`");

  // ids
  const ids: string[] = [];
  const seenIds = new Set<string>();
  tasks.forEach((t, i) => {
    const id = t.id;
    if (!isNonEmptyString(id) || !ID_RE.test(id)) {
      errors.push(`task[${i}]: id must match TASK-<n>, got ${JSON.stringify(id)}`);
      return;
    }
    if (seenIds.has(id)) {
      errors.push(`task[${i}]: duplicate id ${id}`);
      return;
    }
    seenIds.add(id);
    ids.push(id);
  });

  // per-task field rules
  const deps = new Map<string, string[]>();
  const fileOwner = new Map<string, string[]>(); // file -> task ids
  tasks.forEach((t, i) => {
    const id = isNonEmptyString(t.id) ? t.id : `task[${i}]`;

    const criteria = asStringArray(t.criteria).filter((c) => c.trim().length > 0);
    if (criteria.length === 0) errors.push(`${id}: needs a non-empty \`criteria\` list`);

    if (!isNonEmptyString(t.command)) errors.push(`${id}: needs a non-empty \`command\``);

    if (!isNonEmptyString(t.specialist) || !VALID_SPECIALISTS.has(t.specialist)) {
      errors.push(`${id}: specialist must be one of {${[...VALID_SPECIALISTS].join(", ")}}`);
    }

    const depList = asStringArray(t.dependsOn);
    for (const d of depList) {
      if (!seenIds.has(d) && !ids.includes(d)) errors.push(`${id}: dependsOn unknown task ${d}`);
    }
    deps.set(id, depList);

    const files = asStringArray(t.files);
    if (files.length === 0) warnings.push(`${id}: no \`files\` (cannot conflict-check)`);
    for (const f of files) {
      if (!fileOwner.has(f)) fileOwner.set(f, []);
      fileOwner.get(f)!.push(id);
    }
  });

  // DAG: no cycles
  const cycle = findCycle(ids, deps);
  if (cycle) errors.push(`dependency cycle: ${cycle.join(" -> ")}`);

  // file conflicts between independent tasks
  for (const [file, owners] of fileOwner) {
    if (owners.length < 2) continue;
    for (let a = 0; a < owners.length; a++) {
      for (let b = a + 1; b < owners.length; b++) {
        const x = owners[a];
        const y = owners[b];
        const ordered = reaches(x, y, deps) || reaches(y, x, deps);
        if (!ordered) {
          errors.push(`file conflict: ${x} and ${y} both target \`${file}\` but neither depends on the other`);
        }
      }
    }
  }

  // soft: duplicate criteria across tasks (possible merge)
  const critCount = new Map<string, number>();
  for (const t of tasks) {
    for (const c of asStringArray(t.criteria)) {
      const key = c.trim().toLowerCase();
      critCount.set(key, (critCount.get(key) ?? 0) + 1);
    }
  }
  for (const [c, n] of critCount) if (n > 1) warnings.push(`duplicate criterion across tasks: "${c.slice(0, 60)}"`);

  if (errors.length) {
    console.log(`PLAN: FAIL (${errors.length} error${errors.length > 1 ? "s" : ""})`);
    for (const e of errors) console.log(`  - ${e}`);
    for (const w of warnings) console.log(`  ~ warn: ${w}`);
    process.exit(1);
  }

  console.log(`PLAN: PASS (${tasks.length} task${tasks.length > 1 ? "s" : ""})`);
  for (const w of warnings) console.log(`  ~ warn: ${w}`);
  process.exit(0);
}

main();

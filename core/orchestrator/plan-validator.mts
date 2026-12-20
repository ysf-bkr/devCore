/**
 * DevCore Plan Validator — prototype counterpart of scripts/plan-check.mts.
 *
 * The live hard gate is `scripts/plan-check.mts` (validates the fenced ```plan
 * block in tasks/PLAN.md). This module applies the same rules to the in-memory
 * `Plan` contract so `core/orchestrator` imports resolve and the prototype can
 * be built; it is NOT wired into the live pipeline (see core/README.md).
 */
import type { Plan, Task } from "../runtime/types.mts";

const VALID_SPECIALISTS = ["backend", "frontend", "database", "mobile", "security", "tester"];
const ID_RE = /^TASK-\d+$/;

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

export async function validatePlan(plan: Plan): Promise<void> {
  const errors: string[] = [];
  const tasks: Task[] = Array.isArray(plan.tasks) ? plan.tasks : [];

  if (tasks.length === 0) {
    throw new Error("PLAN: FAIL — `tasks` must be a non-empty array");
  }

  const ids: string[] = [];
  const seenIds = new Set<string>();
  tasks.forEach((t, i) => {
    const id = t.id;
    if (typeof id !== "string" || !ID_RE.test(id)) {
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

  const deps = new Map<string, string[]>();
  const fileOwner = new Map<string, string[]>();
  tasks.forEach((t, i) => {
    const id = typeof t.id === "string" ? t.id : `task[${i}]`;

    const criteria = Array.isArray(t.criteria) ? t.criteria.filter((c) => typeof c === "string" && c.trim().length > 0) : [];
    if (criteria.length === 0) errors.push(`${id}: needs a non-empty \`criteria\` list`);

    if (typeof t.command !== "string" || t.command.trim().length === 0) {
      errors.push(`${id}: needs a non-empty \`command\``);
    }

    if (typeof t.specialist !== "string" || !VALID_SPECIALISTS.includes(t.specialist)) {
      errors.push(`${id}: specialist must be one of {${VALID_SPECIALISTS.join(", ")}}`);
    }

    const depList = Array.isArray(t.dependsOn) ? t.dependsOn.filter((d): d is string => typeof d === "string") : [];
    for (const d of depList) {
      if (!seenIds.has(d)) errors.push(`${id}: dependsOn unknown task ${d}`);
    }
    deps.set(id, depList);

    const files = Array.isArray(t.files) ? t.files.filter((f): f is string => typeof f === "string") : [];
    for (const f of files) {
      if (!fileOwner.has(f)) fileOwner.set(f, []);
      fileOwner.get(f)!.push(id);
    }
  });

  const cycle = findCycle(ids, deps);
  if (cycle) errors.push(`dependency cycle: ${cycle.join(" -> ")}`);

  for (const [file, owners] of fileOwner) {
    if (owners.length < 2) continue;
    for (let a = 0; a < owners.length; a++) {
      for (let b = a + 1; b < owners.length; b++) {
        const x = owners[a];
        const y = owners[b];
        if (!(reaches(x, y, deps) || reaches(y, x, deps))) {
          errors.push(`file conflict: ${x} and ${y} both target \`${file}\` but neither depends on the other`);
        }
      }
    }
  }

  if (errors.length) {
    throw new Error(`PLAN: FAIL (${errors.length} error${errors.length > 1 ? "s" : ""})\n  - ${errors.join("\n  - ")}`);
  }
}

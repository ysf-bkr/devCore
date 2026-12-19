/**
 * DevCore Scheduler — dependency-aware task scheduler with parallel batches.
 */
import type { Plan, Task, ScheduleResult, Batch } from "../runtime/types.mts";

export async function schedulePlan(plan: Plan, maxParallel = 3): Promise<ScheduleResult> {
  const tasks = [...plan.tasks];
  const idToTask = new Map(tasks.map((t) => [t.id, t]));
  const inDegree = new Map<string, number>();
  const graph = new Map<string, string[]>();

  for (const t of tasks) {
    inDegree.set(t.id, 0);
    graph.set(t.id, []);
  }

  for (const t of tasks) {
    for (const dep of t.dependsOn) {
      graph.get(dep)!.push(t.id);
      inDegree.set(t.id, (inDegree.get(t.id) ?? 0) + 1);
    }
  }

  // Topological sort
  const topo: string[] = [];
  const queue = tasks.filter((t) => inDegree.get(t.id) === 0).map((t) => t.id);

  while (queue.length > 0) {
    const id = queue.shift()!;
    topo.push(id);
    for (const neighbor of graph.get(id) ?? []) {
      const newDeg = (inDegree.get(neighbor) ?? 0) - 1;
      inDegree.set(neighbor, newDeg);
      if (newDeg === 0) queue.push(neighbor);
    }
  }

  if (topo.length !== tasks.length) {
    throw new Error("Dependency cycle detected");
  }

  // Build batches respecting file conflicts and maxParallel
  const batches: Batch[] = [];
  const remaining = new Set(topo);
  const fileToTask = new Map<string, string>();

  while (remaining.size > 0) {
    const batch: Task[] = [];
    const batchFiles = new Set<string>();

    for (const id of topo) {
      if (!remaining.has(id)) continue;
      if (batch.length >= maxParallel) break;

      const task = idToTask.get(id)!;
      const hasConflict = task.files.some((f) => batchFiles.has(f));
      if (hasConflict) continue;

      const depsMet = task.dependsOn.every((d) => !remaining.has(d));
      if (!depsMet) continue;

      batch.push(task);
      for (const f of task.files) batchFiles.add(f);
      remaining.delete(id);
    }

    if (batch.length === 0) {
      // Deadlock - force next available
      for (const id of topo) {
        if (remaining.has(id)) {
          const task = idToTask.get(id)!;
          batch.push(task);
          for (const f of task.files) batchFiles.add(f);
          remaining.delete(id);
          break;
        }
      }
    }

    batches.push({ tasks: batch, parallel: batch.length > 1 });
  }

  return { batches, topologicalOrder: topo };
}
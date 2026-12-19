/**
 * DevCore Orchestrator — main orchestration loop.
 */
import type { ForgeAgent, AgentRole, Task, Plan, Assignment, ScheduleResult, NextTaskResult } from "../runtime/types.mts";
import { FORGE_AGENTS } from "../runtime/types.mts";
import { validatePlan } from "./plan-validator.mts";
import { routePlan } from "../router/index.mts";
import { schedulePlan } from "../scheduler/index.mts";
import { Tracker } from "../tracker/index.mts";

export interface OrchestratorConfig {
  projectRoot: string;
  forgeCoreDir: string;
  adapterName: string;
  maxParallelAgents: number;
}

export class Orchestrator {
  private tracker: Tracker;
  private config: OrchestratorConfig;

  constructor(config: OrchestratorConfig) {
    this.config = config;
    this.tracker = new Tracker({ dbPath: path.join(config.forgeCoreDir, "tracker.db") });
  }

  async initialize(): Promise<void> {
    await this.tracker.init();
  }

  async runNewProjectMode(): Promise<void> {
    // 1. Ask user questions (via question tool)
    // 2. Create docs/01-project-overview.md ... 08-roadmap.md
    // 3. Write AGENTS.md from template
    // 4. Create tasks/ files from templates
    // 5. Initialize tracker
  }

  async runMainLoop(plan: Plan): Promise<void> {
    // Validate
    await validatePlan(plan);

    // Route check
    const routeResults = await routePlan(plan);
    for (const r of routeResults) {
      if (!r.match && r.severity === "error") {
        throw new Error(`Router mismatch: ${r.taskId} assigned ${r.actualSpecialist}, expected ${r.expectedSpecialist}`);
      }
    }

    // Schedule
    const schedule = await schedulePlan(plan);

    // Execute batches
    for (const batch of schedule.batches) {
      await this.executeBatch(batch);
    }
  }

  private async executeBatch(batch: { tasks: Task[]; parallel: boolean }): Promise<void> {
    if (batch.parallel) {
      // Launch all specialists in parallel
      const promises = batch.tasks.map((task) => this.dispatchTask(task));
      await Promise.all(promises);
    } else {
      for (const task of batch.tasks) {
        await this.dispatchTask(task);
      }
    }
  }

  private async dispatchTask(task: Task): Promise<void> {
    // 1. Assign specialist
    const specAssignment = await this.tracker.assign({
      taskId: task.id,
      agentRole: task.specialist,
      description: task.description,
      command: task.command,
      owner: "DevCore",
      dependsOn: task.dependsOn,
      files: task.files,
    });

    // 2. Assign Tester
    const testerAssignment = await this.tracker.assign({
      taskId: task.id,
      agentRole: "tester",
      description: `verify ${task.id} with real tests`,
      command: task.command,
      owner: "DevCore",
      dependsOn: task.dependsOn,
      files: task.files,
    });

    // 3. Spawn specialist agent (via adapter)
    // await this.adapter.spawnAgent(task.specialist, context);

    // 4. Wait for specialist report
    // const report = await this.adapter.waitForCompletion(handle);

    // 5. Record specialist result
    // await this.tracker.finish(specAssignment.id, report.status === "implemented" ? "implemented" : "failed", report.note);

    // 6. Spawn Tester
    // 7. Wait for Tester result
    // 8. Tracker propagates PASS/FAIL
  }

  async getReadyTasks(): Promise<NextTaskResult[]> {
    return this.tracker.next();
  }

  async getCoverage(): Promise<VerificationCoverage[]> {
    return this.tracker.report();
  }
}

// Import path at top
import path from "node:path";
import type { VerificationCoverage } from "../tracker/index.mts";
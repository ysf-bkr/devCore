/**
 * DevCore Workspace — project isolation via git worktrees.
 */
import { spawnSync } from "node:child_process";
import path from "node:path";

export interface WorktreeInfo {
  path: string;
  branch: string;
  taskId?: string;
}

export async function createWorktree(basePath: string, taskId: string, baseBranch = "main"): Promise<WorktreeInfo> {
  const worktreePath = path.join(basePath, ".devcore", "worktrees", taskId);
  const branch = `devcore/${taskId}`;

  // Create branch from base
  spawnSync("git", ["branch", branch, baseBranch], { cwd: basePath, encoding: "utf8" });

  // Add worktree
  const result = spawnSync("git", ["worktree", "add", worktreePath, branch], { cwd: basePath, encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(`Failed to create worktree: ${result.stderr}`);
  }

  return { path: worktreePath, branch, taskId };
}

export async function removeWorktree(basePath: string, taskId: string, force = false): Promise<void> {
  const worktreePath = path.join(basePath, ".devcore", "worktrees", taskId);
  const branch = `devcore/${taskId}`;

  spawnSync("git", ["worktree", "remove", force ? "--force" : "", worktreePath], { cwd: basePath, encoding: "utf8" });
  spawnSync("git", ["branch", "-D", branch], { cwd: basePath, encoding: "utf8" });
}

export async function listWorktrees(basePath: string): Promise<WorktreeInfo[]> {
  const result = spawnSync("git", ["worktree", "list", "--porcelain"], { cwd: basePath, encoding: "utf8" });
  if (result.status !== 0) return [];

  const worktrees: WorktreeInfo[] = [];
  let current: Partial<WorktreeInfo> = {};

  for (const line of result.stdout.split("\n")) {
    if (line.startsWith("worktree ")) {
      if (current.path) worktrees.push(current as WorktreeInfo);
      current = { path: line.slice(9) };
    } else if (line.startsWith("branch ")) {
      current.branch = line.slice(7);
    } else if (line === "") {
      if (current.path) worktrees.push(current as WorktreeInfo);
      current = {};
    }
  }
  if (current.path) worktrees.push(current as WorktreeInfo);

  return worktrees;
}

export async function runInWorktree(worktreePath: string, cmd: string): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  const result = spawnSync(cmd, { cwd: worktreePath, shell: true, encoding: "utf8", timeout: 120000 });
  return { exitCode: result.status ?? 1, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}
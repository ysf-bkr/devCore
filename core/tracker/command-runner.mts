/**
 * DevCore Command Runner — executes verification commands and captures evidence.
 */
import { spawnSync } from "node:child_process";

const EVIDENCE_MAX = 50000;

export function runCommand(cmd: string, cwd?: string): { exitCode: number; evidence: string } {
  const result = spawnSync(cmd, { cwd: cwd ?? process.cwd(), shell: true, encoding: "utf8", timeout: 120000 });
  const rc = result.status ?? 1;
  let evidence = `$ ${cmd}\nexit=${rc}\n${(result.stdout ?? "").trim()}\n${(result.stderr ?? "").trim()}`;
  if (evidence.length > EVIDENCE_MAX) evidence = evidence.slice(0, EVIDENCE_MAX) + "\n(truncated)";
  return { exitCode: rc, evidence };
}
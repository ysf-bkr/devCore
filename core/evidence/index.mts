/**
 * DevCore Evidence — evidence collection, storage, and verification.
 */
import type { EvidenceRecord, EngineResult, EngineFinding } from "../runtime/types.mts";
import { writeFileSync, readFileSync, mkdirSync, existsSync } from "node:fs";
import path from "node:path";

export interface EvidenceStore {
  root: string;
}

export function createEvidenceStore(root: string): EvidenceStore {
  mkdirSync(path.join(root, "evidence"), { recursive: true });
  return { root };
}

export function saveEvidence(store: EvidenceStore, record: EvidenceRecord): string {
  const file = path.join(store.root, "evidence", `${record.assignmentId}.json`);
  writeFileSync(file, JSON.stringify(record, null, 2));
  return file;
}

export function loadEvidence(store: EvidenceStore, assignmentId: string): EvidenceRecord | null {
  const file = path.join(store.root, "evidence", `${assignmentId}.json`);
  if (!existsSync(file)) return null;
  return JSON.parse(readFileSync(file, "utf8"));
}

export function listEvidence(store: EvidenceStore): EvidenceRecord[] {
  const dir = path.join(store.root, "evidence");
  if (!existsSync(dir)) return [];
  const files = require("node:fs").readdirSync(dir).filter((f: string) => f.endsWith(".json"));
  return files.map((f: string) => JSON.parse(readFileSync(path.join(dir, f), "utf8")));
}

/**
 * Engine result helpers
 */
export function hasErrors(result: EngineResult): boolean {
  return result.findings.some((f) => f.level === "error");
}

export function errorCount(result: EngineResult): number {
  return result.findings.filter((f) => f.level === "error").length;
}

export function warningCount(result: EngineResult): number {
  return result.findings.filter((f) => f.level === "warning").length;
}

export function formatEngineResult(result: EngineResult): string {
  const lines = [
    `${result.engine} v${result.version}: ${result.checks.length} checks, ${result.findings.length} findings`,
    `Target: ${result.target}`,
    `Task: ${result.taskId ?? "N/A"}`,
    `Generated: ${result.generatedAt}`,
    "",
  ];
  for (const f of result.findings) {
    lines.push(`  [${f.level.toUpperCase()}] ${f.rule} ${f.where}: ${f.message}`);
  }
  return lines.join("\n");
}
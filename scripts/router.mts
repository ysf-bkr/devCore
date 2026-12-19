#!/usr/bin/env node
/**
 * DevCore agent router — Phase 3 "Automatic Agent Router".
 * Deterministic, zero dependencies, Node type-stripping (.mts). NOT an AI agent:
 * it validates the specialist the planner proposed for each task using rule-based
 * file/keyword signals, and logs the reasoning.
 *
 * The planner (AI) proposes a `specialist` per task; `plan-check.mts` already
 * rejects invalid specialists. This module adds the *appropriateness* check: does
 * the proposed specialist match what the task's files/keywords indicate?
 *
 * Domain signals (from `files`):
 *   database  *.prisma, migrations/, schema, seed
 *   mobile    apps/mobile/, *.native, ios/, android/, app.json
 *   frontend  apps/frontend/, *.tsx, *.jsx, components/, pages/, *.css
 *   backend   apps/backend/, server/, *.service/*.controller/*.repository, routes/
 * Security is keyword-based (criteria/command): auth/token/password/jwt/owasp.
 * Tester verifies any domain, so it always passes.
 *
 * Default mode is advisory: mismatches are printed as warnings and it exits 0.
 * `--strict` turns a clear mismatch into a failure (exit 1).
 *
 * Usage: node .devcore/scripts/router.mts [path/to/PLAN.md] [--strict]
 */
import { readFileSync } from "node:fs";

type Domain = "database" | "mobile" | "frontend" | "backend" | "security";

const DOMAIN_FILE_RULES: { domain: Domain; re: RegExp }[] = [
  { domain: "database", re: /\.prisma$|migrations?\/|schema|seed/i },
  { domain: "mobile", re: /apps\/mobile|\.native$|^ios\/|^android\/|app\.json$/i },
  { domain: "frontend", re: /apps\/frontend|\.tsx$|\.jsx$|components?\/|pages?\/|\.css$|styles?\/|\bui\b/i },
  { domain: "backend", re: /apps\/backend|server\/|\.service$|\.controller$|\.repository$|routes?\/|middleware|api\//i },
];

const SECURITY_KEYWORDS = /\b(auth|authentication|authori[sz]ation|token|jwt|password|secret|owasp|login|session|csp|rate.?limit)\b/i;

const SPECIALIST_DOMAIN: Record<string, Domain | "tester"> = {
  Backend: "backend",
  Frontend: "frontend",
  Database: "database",
  Mobile: "mobile",
  Security: "security",
  Tester: "tester",
};

function extractPlanBlock(text: string): string | null {
  const m = text.match(/```plan\s*\n([\s\S]*?)```/);
  return m ? m[1] : null;
}
function asStringArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

function domainsFromFiles(files: string[]): Set<Domain> {
  const out = new Set<Domain>();
  for (const f of files) {
    for (const { domain, re } of DOMAIN_FILE_RULES) if (re.test(f)) out.add(domain);
  }
  return out;
}

function main(): void {
  const argv = process.argv.slice(2);
  const strict = argv.includes("--strict");
  const file = argv.find((a) => !a.startsWith("--")) ?? "tasks/PLAN.md";

  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    console.log(`ROUTE: FAIL\n  - cannot read plan file: ${file}`);
    process.exit(1);
  }
  const block = extractPlanBlock(text);
  if (block === null) {
    console.log(`ROUTE: FAIL\n  - no \`\`\`plan fenced block found in ${file}`);
    process.exit(1);
  }
  let plan: { tasks?: unknown };
  try {
    plan = JSON.parse(block);
  } catch (e) {
    console.log(`ROUTE: FAIL\n  - plan block is not valid JSON: ${(e as Error).message}`);
    process.exit(1);
  }
  if (!Array.isArray(plan.tasks) || plan.tasks.length === 0) {
    console.log("ROUTE: FAIL\n  - `tasks` must be a non-empty array");
    process.exit(1);
  }

  const tasks = plan.tasks as { id?: unknown; specialist?: unknown; files?: unknown; criteria?: unknown; command?: unknown }[];
  const warnings: string[] = [];
  const errors: string[] = [];

  for (const [i, t] of tasks.entries()) {
    const id = typeof t.id === "string" && t.id ? t.id : `task[${i}]`;
    const specialist = typeof t.specialist === "string" ? t.specialist : "";
    const files = asStringArray(t.files);
    const text2 = `${asStringArray(t.criteria).join(" ")} ${typeof t.command === "string" ? t.command : ""}`;

    const fileDomains = domainsFromFiles(files);
    const keywordSecurity = SECURITY_KEYWORDS.test(text2);

    if (specialist === "Tester") {
      console.log(`  ${id}: Tester — verifies any domain (ok)`);
      continue;
    }
    const dom = SPECIALIST_DOMAIN[specialist];
    if (!dom) {
      errors.push(`${id}: unknown specialist "${specialist}"`);
      continue;
    }

    // Security is judged by keywords, not file layout.
    if (dom === "security") {
      if (keywordSecurity) console.log(`  ${id}: Security — keyword match (ok)`);
      else warnings.push(`${id}: Security proposed but no auth/security keyword found`);
      continue;
    }

    if (fileDomains.size === 0) {
      console.log(`  ${id}: ${specialist} — no file signal, cannot judge (ok)`);
      continue;
    }
    if (fileDomains.has(dom)) {
      console.log(`  ${id}: ${specialist} — matches file domains {${[...fileDomains].join(", ")}} (ok)`);
    } else {
      const msg = `${id}: ${specialist} proposed but files indicate {${[...fileDomains].join(", ")}}`;
      (strict ? errors : warnings).push(msg);
      console.log(`  ${id}: ${strict ? "MISMATCH" : "warn"} — ${msg}`);
    }
  }

  if (errors.length) {
    console.log(`ROUTE: FAIL (${errors.length} error${errors.length > 1 ? "s" : ""})`);
    for (const e of errors) console.log(`  - ${e}`);
    process.exit(1);
  }
  console.log(`ROUTE: ${warnings.length ? `PASS with ${warnings.length} warning(s)` : "PASS"} (${tasks.length} task${tasks.length > 1 ? "s" : ""})`);
  for (const w of warnings) console.log(`  ~ ${w}`);
  process.exit(0);
}

main();

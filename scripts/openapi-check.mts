#!/usr/bin/env node
/**
 * DevCore OpenAPI/Swagger validation engine — deterministic, no AI, no shell.
 * Reads a Swagger/OpenAPI document (JSON or YAML) and runs eight checks
 * (seven by default; the response check runs only with --response).
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

async function loadYaml(): Promise<{ parse: (s: string) => unknown }> {
  for (const spec of ["yaml", "../vendor/yaml/index.js", "../vendor/yaml/dist/index.js"]) {
    try {
      const m = await import(spec.includes("/") ? pathToFileURL(path.resolve(import.meta.dirname ?? ".", spec)).href : spec);
      const parse = (m.parse ?? m.default?.parse) as ((s: string) => unknown) | undefined;
      if (parse) return { parse };
    } catch { /* try next */ }
  }
  throw new Error("YAML parser unavailable — install `yaml` or vendor/yaml/dist");
}

type Finding = { rule: string; level: "error" | "warning" | "info"; where: string; message: string };
type Result = {
  spec: string; version: string; checks: string[];
  endpoints: number; findings: Finding[]; tests: string[];
  task?: string; generated_at: string;
};

function walkRefs(node: unknown, at: string, refs: { from: string; target: string }[]): void {
  if (Array.isArray(node)) { node.forEach((v, i) => walkRefs(v, `${at}[${i}]`, refs)); return; }
  if (!node || typeof node !== "object") return;
  const o = node as Record<string, unknown>;
  if (typeof o.$ref === "string") refs.push({ from: at, target: o.$ref });
  for (const [k, v] of Object.entries(o)) walkRefs(v, `${at}.${k}`, refs);
}

function resolvePointer(doc: unknown, target: string): boolean {
  if (!target.startsWith("#/")) return false;
  let cur: unknown = doc;
  for (const raw of target.slice(2).split("/")) {
    const key = raw.replace(/~1/g, "/").replace(/~0/g, "~");
    if (!cur || typeof cur !== "object" || !(key in (cur as Record<string, unknown>))) return false;
    cur = (cur as Record<string, unknown>)[key];
  }
  return true;
}

function generateTests(op: Record<string, unknown>, method: string, p: string): string[] {
  const out: string[] = [];
  const params = (op.parameters ?? []) as { name?: string; required?: boolean; schema?: { type?: string } }[];
  for (const param of params) {
    if (!param.name) continue;
    if (param.required) out.push(`${method.toUpperCase()} ${p}: omit required parameter '${param.name}' -> expect 400`);
    if (param.schema?.type === "integer" || param.schema?.type === "number")
      out.push(`${method.toUpperCase()} ${p}: send non-numeric '${param.name}' -> expect 400`);
    out.push(`${method.toUpperCase()} ${p}: boundary value for '${param.name}' -> expect 2xx or documented error`);
  }
  const body = op.requestBody as { required?: boolean } | undefined;
  if (body?.required) out.push(`${method.toUpperCase()} ${p}: empty request body -> expect 400`);
  const responses = op.responses as Record<string, unknown> | undefined;
  if (!responses || (!("200" in responses) && !("201" in responses)))
    out.push(`${method.toUpperCase()} ${p}: happy-path response not declared -> add 200/201`);
  return out;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  // Resolve the spec positionally, skipping known flags AND their values —
  // otherwise `--json out.json --task TASK-1` makes "out.json"/"TASK-1" the spec.
  const FLAG_WITH_VALUE = new Set(["--json", "--task", "--response", "--status"]);
  let specPath: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    if (FLAG_WITH_VALUE.has(argv[i])) { i++; continue; }
    if (!argv[i].startsWith("--")) { specPath = argv[i]; break; }
  }
  if (!specPath) { console.error("Usage: openapi-check.mts <spec> [--json out.json] [--task TASK-N] [--response file.json --status code]"); process.exit(1); }
  const taskIdx = argv.indexOf("--task"), task = taskIdx !== -1 ? argv[taskIdx + 1] : undefined;
  const jsonIdx = argv.indexOf("--json"), outPath = jsonIdx !== -1 ? argv[jsonIdx + 1] : undefined;
  const respIdx = argv.indexOf("--response"), respFile = respIdx !== -1 ? argv[respIdx + 1] : undefined;
  const statusIdx = argv.indexOf("--status"), status = statusIdx !== -1 ? argv[statusIdx + 1] : undefined;

  let raw: string;
  try { raw = readFileSync(specPath, "utf8"); } catch (e) { console.error(`cannot read ${specPath}: ${(e as Error).message}`); process.exit(1); }

  let doc: Record<string, unknown>;
  try {
    const parsed = /^\s*[{[]/.test(raw) ? JSON.parse(raw) : (await loadYaml()).parse(raw);
    doc = parsed as Record<string, unknown>;
    if (!doc || typeof doc !== "object" || Array.isArray(doc)) throw new Error("not an object");
  } catch (e) { console.error(`parse failed: ${(e as Error).message}`); process.exit(1); }

  const findings: Finding[] = [];
  const checks = ["parse"];
  const version = String(doc.openapi ?? doc.swagger ?? "unknown");

  // 2. schema
  checks.push("schema");
  if (!doc.openapi && !doc.swagger) findings.push({ rule: "schema", level: "error", where: "$", message: "neither openapi nor swagger version declared" });
  if (doc.openapi && !/^3\.[01]\./.test(String(doc.openapi)))
    findings.push({ rule: "schema", level: "error", where: "$.openapi", message: `unsupported OpenAPI version '${doc.openapi}' (expected 3.0.x or 3.1.x)` });
  if (!doc.info || typeof doc.info !== "object") findings.push({ rule: "schema", level: "error", where: "$.info", message: "missing info object" });
  else {
    const info = doc.info as Record<string, unknown>;
    for (const k of ["title", "version"]) if (!info[k]) findings.push({ rule: "schema", level: "error", where: `$.info.${k}`, message: "missing required field" });
  }
  if (!doc.paths || typeof doc.paths !== "object") findings.push({ rule: "schema", level: "error", where: "$.paths", message: "missing paths object" });

  const paths = (doc.paths ?? {}) as Record<string, Record<string, unknown>>;
  let endpoints = 0;
  const tests: string[] = [];

  // 3. endpoints, 4. security, 6. tests
  checks.push("endpoints", "security", "tests");
  const methods = new Set(["get", "post", "put", "patch", "delete", "head", "options", "trace"]);
  for (const [p, item] of Object.entries(paths)) {
    if (!p.startsWith("/")) { findings.push({ rule: "endpoints", level: "error", where: `$.paths.${p}`, message: "path must start with '/'" }); continue; }
    for (const [method, opRaw] of Object.entries(item)) {
      if (!methods.has(method.toLowerCase()) || !opRaw || typeof opRaw !== "object") continue;
      endpoints++;
      const op = opRaw as Record<string, unknown>;
      if (!op.responses || Object.keys(op.responses as object).length === 0)
        findings.push({ rule: "endpoints", level: "error", where: `$.paths.${p}.${method}.responses`, message: "no responses declared" });
      else {
        for (const code of Object.keys(op.responses as object))
          if (!/^[1-5][0-9][0-9]$|^default$/.test(code))
            findings.push({ rule: "endpoints", level: "warning", where: `$.paths.${p}.${method}.responses.${code}`, message: "non-standard response code" });
      }
      if (["post", "put", "patch"].includes(method.toLowerCase()) && !op.requestBody)
        findings.push({ rule: "endpoints", level: "warning", where: `$.paths.${p}.${method}.requestBody`, message: "write operation without requestBody" });
      const params = (op.parameters ?? []) as { name?: string; in?: string }[];
      for (const param of params) {
        if (!param.name) findings.push({ rule: "endpoints", level: "error", where: `$.paths.${p}.${method}.parameters`, message: "parameter without name" });
        if (!param.in) findings.push({ rule: "endpoints", level: "error", where: `$.paths.${p}.${method}.parameters`, message: "parameter without 'in'" });
      }
      const security = op.security ?? doc.security;
      if (!security || (Array.isArray(security) && security.length === 0))
        findings.push({ rule: "security", level: "warning", where: `$.paths.${p}.${method}.security`, message: "no security requirement declared" });
      tests.push(...generateTests(op, method, p));
    }
  }
  const components = doc.components as Record<string, unknown> | undefined;
  const schemes = components?.securitySchemes ?? doc.securityDefinitions; // Swagger 2.0 name
  if (!schemes || Object.keys(schemes as object).length === 0)
    findings.push({ rule: "security", level: "warning", where: "$.components.securitySchemes", message: "no security schemes defined" });

  // 5. references
  checks.push("references");
  const refs: { from: string; target: string }[] = [];
  walkRefs(doc, "$", refs);
  for (const r of refs) if (!resolvePointer(doc, r.target))
    findings.push({ rule: "references", level: "error", where: r.from, message: `unresolved $ref '${r.target}'` });

  // 7. response validation (optional)
  if (respFile) {
    checks.push("response");
    let body: unknown;
    try { body = JSON.parse(readFileSync(respFile, "utf8")); } catch (e) { findings.push({ rule: "response", level: "error", where: respFile, message: `cannot parse response: ${(e as Error).message}` }); }
    if (body !== undefined && status) {
      const matched = Object.entries(paths).some(([, item]) => Object.values(item).some(opRaw => {
        const op = opRaw as Record<string, unknown>;
        return !!(op.responses as Record<string, unknown>)?.[status];
      }));
      if (!matched) findings.push({ rule: "response", level: "error", where: `$.responses.${status}`, message: "captured status not declared in any operation" });
      else findings.push({ rule: "response", level: "info", where: respFile, message: `status ${status} declared; body shape check is structural only (use runtime tests for deep validation)` });
    }
  }

  // 8. evidence
  checks.push("evidence");
  const result: Result = {
    spec: specPath, version, checks, endpoints,
    findings, tests, task, generated_at: new Date().toISOString(),
  };
  if (outPath) { writeFileSync(outPath, JSON.stringify(result, null, 2) + "\n"); console.log(`evidence: ${outPath}`); }
  console.log(`OpenAPI ${version}: ${endpoints} endpoint(s), ${findings.length} finding(s), ${tests.length} test scenario(s)`);
  for (const f of findings) console.log(`  [${f.level}] ${f.rule} ${f.where}: ${f.message}`);
  const errors = findings.filter(f => f.level === "error").length;
  process.exit(errors ? 1 : 0);
}
main().catch(e => { console.error((e as Error).message); process.exit(1); });
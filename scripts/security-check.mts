#!/usr/bin/env node
/**
 * DevCore basic security scan (static pattern checks, zero dependencies).
 *
 * Usage:
 *   node .devcore/scripts/security-check.mts [file-or-dir ...]
 *   node .devcore/scripts/security-check.mts --stdin   (read code from stdin)
 *
 * Scans source files for common dangerous patterns. Exit code:
 *   0 = no findings, 1 = findings present (so it can gate a tracker task).
 * Prose/docs (.md, .txt) are skipped: they describe dangerous patterns as
 * examples and would only produce false positives. Scanned files can opt a
 * single line out by containing `security-check:ignore` (for deliberate test
 * fixtures). This is a coarse filter, not a full SAST suite (README).
 */
import { readFileSync, lstatSync, readdirSync } from "node:fs";
import path from "node:path";

const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", ".next", "coverage"]);
const SKIP_EXT = new Set([".png", ".jpg", ".jpeg", ".gif", ".svg", ".ico", ".pdf", ".zip", ".lock", ".db", ".md", ".txt"]);
const LINE_IGNORE = /security-check:ignore/;
const MAX_FILE = 512 * 1024;

interface Rule {
  id: string;
  desc: string;
  re: RegExp;
}

const RULES: Rule[] = [
  { id: "SQLI", desc: "possible SQL injection (string-built query)", re: /(?:query|execute|raw)\s*\(\s*[`'"][^`'"]*(?:\$\{|["']\s*\+|\+\s*["']|%s|%d)/i },
  { id: "EVAL", desc: "dynamic code execution (eval / new Function)", re: /\b(?:eval\s*\(|new\s+Function\s*\()/ },
  { id: "SECRETS", desc: "hardcoded secret-looking string", re: /(?:api[_-]?key|secret|password|token)\s*[:=]\s*['"][A-Za-z0-9_\-]{16,}['"]/i },
  { id: "SHELL_INJECT", desc: "shell command with interpolation", re: /exec(?:Sync)?\s*\(\s*[`'"][^`'"]*\$\{/ },
  { id: "XSS", desc: "raw HTML injection sink", re: /(?:innerHTML|outerHTML|dangerouslySetInnerHTML)\s*[=:]/ },
  { id: "WEAK_CRYPTO", desc: "weak hash/crypto (md5/sha1 for passwords)", re: /createHash\(\s*['"](?:md5|sha1)['"]\s*\)/i },
  { id: "DESERIALIZATION", desc: "unsafe deserialization (pickle/unserialize/yaml.load/marshal)", re: /\b(?:pickle\.loads?|unserialize|yaml\.load|marshal\.loads?)\s*\(/ },
  { id: "INSECURE_RANDOM", desc: "Math.random() used for a security value (token/secret/key/nonce/salt/otp)", re: /(?:Math\.random\s*\(\)[^\n]*(?:token|secret|password|nonce|salt|otp|api[_-]?key))|(?:[A-Za-z_]*(?:token|secret|password|nonce|salt|otp|api[_-]?key)[A-Za-z_]*[^\n]*Math\.random\s*\()/i }, // security-check:ignore (self-referential: this rule's own text must not trip it)
];

function collectFiles(targets: string[]): string[] {
  const out: string[] = [];
  const walk = (p: string): void => {
    let st: { isDirectory(): boolean; isFile(): boolean; isSymbolicLink(): boolean; size: number } | undefined;
    try { st = lstatSync(p) as { isDirectory(): boolean; isFile(): boolean; isSymbolicLink(): boolean; size: number }; } catch { return; }
    if (!st) return;
    // Never follow symlinks: a symlinked directory cycle would recurse forever.
    if (st.isSymbolicLink()) return;
    if (st.isDirectory()) {
      if (SKIP_DIRS.has(path.basename(p))) return;
      for (const e of readdirSync(p)) walk(path.join(p, e));
    } else if (st.isFile() && st.size <= MAX_FILE && !SKIP_EXT.has(path.extname(p))) {
      out.push(p);
    }
  };
  targets.forEach(walk);
  return out;
}

function scanFile(file: string): string[] {
  let src: string;
  try { src = readFileSync(file, "utf8"); } catch { return []; }
  const findings: string[] = [];
  src.split("\n").forEach((line, i) => {
    if (LINE_IGNORE.test(line)) return;
    for (const r of RULES) {
      if (r.re.test(line)) findings.push(`${file}:${i + 1}: [${r.id}] ${r.desc}`);
    }
  });
  return findings;
}

function main() {
  const args = process.argv.slice(2) as string[];
  let targets: string[] = args.filter(a => !a.startsWith("--"));
  const fromStdin = args.includes("--stdin");

  if (!targets.length && !fromStdin) targets = [process.cwd()];

  const findings: string[] = [];
  if (fromStdin) {
    let src = "";
    try { src = readFileSync(0, "utf8"); } catch { /* empty stdin */ }
    src.split("\n").forEach((line, i) => {
      if (LINE_IGNORE.test(line)) return;
      for (const r of RULES) if (r.re.test(line)) findings.push(`stdin:${i + 1}: [${r.id}] ${r.desc}`);
    });
  } else {
    for (const f of collectFiles(targets)) findings.push(...scanFile(f));
  }

  if (findings.length) {
    console.log(`SECURITY SCAN: ${findings.length} finding(s)`);
    findings.slice(0, 50).forEach(f => console.log("  " + f));
    if (findings.length > 50) console.log(`  ... and ${findings.length - 50} more`);
    process.exit(1);
  }
  console.log("SECURITY SCAN: no findings");
}
main();

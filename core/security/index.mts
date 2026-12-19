/**
 * DevCore Security — security scanning, secret detection, dependency audit.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

export interface SecurityFinding {
  rule: string;
  level: "critical" | "high" | "medium" | "low" | "info";
  file: string;
  line: number;
  message: string;
  cwe?: string;
  owasp?: string;
}

export interface SecurityScanResult {
  target: string;
  findings: SecurityFinding[];
  scannedAt: string;
  durationMs: number;
}

const PATTERNS: Array<{ rule: string; level: SecurityFinding["level"]; regex: RegExp; cwe?: string; owasp?: string }> = [
  // Secrets
  { rule: "HARDCODED_SECRET", level: "critical", regex: /(?:api[_-]?key|secret[_-]?key|access[_-]?token|password)\s*[:=]\s*["'][^"']{16,}["']/i, cwe: "CWE-798", owasp: "A07:2021" },
  { rule: "AWS_KEY", level: "critical", regex: /AKIA[0-9A-Z]{16}/, cwe: "CWE-798" },
  { rule: "GITHUB_TOKEN", level: "critical", regex: /gh[pousr]_[A-Za-z0-9]{36,}/, cwe: "CWE-798" },
  { rule: "PRIVATE_KEY", level: "critical", regex: /-----BEGIN (?:RSA |EC |DSA )?PRIVATE KEY-----/, cwe: "CWE-798" },

  // Injection
  { rule: "SQL_INJECTION", level: "high", regex: /(?:query|execute)\s*\(\s*[\`"'].*\$\{/, cwe: "CWE-89", owasp: "A03:2021" },
  { rule: "COMMAND_INJECTION", level: "high", regex: /(?:exec|spawn|system)\s*\([^)]*\$\{/, cwe: "CWE-78", owasp: "A03:2021" },
  { rule: "EVAL_USAGE", level: "high", regex: /\beval\s*\(/, cwe: "CWE-95", owasp: "A03:2021" },

  // XSS
  { rule: "XSS_INNER_HTML", level: "medium", regex: /\.(?:innerHTML|outerHTML)\s*=/, cwe: "CWE-79", owasp: "A03:2021" },
  { rule: "DANGEROUSLY_SET_INNER_HTML", level: "medium", regex: /dangerouslySetInnerHTML/, cwe: "CWE-79" },

  // Weak crypto
  { rule: "WEAK_CRYPTO_MD5", level: "medium", regex: /\bmd5\s*\(/, cwe: "CWE-327", owasp: "A02:2021" },
  { rule: "WEAK_CRYPTO_SHA1", level: "medium", regex: /\bsha1\s*\(/, cwe: "CWE-327" },

  // Insecure random
  { rule: "INSECURE_RANDOM_MATH", level: "low", regex: /\bMath\.random\s*\(/, cwe: "CWE-338" },
  { rule: "INSECURE_RANDOM_CRYPTO", level: "low", regex: /crypto\.randomBytes\s*\(\s*\d+\s*\)/ },

  // Path traversal
  { rule: "PATH_TRAVERSAL", level: "high", regex: /\.\.[\/\\]/, cwe: "CWE-22", owasp: "A01:2021" },

  // Deserialization
  { rule: "UNSAFE_DESERIALIZATION", level: "high", regex: /(?:JSON\.parse|YAML\.parse|eval)\s*\(.*(?:req|request|input)/i, cwe: "CWE-502", owasp: "A08:2021" },
];

export async function scanDirectory(target: string): Promise<SecurityScanResult> {
  const start = Date.now();
  const findings: SecurityFinding[] = [];

  function scanFile(file: string): void {
    try {
      const content = readFileSync(file, "utf8");
      const lines = content.split("\n");
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        for (const p of PATTERNS) {
          if (p.regex.test(line)) {
            findings.push({
              rule: p.rule,
              level: p.level,
              file: path.relative(target, file),
              line: i + 1,
              message: `${p.rule} detected`,
              cwe: p.cwe,
              owasp: p.owasp,
            });
          }
        }
      }
    } catch {
      // Skip binary/unreadable files
    }
  }

  function walk(dir: string): void {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!shouldSkipDir(entry.name)) walk(full);
      } else if (shouldScanFile(entry.name)) {
        scanFile(full);
      }
    }
  }

  walk(target);

  return { target, findings, scannedAt: new Date().toISOString(), durationMs: Date.now() - start };
}

function shouldSkipDir(name: string): boolean {
  return [".git", "node_modules", ".devcore", "dist", "build", "target", "vendor", "__pycache__", ".next", ".vercel"].includes(name);
}

function shouldScanFile(name: string): boolean {
  return /\.(ts|tsx|js|jsx|py|rs|go|java|cs|php|rb|kt|swift|cpp|cc|c|h|hpp|json|yaml|yml|toml|sql|sh|bash|zsh|ps1|dockerfile|tf)$/i.test(name);
}
/**
 * DevCore Router — deterministic specialist-alignment validator.
 */
import type { Plan, Task, RouterResult } from "../runtime/types.mts";

const VALID_SPECIALISTS = ["backend", "frontend", "database", "mobile", "security", "tester"];

const FILE_SIGNALS: Record<string, string[]> = {
  backend: ["apps/backend/", "services/", "packages/backend/", "src/main/", "cmd/", "main.rs", "main.go", "server.ts", "app.py", "Program.cs", "pom.xml", "build.gradle", "composer.json", "Gemfile", "mix.exs", "Cargo.toml"],
  frontend: ["apps/frontend/", "apps/web/", "packages/frontend/", "packages/ui/", "src/components/", "src/pages/", "src/app/", "components/", "pages/", "App.tsx", "app.tsx", "main.tsx", "index.html", "vite.config.ts", "next.config.js", "nuxt.config.ts", "astro.config.mjs"],
  database: ["migrations/", "schema/", "prisma/", "sql/", "diesel/", "sqlx/", "schema.prisma", "schema.sql", "migration", ".sql", "db/", "database/"],
  mobile: ["apps/mobile/", "apps/ios/", "apps/android/", "packages/mobile/", "android/", "ios/", "Podfile", "build.gradle", "pubspec.yaml", "App.tsx", "MainActivity", "AppDelegate", "Info.plist"],
  security: ["security/", "auth/", "authz/", "secrets/", "vault/", "certs/", "middleware/auth", "middleware/security", "guard", "policy"],
  tester: ["**/tests/**", "**/*.test.*", "**/*.spec.*", "tests/", "test/", "e2e/", "playwright.config.ts", "vitest.config.ts", "jest.config.js", "cypress.config.ts"],
};

const KEYWORD_SIGNALS: Record<string, string[]> = {
  backend: ["api", "service", "endpoint", "handler", "controller", "route", "middleware", "business logic", "concurrency", "worker", "queue", "grpc", "rest", "graphql"],
  frontend: ["ui", "component", "page", "view", "layout", "design", "theme", "style", "css", "accessibility", "i18n", "responsive", "browser", "dom", "react", "vue", "svelte"],
  database: ["schema", "migration", "query", "index", "transaction", "table", "column", "foreign key", "prisma", "sqlx", "diesel", "orm", "repository", "entity"],
  mobile: ["mobile", "android", "ios", "react native", "expo", "flutter", "swift", "kotlin", "dart", "hermes", "flashlist", "native module", "bridge"],
  security: ["auth", "authentication", "authorization", "oauth", "jwt", "session", "csrf", "xss", "sql injection", "secret", "vault", "encryption", "owasp", "penetration", "vulnerability"],
  tester: ["test", "e2e", "integration", "unit", "regression", "playwright", "vitest", "jest", "cypress", "coverage", "mock", "fixture", "assert"],
};

function scoreSpecialist(files: string[], criteria: string[], specialist: string): number {
  let score = 0;
  const signals = FILE_SIGNALS[specialist] ?? [];
  const keywords = KEYWORD_SIGNALS[specialist] ?? [];
  for (const f of files) {
    for (const sig of signals) {
      if (sig.endsWith("/") ? f.startsWith(sig) : f.includes(sig)) score += 3;
    }
  }
  const text = criteria.join(" ").toLowerCase();
  for (const kw of keywords) {
    if (text.includes(kw.toLowerCase())) score += 2;
  }
  return score;
}

export async function routePlan(plan: Plan): Promise<RouterResult[]> {
  const results: RouterResult[] = [];
  for (const task of plan.tasks) {
    const scores: Record<string, number> = {};
    for (const s of VALID_SPECIALISTS) scores[s] = scoreSpecialist(task.files, task.criteria, s);
    const sorted = Object.entries(scores).sort((a, b) => b[1] - a[1]);
    const best = sorted[0][0];
    const expected = task.specialist;
    const reasoning = Object.entries(scores).sort((a, b) => b[1] - a[1]).map(([s, sc]) => `${s}=${sc}`).join(", ");
    results.push({
      taskId: task.id,
      expectedSpecialist: expected as any,
      actualSpecialist: best as any,
      match: best === expected,
      reasoning,
      severity: best === expected ? "info" : "warning",
    });
  }
  return results;
}
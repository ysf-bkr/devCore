/**
 * DevCore Runtime Types — Runtime-agnostic orchestration & verification layer.
 * None of this depends on OpenCode or any specific coding agent platform.
 */

export type AgentRole = "orchestrator" | "backend" | "frontend" | "database" | "mobile" | "security" | "tester";

export type TaskStatus = "pending" | "assigned" | "implemented" | "verified" | "failed" | "blocked";

export type VerificationResult = "PASS" | "FAIL";

export interface Task {
  id: string;
  description: string;
  specialist: AgentRole;
  criteria: string[];
  command: string;
  files: string[];
  dependsOn: string[];
  testScenario?: string;
}

export interface Plan {
  request: string;
  tasks: Task[];
}

export interface Assignment {
  id: string;
  taskId: string;
  agentRole: AgentRole;
  description: string;
  command: string;
  owner: "DevCore";
  dependsOn: string[];
  files: string[];
  status: TaskStatus;
  attempt: number;
  createdAt: string;
  updatedAt: string;
  evidence?: string;
  note?: string;
  verificationRef?: string;
}

export interface EvidenceRecord {
  assignmentId: string;
  taskId: string;
  agentRole: AgentRole;
  command: string;
  exitCode: number;
  stdout: string;
  stderr: string;
  timestamp: string;
  result: VerificationResult;
}

export interface EngineResult {
  engine: string;
  version: string;
  target: string;
  checks: string[];
  findings: EngineFinding[];
  metadata: Record<string, unknown>;
  taskId?: string;
  generatedAt: string;
}

export interface EngineFinding {
  rule: string;
  level: "error" | "warning" | "info";
  where: string;
  message: string;
}

export interface Batch {
  tasks: Task[];
  parallel: boolean;
}

export interface ScheduleResult {
  batches: Batch[];
  topologicalOrder: string[];
}

export interface RouterResult {
  taskId: string;
  expectedSpecialist: AgentRole;
  actualSpecialist: AgentRole;
  match: boolean;
  reasoning: string;
  severity: "error" | "warning" | "info";
}

export interface NextTaskResult {
  taskId: string;
  ready: boolean;
  blockedBy?: string[];
  fileConflicts?: string[];
}

export interface VerificationCoverage {
  taskId: string;
  specialistStatus: TaskStatus;
  testerStatus: TaskStatus;
  hasEvidence: boolean;
  verdict: "VERIFIED" | "PENDING" | "FAILED" | "PASS_NO_EVIDENCE";
}

export interface ForgeAgent {
  role: AgentRole;
  name: string;
  description: string;
  requiredSkills: string[];
  allowedFilePatterns: string[];
  allowedShellCommands: string[];
  deniedPatterns: string[];
  model?: string;
}

export interface RuntimeAdapter {
  name: string;
  initialize(config: AdapterConfig): Promise<void>;
  spawnAgent(agent: ForgeAgent, context: AgentContext): Promise<AgentHandle>;
  waitForCompletion(handle: AgentHandle): Promise<AgentReport>;
  terminateAgent(handle: AgentHandle): Promise<void>;
  createWorktree?(taskId: string, basePath: string): Promise<string>;
  cleanupWorktree?(path: string): Promise<void>;
  runCommand(cmd: string, cwd: string): Promise<CommandResult>;
}

export interface AdapterConfig {
  projectRoot: string;
  forgeCoreDir: string;
  models?: Record<AgentRole, string>;
  maxParallelAgents?: number;
}

export interface AgentContext {
  taskId: string;
  task: Task;
  assignmentId: string;
  projectRoot: string;
  relevantFiles: string[];
  docs: Record<string, string>;
  skills: string[];
  verificationCommand: string;
}

export interface AgentHandle {
  id: string;
  agentRole: AgentRole;
  taskId: string;
  worktreePath?: string;
}

export interface AgentReport {
  status: "implemented" | "failed" | "blocked";
  summary: string;
  filesChanged: string[];
  note?: string;
}

export interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export const FORGE_AGENTS: Record<AgentRole, ForgeAgent> = {
  orchestrator: {
    role: "orchestrator",
    name: "DevCore",
    description: "Orchestrates the project: plans tasks, dispatches to specialists, reviews evidence, records results. Never writes code itself.",
    requiredSkills: [],
    allowedFilePatterns: ["tasks/**", "docs/**", "AGENTS.md", "opencode.json"],
    allowedShellCommands: [
      "node .devcore/scripts/track.mts*",
      "node .devcore/scripts/plan-check.mts*",
      "node .devcore/scripts/scheduler.mts*",
      "node .devcore/scripts/router.mts*",
      "node .devcore/scripts/security-check.mts*",
      "node .devcore/scripts/openapi-check.mts*",
      "git log*", "git status*", "git diff*", "git show*",
    ],
    deniedPatterns: [".devcore/**"],
  },
  backend: {
    role: "backend",
    name: "Backend",
    description: "Polyglot backend engineering — Rust, Go, Node.js, Python, Java, C#, PHP, Kotlin, Ruby, Elixir, C++, Scala.",
    requiredSkills: ["backend-dev-guidelines", "go-backend", "rust-backend", "typescript"],
    allowedFilePatterns: ["apps/backend/**", "services/**", "packages/backend/**", "**/tests/**", "**/*.test.*", "**/*.spec.*"],
    allowedShellCommands: [
      "cargo *", "go *", "npm *", "pnpm *", "yarn *", "python3 *", "pip *",
      "mvn *", "gradle *", "dotnet *", "composer *", "bundle *", "mix *",
      "php *", "java *", "kotlin *", "swift *", "g++ *", "clang *",
    ],
    deniedPatterns: [".devcore/**", "tasks/**", "AGENTS.md"],
  },
  frontend: {
    role: "frontend",
    name: "Frontend",
    description: "Frontend engineering — React, Next.js, Vue, Nuxt, Angular, Svelte, Astro, HTML, CSS, TypeScript.",
    requiredSkills: ["frontend-design", "react-frontend", "vue-frontend", "nextjs-fullstack", "theme-factory", "typescript"],
    allowedFilePatterns: ["apps/frontend/**", "apps/web/**", "packages/frontend/**", "packages/ui/**", "**/tests/**", "**/*.test.*", "**/*.spec.*"],
    allowedShellCommands: ["npm *", "pnpm *", "yarn *", "npx *", "vite *", "next *", "astro *"],
    deniedPatterns: [".devcore/**", "tasks/**", "AGENTS.md"],
  },
  database: {
    role: "database",
    name: "Database",
    description: "Data layer engineering — PostgreSQL, MySQL, SQLite, MongoDB, Redis, Cassandra, schema, query, migration.",
    requiredSkills: ["backend-dev-guidelines"],
    allowedFilePatterns: ["**/migrations/**", "**/schema/**", "**/prisma/**", "**/sql/**", "apps/backend/**", "services/**"],
    allowedShellCommands: ["psql *", "mysql *", "sqlite3 *", "redis-cli *", "mongosh *", "npx prisma *", "sqlx *", "diesel *"],
    deniedPatterns: [".devcore/**", "tasks/**", "AGENTS.md"],
  },
  mobile: {
    role: "mobile",
    name: "Mobile",
    description: "Mobile engineering — React Native, Expo, Flutter, Dart, Swift, Kotlin, Android, iOS.",
    requiredSkills: ["react-native-best-practices"],
    allowedFilePatterns: ["apps/mobile/**", "apps/ios/**", "apps/android/**", "packages/mobile/**", "**/tests/**", "**/*.test.*", "**/*.spec.*"],
    allowedShellCommands: ["npm *", "pnpm *", "yarn *", "npx expo *", "flutter *", "dart *", "xcodebuild *", "gradle *", "fastlane *"],
    deniedPatterns: [".devcore/**", "tasks/**", "AGENTS.md"],
  },
  security: {
    role: "security",
    name: "Security",
    description: "Application security — OWASP, auth, pentest, secrets, dependency security.",
    requiredSkills: ["security-and-hardening", "security-monitor"],
    allowedFilePatterns: ["**/*", "**/tests/**", "**/*.test.*", "**/*.spec.*"],
    allowedShellCommands: ["npm audit *", "pnpm audit *", "cargo audit *", "go list -m *", "pip audit *", "snyk *", "trivy *", "semgrep *", "node .devcore/scripts/security-check.mts*"],
    deniedPatterns: [".devcore/**", "tasks/**", "AGENTS.md"],
  },
  tester: {
    role: "tester",
    name: "Tester",
    description: "Quality assurance — unit, integration, e2e, regression, performance tests, evidence verification.",
    requiredSkills: ["webapp-testing", "backend-dev-guidelines", "frontend-design", "react-native-best-practices", "security-and-hardening"],
    allowedFilePatterns: ["**/tests/**", "**/*.test.*", "**/*.spec.*", "tasks/VERIFICATION.md", "apps/**/tests/**", "packages/**/tests/**"],
    allowedShellCommands: [
      "npm test*", "npm run test*", "pnpm test*", "yarn test*",
      "pytest *", "cargo test*", "go test*", "dotnet test*",
      "npx jest*", "npx vitest*", "npx playwright*",
      "node .devcore/scripts/openapi-check.mts*",
    ],
    deniedPatterns: [".devcore/**", "tasks/TODO.md", "tasks/STATUS.md", "tasks/DONE.md", "AGENTS.md"],
  },
};
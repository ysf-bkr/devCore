# Automatic Skill Usage Rule

Before starting a task, if one of the following matches occurs, load the relevant skill with the `skill` tool and apply it. This rule applies even if the user does not write the skill name explicitly.

| Task / context | Skill |
| --- | --- |
| UI, interface, frontend, design, CSS, layout, visual arrangement | `frontend-design` |
| Backend, API, service, layered architecture, Express/Node, Prisma, Zod | `backend-dev-guidelines` |
| Go, Golang backend, Go API/service, chi, sqlc, pgx, goroutines | `go-backend` |
| Rust backend, Rust API/service, Cargo, tokio, axum, sqlx | `rust-backend` |
| React code, JSX/TSX, hooks, component design, React state/testing | `react-frontend` |
| Vue, Vue 3, SFC, Pinia, Composition API, Vite | `vue-frontend` |
| Next.js, App Router, RSC, server components/actions | `nextjs-fullstack` |
| TypeScript, tsconfig, strict types, `any` ban, type design | `typescript` |
| Security, OWASP, auth, input validation, leaks, dependency audit | `security-and-hardening` |
| Mobile, React Native (CLI or Expo), FPS, jank, FlashList, Hermes | `react-native-best-practices` |
| MCP server, tool definitions, external service integration | `mcp-builder` |
| Writing a new skill, editing a skill, eval/benchmark | `skill-creator` |
| Web app testing, Playwright, screenshots, console logs | `webapp-testing` |
| Theme, color palette, font, slide/document styling | `theme-factory` |
| Security scan of code, vulnerability pattern check, `/security-scan` | `security-monitor` |

Rule: if a matching skill exists, load it first, then start writing code/design. Load all matches if more than one. When unsure, load the closest one; skip only if the user says "don't use skills".

**Stack discipline (binding):** the project's `AGENTS.md` declares the language/framework stack. When a stack skill is loaded (`go-backend`, `rust-backend`, `react-frontend`, `vue-frontend`, `nextjs-fullstack`, `typescript`, `backend-dev-guidelines`, `react-native-best-practices`), its rules and verification commands are **mandatory** for that project — not suggestions. Deviating from a stack rule requires an explicit note in the task report and user approval; silently ignoring a loaded skill's rules is a process violation. The user develops in whatever language the project chose; the skills make that choice professional in every stack.

**Adapt to the project (existing projects win):** skills are a quality baseline, not a mold. If the project's existing code or `AGENTS.md` already establishes conventions that differ from a skill's defaults (folder layout, error style, test runner, naming), **follow the project's conventions** and apply the skill's rules only where they don't contradict established practice. Detect the stack from project files before loading skills; never force the template's default stack onto a project that already has one.

## Professional, end-to-end code flow

Follow this order on every coding task:

1. Load the relevant skills (the table above).
2. Read existing files; preserve the project's style, types, and dependencies.
3. Draft a short implementation plan before writing code.
4. Write/edit the code; apply validation, error handling, and security rules.
5. Verify: run the project's verification commands as defined in `AGENTS.md` (e.g. `npm run lint`, `npm test`, `pnpm typecheck` — whatever the project uses), plus the relevant tests; fix any errors.
6. Finally, summarize the changes and verification results. No examples or drafts only — finish the job.
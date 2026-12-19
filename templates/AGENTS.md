# {{PROJECT_NAME}} — House Rules

**Stack**: {{LANGUAGE}} / {{FRAMEWORK}} / {{DATABASE}}
**Package Manager**: {{PACKAGE_MANAGER}}
**Test Runner**: {{TEST_RUNNER}}
**Lint/Typecheck**: {{LINT_CMD}}

## Directory Structure

```
{{PROJECT_ROOT}}/
├── apps/
│   ├── backend/       # {{BACKEND_FRAMEWORK}} API
│   ├── frontend/      # {{FRONTEND_FRAMEWORK}} UI
│   └── mobile/        # {{MOBILE_FRAMEWORK}} app
├── packages/
│   ├── shared/        # shared types, utilities
│   └── ui/            # design system components
├── services/          # standalone microservices
├── infra/             # Terraform, Kubernetes, Docker
├── tasks/             # DevCore task files (TODO, STATUS, VERIFICATION, DONE)
├── docs/              # numbered design docs (01-overview.md, etc.)
├── .devcore/        # DevCore orchestration (scripts, tracker, templates)
└── AGENTS.md          # this file
```

## Code Style

- **TypeScript**: strict mode, no `any`, discriminated unions, `zod` at boundaries
- **Rust**: `clippy` pedantic, `rustfmt`, `sqlx` compile-time queries
- **Go**: `gofmt`, `golangci-lint`, `sqlc` for SQL
- **Python**: `ruff`, `mypy` strict, `pydantic` for validation
- **General**: conventional commits, PRs require CI green, no direct pushes to main

## Verification Commands

| Check | Command |
| --- | --- |
| Typecheck | `{{TYPECHECK_CMD}}` |
| Lint | `{{LINT_CMD}}` |
| Unit tests | `{{UNIT_TEST_CMD}}` |
| Integration tests | `{{INTEGRATION_TEST_CMD}}` |
| E2E tests | `{{E2E_TEST_CMD}}` |
| Security scan | `node .devcore/scripts/security-check.mts` |
| OpenAPI validate | `node .devcore/scripts/openapi-check.mts openapi.yaml` |

## Security Rules

- All input validated at API boundary with Zod/schemas
- No secrets in code — use vault/env, `.env` in `.gitignore`
- Dependencies audited in CI (`npm audit`, `cargo audit`, etc.)
- OWASP Top 10 mitigations applied (see `security-and-hardening` skill)
- Session cookies: HttpOnly, Secure, SameSite=Strict

## DevCore Rules

- **Orchestrator only plans/dispatches/verifies** — never implements
- **Specialists implement only** — never run tracker or verification
- **Tester verifies only** — never writes production code
- **Evidence chain**: PASS only via Tester with command exit 0
- **Parallel rounds**: max 3 tasks, disjoint files, isolated commands
- **No examples-only** — prove it with command output

## Required Skills by Role

| Role | Skills |
| --- | --- |
| Backend | `backend-dev-guidelines`, `go-backend`, `rust-backend`, `typescript` |
| Frontend | `frontend-design`, `react-frontend`, `vue-frontend`, `nextjs-fullstack`, `theme-factory`, `typescript` |
| Database | `backend-dev-guidelines` |
| Mobile | `react-native-best-practices` |
| Security | `security-and-hardening`, `security-monitor` |
| Tester | `webapp-testing`, `backend-dev-guidelines`, `frontend-design`, `react-native-best-practices`, `security-and-hardening` |
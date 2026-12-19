---
description: Validate OpenAPI/Swagger contract and show results in panel
agent: DevCore
---

Validate an OpenAPI/Swagger specification (YAML or JSON) using the deterministic engine.

Usage:
```
/openapi <spec-file> [--task TASK-N] [--response <file.json> --status <code>]
```

Examples:
```
/openapi openapi.yaml
/openapi swagger.json --task TASK-5
/openapi openapi.yaml --response captured-response.json --status 200
```

The engine runs 8 checks:
1. **Parse** — JSON/YAML load
2. **Schema** — OpenAPI 3.0/3.1 structural rules
3. **Endpoints** — missing params/responses/bodies
4. **Security** — auth schemes, per-operation security
5. **References** — `$ref` resolution
6. **Tests** — boundary/invalid test scenarios
7. **Response** — captured response vs schema (optional)
8. **Evidence** — JSON output with TASK-ID for tracker

Exit 0 = no errors; Exit 1 = errors found. Results displayed in DevCore TUI panel.
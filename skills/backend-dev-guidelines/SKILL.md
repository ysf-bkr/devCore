---
name: backend-dev-guidelines
description: Opinionated backend development standards for Node.js + Express + TypeScript microservices. Covers layered architecture, BaseController pattern, dependency injection, Prisma repositories, Zod validation, unifiedConfig, Sentry error tracking, async safety, and testing discipline.
license: MIT
---

# Backend Development Guidelines

## Architecture

- **Layered**: routes → controllers → services → repositories → database
- **BaseController**: all controllers extend a base with `handle()` for async error wrapping
- **Dependency Injection**: constructor injection, no singletons, use `container` pattern
- **Prisma Repositories**: one per model, encapsulated queries, no Prisma in services
- **Zod Validation**: request/response schemas, `parse` at boundaries, infer types
- **unifiedConfig**: single config object from env, validated at startup
- **Sentry**: error tracking on all unhandled rejections and exceptions
- **Async Safety**: no unhandled promises, `Promise.allSettled` for parallel, timeouts on external calls
- **Testing**: unit (services), integration (API), contract (OpenAPI), e2e (critical paths)

## File Structure

```
apps/backend/
├── src/
│   ├── controllers/
│   ├── services/
│   ├── repositories/
│   ├── schemas/
│   ├── middleware/
│   ├── config/
│   └── main.ts
├── prisma/
│   └── schema.prisma
├── tests/
│   ├── unit/
│   ├── integration/
│   └── e2e/
└── package.json
```
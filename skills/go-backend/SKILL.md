---
name: go-backend
description: Professional Go backend standards — service/API structure, error handling, database access, concurrency, testing and tooling. Use for Go, Golang, net/http, chi, gin, Fiber, sqlc, pgx tasks; Go microservices and CLIs.
license: MIT
---

# Go Backend Standards

## Service/API Structure

- **chi** or **gin** or **Fiber** for HTTP routing
- **sqlc** for type-safe SQL, **pgx** for PostgreSQL driver
- **wire** or **fx** for dependency injection
- **zap** for structured logging
- **go-kit** patterns for middleware (logging, metrics, tracing)

## Error Handling

- **No `panic()`** in production; return `error` as values
- Custom error types with `fmt.Errorf("...: %w", err)` for wrapping
- `errors.Is`/`errors.As` for inspection
- HTTP handlers: return `(int, error)` or use middleware for mapping

## Database Access

- **sqlc** generates Go code from SQL — compile-time safety
- Migrations with **golang-migrate** or **sqlc** embedded
- Connection pooling via `pgxpool`
- Transactions: `tx := pool.Begin(ctx)`, defer rollback, commit on success

## Concurrency

- `errgroup.Group` for parallel tasks with error propagation
- `semaphore` (weighted) for limiting concurrency
- `context.WithTimeout` on all external calls
- Channels for fan-in/fan-out, `sync.WaitGroup` for simple waits

## Testing

- `testing` package, `testify/require` for assertions
- `sqlc` tests with `sqlmock` or real test DB
- `httptest` for HTTP handler tests
- Fuzzing with `go test -fuzz` for parsers/validators
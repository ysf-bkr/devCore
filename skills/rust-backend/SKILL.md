---
name: rust-backend
description: Professional Rust backend standards — axum/actix services, error handling without unwrap, ownership discipline, sqlx, async safety, testing and tooling.
license: MIT
---

# Rust Backend Standards

## Service/API Structure

- **axum** or **actix-web** for HTTP
- **tower** middleware for cross-cutting concerns
- **thiserror** for error types, **anyhow** for application errors
- **sqlx** with compile-time checked queries
- **tokio** runtime, structured concurrency with `JoinSet`

## Error Handling

- **Never `unwrap()`/`expect()`** in production code
- Use `?` operator, propagate `Result<T, AppError>`
- Define error variants per domain, implement `IntoResponse` for axum

## Ownership Discipline

- Pass `&T` for read, `&mut T` for write, `Arc<T>` for shared ownership
- Avoid `Clone` on large types; use references or channels
- `Drop` for resource cleanup (DB connections, file handles)

## Async Safety

- `JoinSet` for dynamic task spawning
- `timeout()` on all external I/O
- `select!` for cancellation, `CancellationToken` for graceful shutdown

## Testing

- `sqlx::test` for DB integration tests
- `axum::test` for HTTP handler tests
- Property-based with `proptest` for domain logic
---
name: security-and-hardening
description: Hardens code against vulnerabilities. Use when auditing an input handler for vulnerabilities, when handling user input, authentication, data storage, or external integrations, or when checking a login flow is safe against the OWASP Top Ten. Use when building any feature that accepts untrusted data, manages user sessions or session cookies, or interacts with third-party services. Use when auditing dependencies for known vulnerabilities, triaging package-manager audit findings, or assessing supply-chain risk in a new package. Use when personal data or privacy compliance (GDPR, CCPA) is involved.
license: MIT
---

# Security & Hardening

## OWASP Top 10 (2021) — Mitigation Checklist

| Category | Mitigation |
| --- | --- |
| A01: Broken Access Control | Deny by default, RBAC/ABAC, server-side authorization checks on every endpoint |
| A02: Cryptographic Failures | TLS 1.2+, AES-256-GCM, Argon2id for passwords, rotate keys, HSTS |
| A03: Injection | Parameterized queries, input validation allow-lists, output encoding, ORM |
| A04: Insecure Design | Threat modeling, secure design patterns, security requirements in stories |
| A05: Security Misconfiguration | Hardened defaults, disable unused features, security headers (CSP, HSTS, X-Frame-Options) |
| A06: Vulnerable Components | `npm audit`/`cargo audit`/`pip audit` in CI, Dependabot/Renovate, SBOM |
| A07: Auth Failures | MFA, rate limiting, secure session cookies (HttpOnly, Secure, SameSite), rotate secrets |
| A08: Integrity Failures | Signed artifacts, CI/CD attestation, dependency verification, subresource integrity |
| A09: Logging Failures | Structured logs, no PII/secrets in logs, alert on auth failures, audit trail |
| A10: SSRF | Allow-list URLs, deny localhost/internal metadata, validate user-supplied URLs |

## Input Handling

- **Validate at boundaries**: Zod/schemas at API entry, never trust client
- **Allow-lists over block-lists**: define what's valid, reject rest
- **Output encoding**: context-aware (HTML, JS, URL, CSS, SQL)
- **File uploads**: validate MIME, scan with ClamAV, store outside webroot, serve via signed URLs

## Secrets Management

- **Never commit secrets**: `.env` in `.gitignore`, use vault (HashiCorp, AWS Secrets Manager, 1Password)
- **Rotate regularly**: automated rotation for DB creds, API keys, JWT secrets
- **Least privilege**: scoped tokens, short TTL, audit access logs

## Dependency Safety

- **Lockfiles**: commit `package-lock.json`, `Cargo.lock`, `go.sum`
- **Audit in CI**: fail build on critical/high
- **Supply chain**: `npm audit signatures`, `cargo vet`, `sigstore` for artifacts

## Privacy (GDPR/CCPA)

- Data minimization, purpose limitation, storage limitation
- Right to access, rectification, erasure, portability
- DPIA for high-risk processing, DPA with subprocessors
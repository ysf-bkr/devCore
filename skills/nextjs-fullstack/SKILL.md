---
name: nextjs-fullstack
description: Professional Next.js standards — App Router, server vs client components, RSC rules, data fetching/caching, Server Actions, route handlers, security. Use for Next.js, App Router, RSC, server components, server actions tasks.
---

# Next.js Standards (App Router)

App Router only. Pages Router is legacy — new code never uses it.

## Stack defaults

- **Next.js 14+** App Router, TypeScript strict, React 18+ server components
- Data: server components fetch directly (DB/API); mutations via Server Actions or route handlers
- Styling: whatever the project uses (Tailwind default); design decisions come from `frontend-design`

## Server vs client — the core discipline

- **Default is server component.** Add `"use client"` only when the component needs: state/effects, browser APIs, or event handlers.
- Client components are leaves where possible: pass data down from server components; don't fetch in client components what the server could fetch.
- Secrets/env: server-only env has no prefix; anything `NEXT_PUBLIC_` is **public by definition** — never put tokens/keys there. Access server env only in server components/actions/route handlers.
- Passing functions/props across the server→client boundary: only serializable values (or Server Actions as function references).

## Data fetching and caching

- Fetch in server components with `async/await`; no `useEffect` data fetching for initial render.
- Know the cache layers: request memoization, Data Cache, Router Cache. Set `cache: 'no-store'` or `revalidate` **deliberately** and comment non-default choices.
- Dynamic data: `await connection()` or appropriate dynamic APIs — don't accidentally statically prerender personalized pages.
- Loading/error UI: `loading.tsx`, `error.tsx`, `not-found.tsx` per segment where needed.

## Mutations

- **Server Actions** for form mutations: validate input server-side (zod or equivalent) — client validation is UX, not security.
- `revalidatePath`/`revalidateTag` after writes; never assume client state is source of truth.
- Route handlers (`app/api/*/route.ts`) for webhooks/non-form APIs; check auth on every handler.
- Optimistic updates only with a rollback story.

## Routing and UX

- Route groups `(name)` for organization, `@slot` parallel routes only when needed.
- `generateMetadata` for SEO per segment; never hardcode metadata in layouts that leak between locales.
- `next/image` for all remote images (domains configured); `next/font` for fonts.
- Middleware for auth redirects/geo — keep it edge-compatible and fast; no heavy logic.

## Security checklist

- Auth checks on server (layout/route/page level via `cookies()`/session), not only middleware (middleware can be bypassed in edge cases — defense in depth).
- CSRF: Server Actions have built-in origin checks; custom route handlers mutating state need explicit protection.
- Rate-limit public mutations at the edge/proxy layer where exposed.

## Testing

- Unit/component: Vitest + React Testing Library on client components and pure logic.
- Server logic (actions, validators): test the functions directly with mocked data boundaries.
- E2E: Playwright against `next start`/`next dev` for critical flows (login, mutation, error states).
- **Mock policy:** mock external services at the boundary; never mock Next.js internals.

## Verification commands

```bash
tsc --noEmit            # or the project's typecheck script
eslint .
next build              # must succeed — catches RSC boundary violations
vitest run
```

`next build` failing is a hard stop: RSC/serialization violations are defects, not warnings to ignore.

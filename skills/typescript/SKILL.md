---
name: typescript
description: TypeScript strict-mode standards — the any ban, type design (discriminated unions, generics discipline), tsconfig baseline, type organization, tooling. Use for TypeScript, tsconfig, type-safety, .ts/.tsx tasks in any project (Node, React, Vue, Next.js, libraries).
---

# TypeScript Standards

Types are documentation that the compiler enforces. These rules apply to every TS project in DevCore, regardless of framework.

## tsconfig baseline (new projects)

```jsonc
{
  "compilerOptions": {
    "strict": true,               // includes noImplicitAny, strictNullChecks, etc.
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "noFallthroughCasesInSwitch": true,
    "exactOptionalPropertyTypes": true,
    "verbatimModuleSyntax": true, // import type discipline
    "noEmit": true                // or build config for libs
  }
}
```

Existing projects: never weaken these flags to make an error go away. Fix the code.

## The `any` ban (hard rule)

- **`any` is forbidden.** Use `unknown` + narrowing (`typeof`, `in`, custom type guards, zod/schema parsing) at boundaries.
- `as any` is forbidden. A cast is a claim about types the compiler can't see — it must be a **narrow** cast (`as unknown as T` only when bridging genuinely mismatched ecosystems, with a comment explaining why).
- Third-party types missing? Write a minimal local `.d.ts` or a narrowed wrapper — don't launder with `any`.
- ESLint: `@typescript-eslint/no-explicit-any` = error; `no-unused-vars` via `@typescript-eslint/no-unused-vars`.
- `@ts-ignore` forbidden. When suppression is unavoidable: `@ts-expect-error` **plus a reason comment** (it fails when the error disappears — self-cleaning).

## Type design

- **Discriminated unions over booleans/flags:** `{ status: 'loading' } | { status: 'error', error: Error } | { status: 'success', data: T }` — not `{ isLoading, isError, data? }` where impossible combinations exist.
- Model errors as data where they're expected (result types); throw only for truly exceptional paths.
- `interface` for object shapes that may be extended; `type` for unions/intersections/mapped types. Pick one convention per project and stay consistent.
- Generics: only when there are ≥2 real instantiations; no premature `<T>` everywhere. Constrain early (`<T extends object>`).
- `readonly` on arrays/objects that must not mutate; `as const` for literal configs.
- `satisfies` over `as` when validating config shapes without widening (`const cfg = {...} satisfies Config`).
- Enums: prefer string-literal unions or `as const` objects; TS `enum` only when the project already uses them.

## Boundaries

- Parse, don't just cast: external data (API responses, env, storage, user input) goes through a validator (zod/valley/typio) that **produces** the type — `z.infer<typeof schema>` — never `as ApiResponse`.
- Env vars: one typed `env.ts` module with parsed+validated values; no scattered `process.env.X!`.
- Public API of libraries/modules: explicit return types on exported functions (inference across module boundaries hides accidents).

## Type organization

- Types live next to the code they describe; shared types in a domain folder, not a global `types.ts` dumping ground.
- `import type { X }` for type-only imports (with `verbatimModuleSyntax`).
- No circular type imports; break with interfaces at the seam.

## Verification commands

```bash
tsc --noEmit                                  # or project typecheck script
eslint .                                      # no-explicit-any as error
# tests per project stack
```

All exit 0 before "done". A type error is a defect, never a warning to live with.

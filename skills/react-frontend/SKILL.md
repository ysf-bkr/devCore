---
name: react-frontend
description: Professional React code discipline — hooks rules, component patterns, state management, TypeScript React, performance, testing with RTL. Use for React, JSX/TSX, hooks, component design tasks. Complements frontend-design (visual) with code-level standards.
---

# React Code Standards

Code-level discipline for React. Visual/design decisions belong to `frontend-design`; this skill covers how the code is built, typed, and tested.

## Component rules

- Function components only; no class components in new code.
- One component = one responsibility; split when a component has multiple reasons to change.
- Props: typed interfaces (`type Props = {...}`); no `React.FC` (it hides prop inference edge cases and adds nothing).
- Children over render-props/config-objects for composition; slots-style APIs over boolean-flag "modes".
- Colocation: component + its styles/hooks/tests live together; shared code moves to a common folder only after duplication.

## Hooks discipline

- Rules of Hooks are law: top-level only, never conditionally.
- `useEffect` is for **synchronizing with external systems** — not for derived state (use computation during render), not for event responses (use event handlers), not for resetting on prop change (use keys or explicit handlers).
- Exhaustive deps: enable `react-hooks/exhaustive-deps` as an error; no blind dep-array suppression. A suppression comment must state why.
- Custom hooks for reusable stateful logic (`useXxx`); keep them pure — no hidden globals.
- Cleanup every subscription/timer/observer in the effect's return.

## State management

Decision ladder — stop at the first sufficient level:
1. **Local state** (`useState`) in the component that owns it.
2. **Lift up** to the closest common parent.
3. **Context** for cross-cutting, low-frequency values (theme, auth session, locale).
4. **Library** (TanStack Query for server state, Zustand/Redux for complex client state) only when 1–3 demonstrably fail.

- Server state is not client state: TanStack Query (or equivalent) with explicit cache keys and invalidation — never copy server data into global stores.
- Derived state: compute during render or `useMemo`; never store it in state.

## TypeScript React

- Strict TS (see `typescript` skill): no `any`, no `as` casts on props/events without justification.
- Event types: `React.ChangeEvent<HTMLInputElement>` etc., or inline arrow inference where safe.
- Generic components where needed (lists, tables); `key` prop discipline — stable IDs, never array index for mutable lists.
- Refs: `useRef<HTMLDivElement | null>(null)` typed; callback refs for dynamic collections.

## Performance

- Measure before optimizing: React DevTools profiler / rendering counts.
- `memo`/`useMemo`/`useCallback` only where a measurement shows waste; stable references matter most for memoized children and effect deps.
- Lists: virtualization (react-window / TanStack Virtual) beyond ~200 visible-row-scale items.
- Code-split routes/heavy widgets with `React.lazy` + `Suspense`.
- No inline object/function literals passed to memoized children in hot paths.

## Accessibility (code-level)

- Semantic HTML first (`button` not clickable `div`); labels bound to inputs; aria only when semantics fall short.
- Keyboard: focus management for modals/menus (focus trap + restore), visible focus styles, Esc to close.
- Images: meaningful `alt`, `""` for decorative.

## Testing (React Testing Library)

- Query by **role/label/text** — the way users experience it; `getByRole` over `getByTestId` (testid only as last resort).
- Assert behavior and outcomes, not implementation details or state snapshots.
- `userEvent` over `fireEvent`; wrap async updates in `waitFor`/`findBy` — no fixed sleeps.
- Server state in tests: MSW at the network boundary; **never mock the component under test**.
- Coverage target: critical flows (auth, mutation, error states) — not a number for its own sake.

## Verification commands

```bash
tsc --noEmit
eslint .                      # react-hooks rules as errors
vitest run                    # or jest, per project
```

All exit 0 before "done".

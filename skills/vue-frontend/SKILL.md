---
name: vue-frontend
description: Professional Vue 3 frontend standards — Composition API, script setup, TypeScript, Pinia state, reactivity discipline, Vitest testing. Use for Vue, Vue 3, Nuxt-adjacent SPA, .vue SFC, Pinia tasks.
---

# Vue 3 Frontend Standards

Composition API only. The Options API is legacy — new code never uses it.

## Stack defaults

- **Vue 3.4+** with `<script setup lang="ts">` — TypeScript is not optional in new code
- **Vite** for build/dev; **Pinia** for shared state; **Vue Router 4** for navigation
- Vue Test Utils + Vitest for tests; no Jest unless the project already uses it

## Component rules

- Single-file components: `<script setup lang="ts">` → `<template>` → `<style scoped>` order.
- Props: typed with `defineProps<T>()` + `withDefaults`; never untyped props.
- Emits: typed with `defineEmits<T>()`; event names kebab-case in templates.
- Composition: prefer small components composed together over one component with boolean-flag "modes".
- Slots over render-prop-style configuration; scoped slots for data passing.
- `defineExpose` only when a parent truly needs it; refs are not a public API by default.

## Reactivity discipline (the Vue footguns)

- `ref` for primitives and reassignment; `reactive` for object groups — never mix reassignment patterns.
- **Destructuring a `reactive` object loses reactivity** — use `toRefs` or keep the object intact.
- Computed for derived state; `watch`/`watchEffect` only for side effects. Never mutate state inside computed.
- `watch` with explicit sources over `watchEffect` implicit tracking, unless the implicit set is the point.
- Template refs: `useTemplateRef` (Vue 3.5+) or typed `ref<HTMLInputElement | null>(null)`.
- Async data in composables (`useXxx`), not in components: loading/error/data state explicit, no silent failures.

## State management

- Local state first (`ref` in component) → shared-but-simple: provide/inject → app-wide: Pinia stores.
- Pinia: setup stores (`defineStore('x', () => {...})`) to match Composition API thinking; no class-style stores in new code.
- Server state is NOT Pinia state: cache/fetch libraries (or composables with explicit invalidation) — don't duplicate server data into stores.

## Template quality

- `v-for` always with stable `:key` (never index for mutable lists).
- `v-if`/`v-for` never on the same element.
- Semantic HTML + ARIA where needed; keyboard accessibility for interactive elements; visible focus states.
- `v-html` is a defect unless content is sanitized and commented.

## Testing

- Component tests via Vue Test Utils: assert on rendered output and user-visible behavior, not internal state.
- Vitest + `@vue/test-utils`; `flushPromises`/`waitFor` for async — no fixed sleeps.
- Pinia stores tested in isolation; composables tested as functions.
- **Mock policy:** mock the network boundary (MSW or fetch stubs), never the component under test.

## Verification commands

```bash
vue-tsc --noEmit        # type-check SFCs (or tsc if no SFCs)
eslint .                # must pass; vue3-recommended + ts config
vitest run
```

All exit 0 before "done". `any` in SFC scripts is forbidden (see `typescript` skill).

---
name: frontend-design
description: Guidance for distinctive, intentional visual design when building new UI or reshaping an existing one. Helps with aesthetic direction, typography, and making choices that don't read as templated defaults.
license: MIT
---

# Frontend Design Guidelines

## Design Principles

- **Distinctive over generic**: avoid default Tailwind/Bootstrap look; customize color scale, spacing, radii
- **Typography-first**: choose 1–2 font families, define scale (display, heading, body, caption), respect line-height
- **Intentional color**: semantic tokens (primary, secondary, surface, error, warning, success), dark mode from start
- **Space system**: 4px base unit, consistent scale (0, 1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32, 40, 48, 64)
- **Elevation**: 3–4 levels (flat, raised, modal, tooltip), consistent shadows
- **Motion**: 150–300ms transitions, respect `prefers-reduced-motion`, meaningful choreography

## Component Standards

- **Compound components** over props explosion (e.g., `<Select><Trigger/><Options/><Option/></Select>`)
- **Headless UI** for logic, style separately
- **Accessibility**: ARIA roles, keyboard nav, focus visible, color contrast (WCAG AA), screen reader labels
- **Internationalization**: no hardcoded strings, `i18n` keys from day one, RTL support

## File Structure

```
apps/frontend/
├── src/
│   ├── components/
│   │   ├── ui/          # primitives (Button, Input, Card)
│   │   ├── composite/   # patterns (FormField, DataTable)
│   │   └── layout/      # Header, Footer, Sidebar
│   ├── hooks/
│   ├── styles/
│   │   ├── tokens.css   # design tokens (colors, spacing, radii)
│   │   ├── globals.css  # reset, base, utilities
│   │   └── themes/      # light.css, dark.css
│   └── utils/
├── tests/
│   ├── visual/          # Playwright + pixelmatch
│   └── a11y/            # axe-core
└── package.json
```
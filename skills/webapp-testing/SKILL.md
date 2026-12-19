---
name: webapp-testing
description: Toolkit for interacting with and testing local web applications using Playwright. Supports verifying frontend functionality, debugging UI behavior, capturing browser screenshots, and viewing browser logs.
license: MIT
---

# Web App Testing with Playwright

## Test Structure

```
tests/
├── e2e/
│   ├── auth.spec.ts
│   ├── critical-paths.spec.ts
│   └── regression.spec.ts
├── integration/
│   ├── api.spec.ts
│   └── db.spec.ts
├── unit/
│   ├── components/
│   └── utils/
├── visual/
│   └── snapshots/
├── a11y/
│   └── axe.spec.ts
├── fixtures/
│   └── test-data.ts
└── playwright.config.ts
```

## Playwright Config

```ts
// playwright.config.ts
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [["html", { open: "never" }], ["json", { outputFile: "test-results.json" }]],
  use: {
    baseURL: "http://localhost:3000",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
    { name: "mobile-chrome", use: { ...devices["Pixel 5"] } },
    { name: "mobile-safari", use: { ...devices["iPhone 12"] } },
  ],
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 120000,
  },
});
```

## Test Patterns

### Page Object Model

```ts
// pages/LoginPage.ts
export class LoginPage {
  constructor(private page: Page) {}
  async goto() { await this.page.goto("/login"); }
  async login(email: string, password: string) {
    await this.page.fill('[data-testid="email"]', email);
    await this.page.fill('[data-testid="password"]', password);
    await this.page.click('[data-testid="submit"]');
  }
}
```

### Visual Regression

```ts
// visual/snapshots.spec.ts
import { expect } from "@playwright/test";
test("homepage matches baseline", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveScreenshot("homepage.png", { maxDiffPixels: 100 });
});
```

### Accessibility

```ts
// a11y/axe.spec.ts
import { injectAxe, checkA11y } from "axe-playwright";
test("page has no a11y violations", async ({ page }) => {
  await page.goto("/");
  await injectAxe(page);
  await checkA11y(page);
});
```

### Console/Network Logs

```ts
test("no console errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
  await page.goto("/");
  expect(errors).toHaveLength(0);
});
```

## Evidence Collection

- **Screenshots**: `await page.screenshot({ path: "evidence/step-1.png", fullPage: true })`
- **Traces**: `await context.tracing.start({ screenshots: true, snapshots: true })` → `await context.tracing.stop({ path: "trace.zip" })`
- **Test Results**: JSON reporter → `test-results.json` for CI integration

## Running Tests

```bash
# All tests
npx playwright test

# Headed mode for debugging
npx playwright test --headed

# Specific project
npx playwright test --project=chromium

# Update snapshots
npx playwright test --update-snapshots

# Generate report
npx playwright show-report
```
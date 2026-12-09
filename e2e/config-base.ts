// Shared Playwright config for the two e2e suites: the demo build (playwright.config.ts) and real
// mode on a throwaway SQLite database (playwright.real.config.ts). Each builds with its mode's env,
// because the mode flags are fixed at build time (next.config.ts). Both builds write .next.
import { devices, type PlaywrightTestConfig } from "@playwright/test";

export const E2E_PORT = { demo: 3100, real: 3101 } as const;

/** Signs the e2e server's staff cookies. Made up, test only: 48 characters. */
export const E2E_SESSION_SECRET = "e2e-only-session-secret-not-for-any-real-server!";

/** Every seeded staff member's password in the real-mode e2e database. */
export const E2E_STAFF_PASSWORD = "e2e-staff-password";

const webServers = {
  demo: {
    command: `npm run build && npm run start -- --port ${E2E_PORT.demo}`,
    env: { NEXT_PUBLIC_DEMO_MODE: "true" },
  },
  real: {
    // No --force-reset: db push only creates or updates the tables (and refuses data loss), and the
    // seed replaces every row, so each run starts from the same data.
    command: `npx prisma db push && npm run seed && npm run build && npm run start -- --port ${E2E_PORT.real}`,
    // Set explicitly, so a developer's .env cannot change the mode (Next and dotenv never override
    // a variable that is already set).
    env: {
      DATABASE_URL: "file:./e2e.db",
      NEXT_PUBLIC_DEMO_MODE: "false",
      SESSION_SECRET: E2E_SESSION_SECRET,
      SEED_STAFF_PASSWORD: E2E_STAFF_PASSWORD,
      PAYMENT_PROVIDER: "mock",
      ANTHROPIC_API_KEY: "",
    },
  },
} as const;

/**
 * One suite's config: e2e/<mode>.spec.ts against a production build of that mode on its own port.
 * PLAYWRIGHT_CHROMIUM_PATH points at an installed Chromium so Playwright never downloads one.
 */
export function e2eConfig(mode: "demo" | "real"): PlaywrightTestConfig {
  const port = E2E_PORT[mode];
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
  return {
    testDir: "e2e",
    testMatch: `${mode}.spec.ts`,
    workers: 1,
    retries: process.env.CI ? 1 : 0,
    reporter: "list",
    use: {
      baseURL: `http://localhost:${port}`,
      trace: "off",
      launchOptions: executablePath ? { executablePath } : {},
    },
    projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
    webServer: {
      ...webServers[mode],
      url: `http://localhost:${port}`,
      timeout: 300_000,
      reuseExistingServer: !process.env.CI,
    },
  };
}

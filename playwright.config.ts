import "dotenv/config";
import { defineConfig, devices } from "@playwright/test";
import { withDatabase } from "./scripts/prepare-test-db";
import { E2E_ADMIN } from "./tests/e2e/credentials";

const PORT = Number(process.env.E2E_PORT ?? 3100);
const LOCAL_URL = `http://localhost:${PORT}`;
const remoteUrl = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: "tests/e2e",
  // Tegen een echte omgeving alleen de rooktest. live-flow draait daar pas mee als er een account is opgegeven.
  testMatch: remoteUrl ? ["smoke.spec.ts", "live-flow.spec.ts"] : "*.spec.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: remoteUrl ?? LOCAL_URL,
    locale: "nl-NL",
    timezoneId: "Europe/Amsterdam",
    trace: "retain-on-failure",
    // Een knop die nooit verschijnt faalt zo na 15 seconden, niet pas als de hele test verloopt.
    actionTimeout: 15_000,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  // Draait tegen de productiebuild (npm run build vooraf) met een eigen, lege database crm_e2e.
  webServer: remoteUrl
    ? undefined
    : {
        command: "npx tsx scripts/prepare-test-db.ts crm_e2e && npm run start",
        url: `${LOCAL_URL}/login`,
        env: {
          PORT: String(PORT),
          DATABASE_URL: withDatabase(process.env.DATABASE_URL, "crm_e2e"),
          BETTER_AUTH_URL: LOCAL_URL,
          BETTER_AUTH_SECRET: "alleen-voor-e2e-tests-alleen-voor-e2e-tests",
          SEED_ADMIN_EMAIL: E2E_ADMIN.email,
          SEED_ADMIN_NAME: E2E_ADMIN.name,
          SEED_ADMIN_PASSWORD: E2E_ADMIN.temporaryPassword,
          DEMO_TWO_FACTOR: "true",
        },
        reuseExistingServer: false,
        timeout: 60_000,
      },
});

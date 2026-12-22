import path from "node:path";
import { defineConfig } from "vitest/config";

const alias = {
  "@": path.resolve(import.meta.dirname, "src"),
  // server-only gooit buiten de React-servercontext; in tests is dat niet nodig.
  "server-only": path.resolve(import.meta.dirname, "tests/stubs/server-only.ts"),
};

export default defineConfig({
  test: {
    projects: [
      { resolve: { alias }, test: { name: "unit", include: ["tests/unit/**/*.test.ts"], environment: "node" } },
      {
        resolve: { alias },
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          environment: "node",
          // Maakt de lege database crm_test; de tests raken de ontwikkeldatabase nooit aan.
          globalSetup: ["tests/helpers/global-setup.ts"],
          setupFiles: ["tests/helpers/setup-env.ts"],
          // Zo bereikt vi.mock("next/headers") ook de nextCookies-plugin, die in een Server Action de cookies zet.
          server: { deps: { inline: [/better-auth/] } },
          testTimeout: 20_000,
          hookTimeout: 20_000,
        },
      },
    ],
  },
});

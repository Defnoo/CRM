import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Tenantregels uit CLAUDE.md / ARCHITECTURE.md §2 en §4, automatisch bewaakt.
const BASE_CLIENT = ["@/server/db/client", "**/server/db/client"];
const RAW_SQL_MESSAGE =
  "Raw SQL is niet toegestaan. Gebruik de tenantclient; getypeerde SQL alleen in src/server/metrics en src/server/search (ARCHITECTURE.md §2.2).";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "src/generated/**",
    "playwright-report/**",
    "test-results/**",
  ]),

  // `const { weg, ...rest } = x` is de gewone manier om een veld weg te laten.
  { rules: { "@typescript-eslint/no-unused-vars": ["warn", { ignoreRestSiblings: true }] } },

  // 1. De kale Prisma-client alleen in context/, auth/, system/ (en db/ zelf).
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/server/db/**", "src/server/context/**", "src/server/auth/**", "src/server/system/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: BASE_CLIENT,
              message: "De kale Prisma-client is alleen voor src/server/context, auth en system. Gebruik ctx.db.",
            },
          ],
        },
      ],
    },
  },

  // 2. Componenten importeren uit src/server alleen Server Actions.
  {
    files: ["src/components/**/*.{ts,tsx}", "src/hooks/**/*.{ts,tsx}", "src/lib/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              // Regex in plaats van group: een "!"-uitzondering werkt niet binnen een uitgesloten map.
              regex: "(^@|/)/?server/(?!([^/]+/actions|auth/permissions)$)",
              message: "Componenten, hooks en lib importeren uit src/server alleen actions (en permissions).",
            },
          ],
        },
      ],
    },
  },

  // 3. Geen raw SQL, behalve in metrics/search (getypeerd) en system (healthcheck).
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/server/metrics/**", "src/server/search/**", "src/server/system/**", "src/server/db/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "MemberExpression[property.name=/^\\$(queryRaw|executeRaw|queryRawUnsafe|executeRawUnsafe|queryRawTyped)$/]",
          message: RAW_SQL_MESSAGE,
        },
      ],
    },
  },
]);

export default eslintConfig;

import "dotenv/config";
import { defineConfig } from "prisma/config";

// Migraties draaien als eigenaarsrol (crm_owner) via DATABASE_URL_MIGRATE.
// De app zelf verbindt als crm_app via DATABASE_URL. Zie ARCHITECTURE.md §2.2.
export default defineConfig({
  schema: "prisma/schema",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: process.env["DATABASE_URL_MIGRATE"] ?? process.env["DATABASE_URL"],
  },
});

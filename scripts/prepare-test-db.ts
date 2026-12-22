/**
 * Maakt een lege testdatabase met rollen en migraties: `tsx scripts/prepare-test-db.ts crm_test`.
 * Verwijdert de bestaande database met die naam. Werkt daarom alleen lokaal en alleen voor de vaste testnamen.
 */
import "dotenv/config";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { Client } from "pg";

const TEST_DATABASES = ["crm_test", "crm_e2e"];

/** Dezelfde url, maar dan naar een andere database. */
export function withDatabase(url: string | undefined, database: string): string {
  if (!url) throw new Error("Databasevariabelen ontbreken. Kopieer .env.example naar .env.");
  const result = new URL(url);
  result.pathname = `/${database}`;
  return result.toString();
}

export async function prepareTestDatabase(database: string): Promise<void> {
  if (!TEST_DATABASES.includes(database)) throw new Error(`Onbekende testdatabase: ${database}`);
  const adminUrl = withDatabase(process.env.DATABASE_URL_ADMIN, "postgres");
  if (!["localhost", "127.0.0.1"].includes(new URL(adminUrl).hostname)) {
    throw new Error("Testdatabases kunnen alleen lokaal worden aangemaakt.");
  }

  const client = new Client({ connectionString: adminUrl });
  await client.connect();
  try {
    await client.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
    await client.query(`CREATE DATABASE ${database}`);
  } finally {
    await client.end();
  }

  const env = {
    ...process.env,
    DATABASE_URL_ADMIN: withDatabase(process.env.DATABASE_URL_ADMIN, database),
    DATABASE_URL_MIGRATE: withDatabase(process.env.DATABASE_URL_MIGRATE, database),
    DATABASE_URL: withDatabase(process.env.DATABASE_URL, database),
  };
  const run = (script: string, ...args: string[]) =>
    execFileSync(process.execPath, [path.resolve(script), ...args], { env, stdio: ["ignore", "ignore", "inherit"] });
  run("node_modules/tsx/dist/cli.mjs", "scripts/db-setup-roles.ts", "--allow-createdb");
  run("node_modules/prisma/build/index.js", "migrate", "deploy");
  if (database === "crm_e2e") {
    run("node_modules/tsx/dist/cli.mjs", "prisma/seed/index.ts");
    run("node_modules/tsx/dist/cli.mjs", "--conditions=react-server", "prisma/seed/dev.ts");
  }
}

const requested = process.argv[1]?.includes("prepare-test-db") ? process.argv[2] : undefined;
if (requested) {
  prepareTestDatabase(requested).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}

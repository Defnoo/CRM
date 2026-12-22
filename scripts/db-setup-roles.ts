/**
 * Maakt de databaserollen crm_owner (migraties, eigenaar van de tabellen) en crm_app (de app:
 * alleen lezen/schrijven, geen BYPASSRLS) aan of werkt ze bij. Idempotent: mag vaker draaien.
 * Met CRM_BACKUP_PASSWORD komt daar crm_backup bij: alleen lezen, mét BYPASSRLS, uitsluitend voor pg_dump
 * (zonder BYPASSRLS weigert pg_dump tabellen met geforceerde RLS).
 *
 * Lokaal:   npm run db:setup -- --allow-createdb   (crm_owner mag dan een shadow-database maken)
 * Railway:  eenmalig met DATABASE_URL_ADMIN = de url van de standaardgebruiker postgres.
 *
 * Zie ARCHITECTURE.md §2.2. Dit script importeert bewust niets uit src/ (geen server-only).
 */
import "dotenv/config";
import { Client } from "pg";

const OWNER = "crm_owner";
const APP = "crm_app";
const BACKUP = "crm_backup";
/** Tabellen waar de app alleen mag lezen en toevoegen (ARCHITECTURE.md §1.1). */
const APPEND_ONLY_TABLES = ["LeadStageEvent", "AuditLog", "OutboxEvent"];

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`Omgevingsvariabele ${name} ontbreekt.`);
    process.exit(1);
  }
  return value;
}

async function main() {
  const adminUrl = required("DATABASE_URL_ADMIN");
  const ownerPassword = required("CRM_OWNER_PASSWORD");
  const appPassword = required("CRM_APP_PASSWORD");
  const backupPassword = process.env.CRM_BACKUP_PASSWORD;
  const allowCreateDb = process.argv.includes("--allow-createdb");

  const client = new Client({ connectionString: adminUrl });
  await client.connect();
  try {
    const { rows } = await client.query<{ db: string }>("SELECT current_database() AS db");
    const db = client.escapeIdentifier(rows[0].db);
    const lit = (value: string) => client.escapeLiteral(value);

    const ensureRole = async (role: string, password: string, extra: string) => {
      const exists = await client.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [role]);
      const verb = exists.rowCount ? "ALTER" : "CREATE";
      await client.query(`${verb} ROLE ${role} WITH LOGIN PASSWORD ${lit(password)} ${extra}`);
      console.log(`${verb === "CREATE" ? "Aangemaakt" : "Bijgewerkt"}: rol ${role}`);
    };

    await ensureRole(OWNER, ownerPassword, `NOSUPERUSER NOBYPASSRLS ${allowCreateDb ? "CREATEDB" : "NOCREATEDB"}`);
    await ensureRole(APP, appPassword, "NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE");
    if (backupPassword) {
      await ensureRole(BACKUP, backupPassword, "NOSUPERUSER BYPASSRLS NOCREATEDB NOCREATEROLE");
      await client.query(`GRANT pg_read_all_data TO ${BACKUP}`);
    }

    const statements = [
      // Extensies die een superuser nodig hebben, vooraf aanzetten.
      "CREATE EXTENSION IF NOT EXISTS pg_trgm",
      `GRANT CONNECT ON DATABASE ${db} TO ${OWNER}, ${APP}`,
      `ALTER SCHEMA public OWNER TO ${OWNER}`,
      "REVOKE CREATE ON SCHEMA public FROM PUBLIC",
      `GRANT USAGE ON SCHEMA public TO ${APP}`,
      // Rechten op alles wat crm_owner (via migraties) aanmaakt.
      `ALTER DEFAULT PRIVILEGES FOR ROLE ${OWNER} IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${APP}`,
      `ALTER DEFAULT PRIVILEGES FOR ROLE ${OWNER} IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ${APP}`,
      `ALTER DEFAULT PRIVILEGES FOR ROLE ${OWNER} IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO ${APP}`,
      // En op wat er eventueel al bestaat.
      `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${APP}`,
      `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${APP}`,
    ];
    for (const sql of statements) {
      await client.query(sql);
    }
    // De GRANT ON ALL TABLES hierboven geeft bij een herhaling te veel terug op deze tabellen.
    const { rows: appendOnly } = await client.query<{ table: string }>(
      "SELECT tablename AS table FROM pg_tables WHERE schemaname = 'public' AND tablename = ANY($1)",
      [APPEND_ONLY_TABLES],
    );
    for (const { table } of appendOnly) {
      await client.query(`REVOKE UPDATE, DELETE ON ${client.escapeIdentifier(table)} FROM ${APP}`);
    }
    console.log("Rechten ingesteld. De app moet verbinden als crm_app, migraties als crm_owner.");
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error("Instellen van de databaserollen is mislukt:", error instanceof Error ? error.message : error);
  process.exit(1);
});

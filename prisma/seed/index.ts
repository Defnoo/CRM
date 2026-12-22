/**
 * Maakt de eerste beheerder aan (ARCHITECTURE.md §2.7) uit SEED_ADMIN_EMAIL en SEED_ADMIN_PASSWORD.
 * Draait bij elke deploy, maar doet niets zodra er een beheerder is. Het wachtwoord is tijdelijk:
 * bij de eerste login moet het gewijzigd worden. Daarna horen de SEED_ADMIN_*-variabelen weg.
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "better-auth/crypto";
import { PrismaClient } from "../../src/generated/prisma/client";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "../../src/lib/constants";

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL ontbreekt.");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    if (await prisma.user.findFirst({ where: { role: "admin" }, select: { id: true } })) {
      console.log("Seed: er is al een beheerder, niets gedaan.");
      return;
    }
    const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
    const password = process.env.SEED_ADMIN_PASSWORD;
    if (!email || !password) {
      console.log("Seed: SEED_ADMIN_EMAIL en SEED_ADMIN_PASSWORD zijn niet ingesteld, geen beheerder aangemaakt.");
      return;
    }
    if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
      throw new Error(`SEED_ADMIN_PASSWORD moet ${PASSWORD_MIN_LENGTH} tot ${PASSWORD_MAX_LENGTH} tekens hebben.`);
    }
    const hash = await hashPassword(password);
    await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { email, name: process.env.SEED_ADMIN_NAME || "Beheerder", role: "admin", mustChangePassword: true },
        select: { id: true },
      });
      await tx.account.create({
        data: { userId: user.id, accountId: user.id, providerId: "credential", password: hash },
      });
    });
    console.log("Seed: beheerder aangemaakt.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  // Alleen onze eigen meldingen tonen: Prisma zet het e-mailadres in de foutmelding.
  const code = (error as { code?: string }).code;
  console.error("Seed mislukt:", code ? `databasefout ${code}` : error instanceof Error ? error.message : "onbekend");
  process.exit(1);
});

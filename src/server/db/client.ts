import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { serverEnv } from "@/env";

/**
 * De kale Prisma-client, verbonden als crm_app.
 *
 * Mag ALLEEN geïmporteerd worden door src/server/context, src/server/auth en src/server/system
 * (afgedwongen door ESLint). Alle andere code gebruikt de tenant-gebonden client uit de OrgContext.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createClient(): PrismaClient {
  const adapter = new PrismaPg({ connectionString: serverEnv().DATABASE_URL });
  return new PrismaClient({ adapter });
}

export function basePrisma(): PrismaClient {
  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = createClient();
  }
  return globalForPrisma.prisma;
}

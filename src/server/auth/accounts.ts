import "server-only";
import { basePrisma } from "@/server/db/client";
import { getAuth } from "./auth";
import type { AssignableRole } from "./permissions";
import { generateTemporaryPassword } from "./temporary-password";

/**
 * Accounts met een tijdelijk wachtwoord (ARCHITECTURE.md §2.7).
 *
 * Bewust rechtstreeks in één transactie en niet via losse aanroepen van de admin-API van Better Auth:
 * anders kan er een account zonder lidmaatschap ontstaan, of een nieuw wachtwoord terwijl oude sessies
 * blijven werken. Het hashen doet Better Auth zelf. De aanroeper controleert de rechten.
 * Het wachtwoord wordt alleen teruggegeven: nooit loggen of opslaan.
 */
async function hashPassword(password: string): Promise<string> {
  const { password: hasher } = await getAuth().$context;
  return hasher.hash(password);
}

export function findUserIdByEmail(email: string): Promise<{ id: string } | null> {
  return basePrisma().user.findUnique({ where: { email }, select: { id: true } });
}

export async function createMemberAccount(input: {
  organizationId: string;
  name: string;
  email: string;
  role: AssignableRole;
}): Promise<{ userId: string; temporaryPassword: string }> {
  const temporaryPassword = generateTemporaryPassword();
  const password = await hashPassword(temporaryPassword);

  const userId = await basePrisma().$transaction(async (tx) => {
    const user = await tx.user.create({
      data: { name: input.name, email: input.email, role: "user", mustChangePassword: true },
      select: { id: true },
    });
    await tx.account.create({
      data: { userId: user.id, accountId: user.id, providerId: "credential", password },
    });
    await tx.member.create({
      data: { organizationId: input.organizationId, userId: user.id, role: input.role },
    });
    return user.id;
  });
  return { userId, temporaryPassword };
}

/** Nieuw tijdelijk wachtwoord; alle sessies van de gebruiker vervallen direct. */
export async function resetToTemporaryPassword(userId: string): Promise<{ temporaryPassword: string }> {
  const temporaryPassword = generateTemporaryPassword();
  const password = await hashPassword(temporaryPassword);

  await basePrisma().$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { mustChangePassword: true } });
    await tx.account.update({
      where: { providerId_accountId: { providerId: "credential", accountId: userId } },
      data: { password },
    });
    await tx.session.deleteMany({ where: { userId } });
  });
  return { temporaryPassword };
}

export async function clearMustChangePassword(userId: string): Promise<void> {
  await basePrisma().user.update({ where: { id: userId }, data: { mustChangePassword: false } });
}

export async function setLastOrganization(userId: string, organizationId: string): Promise<void> {
  await basePrisma().user.update({ where: { id: userId }, data: { lastOrganizationId: organizationId } });
}

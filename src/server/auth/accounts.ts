import "server-only";
import { basePrisma } from "@/server/db/client";
import { setTenant } from "@/server/db/tenant-client";
import { createRecorder, type RecordEntry } from "@/server/recorder";
import { getAuth } from "./auth";
import type { AssignableRole, OrgRole } from "./permissions";
import { generateTemporaryPassword } from "./temporary-password";

/**
 * Accounts met een tijdelijk wachtwoord (ARCHITECTURE.md §2.7).
 *
 * Bewust rechtstreeks in één transactie en niet via losse aanroepen van de admin-API van Better Auth:
 * anders kan er een account zonder lidmaatschap ontstaan, of een nieuw wachtwoord terwijl oude sessies
 * blijven werken. Het hashen doet Better Auth zelf. De aanroeper controleert de rechten.
 * Het wachtwoord wordt alleen teruggegeven: nooit loggen of opslaan.
 */
type Actor = { organizationId: string; userId: string; role: OrgRole };
type BaseTransaction = Parameters<Parameters<ReturnType<typeof basePrisma>["$transaction"]>[0]>[0];

/** De auditregel hoort in dezelfde transactie als de accountwijziging. */
async function audit(tx: BaseTransaction, { organizationId, userId, role }: Actor, entry: RecordEntry) {
  await setTenant(tx, { organizationId, role });
  await createRecorder(tx, organizationId, { type: "USER", userId })(entry);
}

async function hashPassword(password: string): Promise<string> {
  const { password: hasher } = await getAuth().$context;
  return hasher.hash(password);
}

export function findUserIdByEmail(email: string): Promise<{ id: string } | null> {
  return basePrisma().user.findUnique({ where: { email }, select: { id: true } });
}

export async function createMemberAccount(
  actor: Actor,
  input: { name: string; email: string; role: AssignableRole },
): Promise<{ temporaryPassword: string }> {
  const temporaryPassword = generateTemporaryPassword();
  const password = await hashPassword(temporaryPassword);

  await basePrisma().$transaction(async (tx) => {
    const user = await tx.user.create({
      data: { name: input.name, email: input.email, role: "user", mustChangePassword: true },
      select: { id: true },
    });
    await tx.account.create({
      data: { userId: user.id, accountId: user.id, providerId: "credential", password },
    });
    const member = await tx.member.create({
      data: { organizationId: actor.organizationId, userId: user.id, role: input.role },
      select: { id: true },
    });
    await audit(tx, actor, {
      action: "member.added",
      entityType: "Member",
      entityId: member.id,
      changes: { userId: [null, user.id], role: [null, input.role] },
    });
  });
  return { temporaryPassword };
}

/**
 * Nieuw tijdelijk wachtwoord; alle sessies van de gebruiker vervallen direct. Tweestapsverificatie gaat uit, anders
 * komt iemand die ook zijn telefoon kwijt is er niet meer in.
 */
export async function resetToTemporaryPassword(
  actor: Actor,
  { memberId, userId }: { memberId: string; userId: string },
): Promise<{ temporaryPassword: string }> {
  const temporaryPassword = generateTemporaryPassword();
  const password = await hashPassword(temporaryPassword);

  await basePrisma().$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { mustChangePassword: true, twoFactorEnabled: false } });
    await tx.twoFactor.deleteMany({ where: { userId } });
    await tx.account.update({
      where: { providerId_accountId: { providerId: "credential", accountId: userId } },
      data: { password },
    });
    await tx.session.deleteMany({ where: { userId } });
    await audit(tx, actor, { action: "member.password_reset", entityType: "Member", entityId: memberId });
  });
  return { temporaryPassword };
}

export async function clearMustChangePassword(userId: string): Promise<void> {
  await basePrisma().user.update({ where: { id: userId }, data: { mustChangePassword: false } });
}

export async function setLastOrganization(userId: string, organizationId: string): Promise<void> {
  await basePrisma().user.update({ where: { id: userId }, data: { lastOrganizationId: organizationId } });
}

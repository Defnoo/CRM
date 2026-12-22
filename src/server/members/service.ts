import "server-only";
import { createMemberAccount, findUserIdByEmail, resetToTemporaryPassword } from "@/server/auth/accounts";
import type { AssignableRole } from "@/server/auth/permissions";
import { AppError, isUniqueViolation, MESSAGES } from "@/server/context/errors";
import type { OrgContext } from "@/server/context/org-context";

export type AddMemberResult = { kind: "created"; temporaryPassword: string } | { kind: "linked" };

const alreadyMember = () =>
  new AppError(MESSAGES.invalidInput, { email: "Deze persoon is al lid van deze organisatie" });

/** Nieuw e-mailadres → account met tijdelijk wachtwoord. Bestaand account → alleen het lidmaatschap. */
export async function addMember(
  ctx: OrgContext,
  input: { name: string; email: string; role: AssignableRole },
): Promise<AddMemberResult> {
  const organizationId = ctx.organization.id;
  const existing = await findUserIdByEmail(input.email);
  try {
    if (existing) {
      await ctx.db.member.create({ data: { organizationId, userId: existing.id, role: input.role } });
      return { kind: "linked" };
    }
    const { temporaryPassword } = await createMemberAccount({ organizationId, ...input });
    return { kind: "created", temporaryPassword };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    if (existing) throw alreadyMember();
    throw new AppError("Dit account is net door iemand anders aangemaakt. Probeer het opnieuw.");
  }
}

/** Zoekt het lid binnen de organisatie. Een eigenaar valt buiten het ledenbeheer (PRD §2.1). */
async function findManageableMember(ctx: OrgContext, memberId: string) {
  const member = await ctx.db.member.findUnique({
    where: { id: memberId },
    select: { id: true, role: true, userId: true, user: { select: { role: true } } },
  });
  if (!member) throw new AppError("Dit lid bestaat niet (meer).");
  if (member.role === "owner") throw new AppError("Een eigenaar kan hier niet worden gewijzigd.");
  return member;
}

export async function updateMemberRole(ctx: OrgContext, input: { memberId: string; role: AssignableRole }) {
  const member = await findManageableMember(ctx, input.memberId);
  await ctx.db.member.update({ where: { id: member.id }, data: { role: input.role } });
}

/** V2/V3: eerst leads en open taken overdragen; de tenant-FK's naar member dwingen dat dan af. */
export async function removeMember(ctx: OrgContext, input: { memberId: string }) {
  const member = await findManageableMember(ctx, input.memberId);
  await ctx.db.member.delete({ where: { id: member.id } });
}

export async function resetMemberPassword(ctx: OrgContext, input: { memberId: string }) {
  const member = await findManageableMember(ctx, input.memberId);
  // Het account van een beheerder geeft toegang tot alle klanten en is hier dus niet te resetten.
  if (member.user.role === "admin")
    throw new AppError("Het wachtwoord van een beheerder kan hier niet worden gereset.");
  return resetToTemporaryPassword(member.userId);
}

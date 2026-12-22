import "server-only";
import { createMemberAccount, findUserIdByEmail, resetToTemporaryPassword } from "@/server/auth/accounts";
import type { AssignableRole } from "@/server/auth/permissions";
import { AppError, isUniqueViolation, MESSAGES } from "@/server/context/errors";
import type { OrgContext } from "@/server/context/org-context";
import type { TenantDb } from "@/server/db/tenant-client";
import { transferLeads } from "@/server/leads/service";
import type { RecordFn } from "@/server/recorder";
import { transferTasks } from "@/server/tasks/service";

export type AddMemberResult = { kind: "created"; temporaryPassword: string } | { kind: "linked" };

const actorOf = (ctx: OrgContext) => ({
  organizationId: ctx.organization.id,
  userId: ctx.actor.userId,
  role: ctx.actor.role,
});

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
      await ctx.transaction(async (tx, record) => {
        const member = await tx.member.create({
          data: { organizationId, userId: existing.id, role: input.role },
          select: { id: true },
        });
        await record({
          action: "member.added",
          entityType: "Member",
          entityId: member.id,
          changes: { userId: [null, existing.id], role: [null, input.role] },
        });
      });
      return { kind: "linked" };
    }
    const { temporaryPassword } = await createMemberAccount(actorOf(ctx), input);
    return { kind: "created", temporaryPassword };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    if (existing) throw alreadyMember();
    throw new AppError("Dit account is net door iemand anders aangemaakt. Probeer het opnieuw.");
  }
}

/** Zoekt het lid binnen de organisatie. Een eigenaar valt buiten het ledenbeheer (PRD §2.1). */
async function findManageableMember(db: TenantDb, memberId: string) {
  const member = await db.member.findUnique({
    where: { id: memberId },
    select: { id: true, role: true, userId: true, user: { select: { role: true, name: true } } },
  });
  if (!member) throw new AppError("Dit lid bestaat niet (meer).");
  if (member.role === "owner") throw new AppError("Een eigenaar kan hier niet worden gewijzigd.");
  return member;
}

/**
 * Leads en taken horen altijd bij iemand die ze mag bewerken. Verliest iemand dat recht, dan gaan ze in
 * dezelfde transactie naar een ander lid.
 */
async function handOverWork(
  tx: TenantDb,
  record: RecordFn,
  member: { userId: string; user: { name: string } },
  transferToUserId?: string,
) {
  const hasLeads = await tx.lead.findFirst({
    where: { ownerId: member.userId, deletedAt: undefined },
    select: { id: true },
  });
  const hasTasks = await tx.task.findFirst({ where: { assigneeId: member.userId }, select: { id: true } });
  if (!hasLeads && !hasTasks) return;
  if (!transferToUserId) {
    throw new AppError(`${member.user.name} heeft nog leads of taken. Kies wie ze overneemt.`, {
      transferToUserId: "Kies wie ze overneemt",
    });
  }
  await transferLeads(tx, record, { userId: member.userId, name: member.user.name }, transferToUserId);
  await transferTasks(tx, record, member.userId, transferToUserId);
}

export async function updateMemberRole(
  ctx: OrgContext,
  input: { memberId: string; role: AssignableRole; transferToUserId?: string },
) {
  await ctx.transaction(async (tx, record) => {
    const member = await findManageableMember(tx, input.memberId);
    if (member.role === input.role) return;
    if (input.role === "viewer") await handOverWork(tx, record, member, input.transferToUserId);
    await tx.member.update({ where: { id: member.id }, data: { role: input.role } });
    await record({
      action: "member.role_changed",
      entityType: "Member",
      entityId: member.id,
      changes: { role: [member.role, input.role] },
    });
  });
}

export async function removeMember(ctx: OrgContext, input: { memberId: string; transferToUserId?: string }) {
  await ctx.transaction(async (tx, record) => {
    const member = await findManageableMember(tx, input.memberId);
    await handOverWork(tx, record, member, input.transferToUserId);
    await tx.member.delete({ where: { id: member.id } });
    await record({
      action: "member.removed",
      entityType: "Member",
      entityId: member.id,
      changes: { userId: [member.userId, null], role: [member.role, null] },
    });
  });
}

export async function resetMemberPassword(ctx: OrgContext, input: { memberId: string }) {
  const member = await findManageableMember(ctx.db, input.memberId);
  // Het account van een beheerder geeft toegang tot alle klanten en is hier dus niet te resetten.
  if (member.user.role === "admin") {
    throw new AppError("Het wachtwoord van een beheerder kan hier niet worden gereset.");
  }
  return resetToTemporaryPassword(actorOf(ctx), { memberId: member.id, userId: member.userId });
}

import "server-only";
import { isOrgRole, type OrgRole } from "@/server/auth/permissions";
import type { OrgContext } from "@/server/context/org-context";

export type MemberRow = {
  id: string;
  name: string;
  email: string;
  role: OrgRole;
  isSelf: boolean;
  mustChangePassword: boolean;
  createdAt: Date;
  userId: string;
  /** Inclusief verwijderde leads: ook die moeten worden overgedragen. */
  ownsLeads: boolean;
};

const ROLE_ORDER: Record<OrgRole, number> = { owner: 0, editor: 1, viewer: 2 };

export async function listMembers(ctx: OrgContext): Promise<MemberRow[]> {
  const members = await ctx.db.member.findMany({
    select: {
      id: true,
      role: true,
      createdAt: true,
      ownedLeads: { take: 1, select: { id: true } },
      user: { select: { id: true, name: true, email: true, mustChangePassword: true } },
    },
  });
  return members
    .flatMap(({ user, role, ownedLeads, ...member }) =>
      isOrgRole(role)
        ? [
            {
              ...member,
              role,
              userId: user.id,
              ownsLeads: ownedLeads.length > 0,
              name: user.name,
              email: user.email,
              mustChangePassword: user.mustChangePassword,
              isSelf: user.id === ctx.actor.userId,
            },
          ]
        : [],
    )
    .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.name.localeCompare(b.name, "nl"));
}

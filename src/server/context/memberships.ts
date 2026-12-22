import "server-only";
import { cache } from "react";
import { isOrgRole, type OrgRole } from "@/server/auth/permissions";
import { basePrisma } from "@/server/db/client";

export type Membership = { slug: string; name: string; role: OrgRole; organizationId: string; isArchived: boolean };

/** De organisaties van een gebruiker, op naam. Voor de wisselaar en de startpagina. */
export const listMemberships = cache(async (userId: string): Promise<Membership[]> => {
  const members = await basePrisma().member.findMany({
    where: { userId },
    select: { role: true, organization: { select: { id: true, slug: true, name: true, archivedAt: true } } },
  });
  return members
    .flatMap(({ role, organization }) =>
      isOrgRole(role)
        ? [
            {
              slug: organization.slug,
              name: organization.name,
              role,
              organizationId: organization.id,
              isArchived: organization.archivedAt !== null,
            },
          ]
        : [],
    )
    .sort((a, b) => a.name.localeCompare(b.name, "nl"));
});

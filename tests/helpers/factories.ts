import { randomUUID } from "node:crypto";
import type { OrgRole } from "@/server/auth/permissions";
import type { SessionUser } from "@/server/auth/session";
import { loadOrgContext, type OrgContext } from "@/server/context/org-context";
import { basePrisma } from "@/server/db/client";
import { provisionOrganization } from "@/server/system/org-provisioning";

const unique = () => randomUUID().slice(0, 8);

export async function createUser(overrides: { role?: "admin" | "user"; mustChangePassword?: boolean } = {}) {
  const user = await basePrisma().user.create({
    data: { name: `Test ${unique()}`, email: `${randomUUID()}@example.test`, ...overrides },
  });
  const sessionUser: SessionUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    isPlatformAdmin: user.role === "admin",
    mustChangePassword: user.mustChangePassword,
    hasTwoFactor: user.role === "admin",
    mustSetUpTwoFactor: false,
    lastOrganizationId: null,
  };
  return sessionUser;
}

export async function addToOrganization(organizationId: string, userId: string, role: OrgRole) {
  return basePrisma().member.create({ data: { organizationId, userId, role } });
}

/** Een nieuw lid met zijn eigen context binnen een bestaande organisatie. */
export async function createMemberContext(ctx: OrgContext, role: OrgRole): Promise<OrgContext> {
  const user = await createUser();
  await addToOrganization(ctx.organization.id, user.id, role);
  const memberContext = await loadOrgContext(user, ctx.organization.slug);
  if (!memberContext) throw new Error("Context ontbreekt");
  return memberContext;
}

/** Organisatie met een platform-admin als eigenaar, plus diens context. */
export async function createOrganization(): Promise<{ owner: SessionUser; ctx: OrgContext }> {
  const owner = await createUser({ role: "admin" });
  const { slug } = await provisionOrganization({
    name: `Org ${unique()}`,
    slug: `org-${unique()}`,
    ownerUserId: owner.id,
  });
  const ctx = await loadOrgContext(owner, slug);
  if (!ctx) throw new Error("Context ontbreekt");
  return { owner, ctx };
}

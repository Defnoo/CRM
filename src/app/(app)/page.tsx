import { redirect } from "next/navigation";
import { orgPath } from "@/lib/routes";
import { requireUser } from "@/server/auth/session";
import { listMemberships } from "@/server/context/memberships";

/** Startpunt na het inloggen: de laatst gebruikte organisatie, anders de eerste. */
export default async function HomePage() {
  const user = await requireUser();
  const memberships = await listMemberships(user.id);
  const target =
    memberships.find((membership) => membership.organizationId === user.lastOrganizationId) ??
    memberships.find((membership) => !membership.isArchived) ??
    memberships[0];
  redirect(target ? orgPath(target.slug) : "/geen-organisatie");
}

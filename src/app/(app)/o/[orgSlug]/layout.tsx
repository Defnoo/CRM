import type { Metadata } from "next";
import { after } from "next/server";
import { AppShell } from "@/components/shell/app-shell";
import { setLastOrganization } from "@/server/auth/accounts";
import { requireUser } from "@/server/auth/session";
import { listMemberships } from "@/server/context/memberships";
import { requireOrgPage } from "@/server/context/org-context";

type Props = LayoutProps<"/o/[orgSlug]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { organization } = await requireOrgPage((await params).orgSlug);
  return { title: { template: `%s · ${organization.name}`, default: organization.name } };
}

export default async function OrgLayout({ params, children }: Props) {
  const ctx = await requireOrgPage((await params).orgSlug);
  const user = await requireUser();
  const memberships = await listMemberships(user.id);

  if (user.lastOrganizationId !== ctx.organization.id) {
    after(() => setLastOrganization(user.id, ctx.organization.id));
  }

  return (
    <AppShell
      user={user}
      organizations={memberships}
      current={{ slug: ctx.organization.slug, canManageSettings: ctx.can("settings", "manage") }}
    >
      {children}
    </AppShell>
  );
}

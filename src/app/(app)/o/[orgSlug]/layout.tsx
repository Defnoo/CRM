import type { Metadata } from "next";
import { after } from "next/server";
import { QuickLeadProvider } from "@/components/leads/quick-lead";
import { OrgProvider } from "@/components/org/org-provider";
import { AppShell } from "@/components/shell/app-shell";
import { setLastOrganization } from "@/server/auth/accounts";
import { requireUser } from "@/server/auth/session";
import { listMemberships } from "@/server/context/memberships";
import { requireOrgPage } from "@/server/context/org-context";
import { getLeadOptions } from "@/server/leads/queries";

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

  const { organization, actor } = ctx;
  return (
    <OrgProvider
      key={organization.id}
      org={{
        slug: organization.slug,
        timezone: organization.timezone,
        isArchived: organization.archivedAt !== null,
        user: { id: actor.userId, role: actor.role, isPlatformAdmin: actor.isPlatformAdmin },
        options: await getLeadOptions(ctx),
      }}
    >
      <QuickLeadProvider>
        <AppShell
          user={user}
          organizations={memberships}
          current={{ slug: ctx.organization.slug, canManageSettings: ctx.can("settings", "manage") }}
        >
          {children}
        </AppShell>
      </QuickLeadProvider>
    </OrgProvider>
  );
}

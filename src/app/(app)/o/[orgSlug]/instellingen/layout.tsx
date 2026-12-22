import { Page } from "@/components/shell/page";
import { SettingsNav } from "@/components/settings/settings-nav";
import { requireOrgPage } from "@/server/context/org-context";

export default async function SettingsLayout({ params, children }: LayoutProps<"/o/[orgSlug]/instellingen">) {
  const ctx = await requireOrgPage((await params).orgSlug, ["settings", "manage"]);
  return (
    <Page title="Instellingen">
      <SettingsNav orgSlug={ctx.organization.slug} canManageMembers={ctx.can("member", "invite")} />
      {children}
    </Page>
  );
}

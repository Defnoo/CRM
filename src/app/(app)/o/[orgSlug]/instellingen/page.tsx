import type { Metadata } from "next";
import { ArchiveCard } from "@/components/settings/archive-card";
import { GeneralSettingsForm } from "@/components/settings/general-settings-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireOrgPage } from "@/server/context/org-context";

export const metadata: Metadata = { title: "Instellingen" };

export default async function GeneralSettingsPage({ params }: PageProps<"/o/[orgSlug]/instellingen">) {
  const { organization, can } = await requireOrgPage((await params).orgSlug, ["settings", "manage"]);
  const { name, slug } = organization;
  const isArchived = organization.archivedAt !== null;
  return (
    <>
      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>Algemeen</CardTitle>
        </CardHeader>
        <CardContent>
          <GeneralSettingsForm key={slug} name={name} slug={slug} isReadOnly={isArchived} />
        </CardContent>
      </Card>
      {can("organization", "archive") && <ArchiveCard orgSlug={slug} name={name} isArchived={isArchived} />}
    </>
  );
}

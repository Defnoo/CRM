import type { Metadata } from "next";
import { GeneralSettingsForm } from "@/components/settings/general-settings-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireOrgPage } from "@/server/context/org-context";

export const metadata: Metadata = { title: "Instellingen" };

export default async function GeneralSettingsPage({ params }: PageProps<"/o/[orgSlug]/instellingen">) {
  const { organization } = await requireOrgPage((await params).orgSlug, ["settings", "manage"]);
  return (
    <Card className="max-w-xl">
      <CardHeader>
        <CardTitle>Algemeen</CardTitle>
      </CardHeader>
      <CardContent>
        <GeneralSettingsForm key={organization.slug} name={organization.name} slug={organization.slug} />
      </CardContent>
    </Card>
  );
}

import type { Metadata } from "next";
import { ImportWizard } from "@/components/import/import-wizard";
import { Page } from "@/components/shell/page";
import { requireOrgPage } from "@/server/context/org-context";

export const metadata: Metadata = { title: "Import" };

export default async function ImportPage({ params }: PageProps<"/o/[orgSlug]/import">) {
  await requireOrgPage((await params).orgSlug, ["import", "create"]);
  return (
    <Page title="Import">
      <ImportWizard />
    </Page>
  );
}

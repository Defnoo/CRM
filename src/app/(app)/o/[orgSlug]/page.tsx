import { redirect } from "next/navigation";
import { orgPath } from "@/lib/routes";
import { requireOrgPage } from "@/server/context/org-context";

export default async function OrgIndexPage({ params }: PageProps<"/o/[orgSlug]">) {
  const { organization } = await requireOrgPage((await params).orgSlug);
  redirect(orgPath(organization.slug));
}

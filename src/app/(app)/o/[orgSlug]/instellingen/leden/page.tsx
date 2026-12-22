import type { Metadata } from "next";
import { AddMemberDialog } from "@/components/settings/add-member-dialog";
import { MemberList } from "@/components/settings/member-list";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireOrgPage } from "@/server/context/org-context";
import { listMembers } from "@/server/members/queries";

export const metadata: Metadata = { title: "Leden" };

export default async function MembersPage({ params }: PageProps<"/o/[orgSlug]/instellingen/leden">) {
  const ctx = await requireOrgPage((await params).orgSlug, ["member", "invite"]);
  const members = await listMembers(ctx);
  return (
    <Card className="max-w-4xl">
      <CardHeader>
        <CardTitle>Leden</CardTitle>
        <CardDescription>Wie toegang heeft tot {ctx.organization.name}.</CardDescription>
        <CardAction>{!ctx.organization.archivedAt && <AddMemberDialog orgSlug={ctx.organization.slug} />}</CardAction>
      </CardHeader>
      <CardContent>
        <MemberList orgSlug={ctx.organization.slug} members={members} />
      </CardContent>
    </Card>
  );
}

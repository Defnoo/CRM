import type { Metadata } from "next";
import { Page } from "@/components/shell/page";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireOrgPage } from "@/server/context/org-context";
import { listStages } from "@/server/pipeline/queries";

export const metadata: Metadata = { title: "Dashboard" };

/** Voorlopig: de echte cijfers komen in fase V6. */
export default async function DashboardPage({ params }: PageProps<"/o/[orgSlug]/dashboard">) {
  const ctx = await requireOrgPage((await params).orgSlug);
  const stages = await listStages(ctx);
  return (
    <Page title="Dashboard">
      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>{ctx.organization.name}</CardTitle>
          <CardDescription>
            Voeg leads toe met de knop “+ Lead” of de toets N. Plan opvolging bij Taken. De cijfers volgen. De fases van
            je pipeline:
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="flex flex-wrap gap-2" aria-label="Fases">
            {stages.map((stage) => (
              <li key={stage.id} className="flex items-center gap-2 rounded-md border px-2.5 py-1 text-sm">
                <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: stage.color }} />
                {stage.name}
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
    </Page>
  );
}

import type { Metadata } from "next";
import { TrashTable } from "@/components/settings/trash-table";
import { Pagination } from "@/components/shared/pagination";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TRASH_DAYS } from "@/lib/constants";
import { countLeads } from "@/lib/leads";
import { orgPath } from "@/lib/routes";
import { requireOrgPage } from "@/server/context/org-context";
import { listTrash } from "@/server/leads/queries";

export const metadata: Metadata = { title: "Prullenbak" };

export default async function TrashPage({ params, searchParams }: PageProps<"/o/[orgSlug]/instellingen/prullenbak">) {
  const ctx = await requireOrgPage((await params).orgSlug, ["settings", "manage"]);
  const { total, page, pageCount, leads } = await listTrash(ctx, parseInt(String((await searchParams).pagina)) || 1);
  const base = orgPath(ctx.organization.slug, "instellingen/prullenbak");
  return (
    <Card className="max-w-4xl">
      <CardHeader>
        <CardTitle>Prullenbak</CardTitle>
        <CardDescription>
          Verwijderde leads blijven hier {TRASH_DAYS} dagen, met hun tijdlijn en taken. Daarna worden ze definitief
          verwijderd.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {total === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">De prullenbak is leeg.</p>
        ) : (
          <>
            <TrashTable leads={leads} />
            <Pagination page={page} pageCount={pageCount} hrefFor={(target) => `${base}?pagina=${target}`}>
              {countLeads(total)}
            </Pagination>
          </>
        )}
      </CardContent>
    </Card>
  );
}

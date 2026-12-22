import type { Metadata } from "next";
import Link from "next/link";
import { LeadFilters } from "@/components/leads/lead-filters";
import { LeadSelectionProvider } from "@/components/leads/lead-selection";
import { LeadTable } from "@/components/leads/lead-table";
import { NewLeadButton } from "@/components/leads/quick-lead";
import { Page } from "@/components/shell/page";
import { Button } from "@/components/ui/button";
import { hasLeadFilters, loadLeadFilters, serializeLeadFilters } from "@/lib/lead-filters";
import { orgPath } from "@/lib/routes";
import { requireOrgPage } from "@/server/context/org-context";
import { listLeads } from "@/server/leads/queries";

export const metadata: Metadata = { title: "Leads" };

export default async function LeadsPage({ params, searchParams }: PageProps<"/o/[orgSlug]/leads">) {
  const ctx = await requireOrgPage((await params).orgSlug, ["lead", "read"]);
  const filters = await loadLeadFilters(searchParams);
  const result = await listLeads(ctx, filters);
  const isFiltered = hasLeadFilters(filters);
  const canImport = ctx.can("import", "create");

  return (
    <Page title="Leads">
      {(isFiltered || result.total > 0) && <LeadFilters />}
      {result.total > 0 ? (
        <LeadSelectionProvider key={serializeLeadFilters({ ...filters, pagina: null, sorteer: null, richting: null })}>
          <LeadTable
            orgSlug={ctx.organization.slug}
            timezone={ctx.organization.timezone}
            filters={filters}
            canSelect={ctx.can("lead", "bulk") && !ctx.organization.archivedAt}
            canExport={ctx.can("lead", "export")}
            {...result}
          />
        </LeadSelectionProvider>
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed py-16 text-center">
          <p className="font-medium">{isFiltered ? "Geen leads gevonden" : "Nog geen leads"}</p>
          <p className="text-sm text-muted-foreground">
            {isFiltered
              ? "Pas de filters aan of wis ze."
              : canImport
                ? "Voeg je eerste lead toe of importeer een bestand."
                : "Hier komen alle leads van deze klant."}
          </p>
          {!isFiltered && (
            <div className="flex gap-2">
              <NewLeadButton />
              {canImport && (
                <Button asChild size="sm" variant="outline">
                  <Link href={orgPath(ctx.organization.slug, "import")}>Importeren</Link>
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </Page>
  );
}

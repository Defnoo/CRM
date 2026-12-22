import type { NextRequest } from "next/server";
import { today } from "@/lib/dates";
import { loadLeadFilters } from "@/lib/lead-filters";
import { leadsToCsv } from "@/lib/leads-csv";
import { requireOrgPage } from "@/server/context/org-context";
import { findLeadsForExport } from "@/server/leads/queries";
import { recordExport } from "@/server/leads/service";

/** Download van de (gefilterde) leadlijst als CSV. Lezen, dus ook in een gearchiveerde organisatie. */
export async function GET(request: NextRequest, { params }: RouteContext<"/o/[orgSlug]/leads/export">) {
  const ctx = await requireOrgPage((await params).orgSlug, ["lead", "export"]);
  const { slug, timezone } = ctx.organization;
  const leads = await findLeadsForExport(ctx, await loadLeadFilters(request.nextUrl.searchParams));
  await recordExport(ctx, leads.length);
  return new Response(leadsToCsv(leads, timezone), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="leads-${slug}-${today(timezone)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}

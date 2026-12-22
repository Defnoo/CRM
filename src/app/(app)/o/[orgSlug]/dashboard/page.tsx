import type { Metadata } from "next";
import Link from "next/link";
import { createSerializer } from "nuqs/server";
import { AttentionList } from "@/components/dashboard/attention-list";
import { BarList } from "@/components/dashboard/bar-list";
import { Comparison, KpiTile } from "@/components/dashboard/kpi-tile";
import { PeriodPicker } from "@/components/dashboard/period-picker";
import { NewLeadButton } from "@/components/leads/quick-lead";
import { Page } from "@/components/shell/page";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { leadFilterParsers } from "@/lib/lead-filters";
import { SOURCE_LABELS } from "@/lib/leads";
import { loadPeriod, PERIOD_LABELS } from "@/lib/periods";
import { orgPath } from "@/lib/routes";
import { requireOrgPage } from "@/server/context/org-context";
import { getDashboard } from "@/server/metrics/dashboard";

export const metadata: Metadata = { title: "Dashboard" };

const serialize = createSerializer(leadFilterParsers);

export default async function DashboardPage({ params, searchParams }: PageProps<"/o/[orgSlug]/dashboard">) {
  const ctx = await requireOrgPage((await params).orgSlug, ["lead", "read"]);
  const { periode } = await loadPeriod(searchParams);
  const data = await getDashboard(ctx, periode);
  const { slug, timezone } = ctx.organization;

  const leadsHref = (filters: Parameters<typeof serialize>[1]) => serialize(orgPath(slug, "leads"), filters);
  const tasksHref = (tab: string) => `${orgPath(slug, "taken")}?tab=${tab}&wie=iedereen`;
  const openStages = data.leadsPerStage.filter((stage) => stage.type === "OPEN").map((stage) => stage.id);
  const waitingHref = leadsHref({ stap: "geen", sorteer: "binnen", richting: "op" });

  return (
    <Page title="Dashboard">
      <PeriodPicker href={orgPath(slug)} period={periode} range={data.range} />

      {data.totalLeads === 0 && (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed py-12 text-center">
          <p className="font-medium">Nog geen leads</p>
          <p className="px-4 text-sm text-muted-foreground">
            {ctx.can("lead", "create")
              ? "Voeg je eerste lead toe of importeer een bestand. Daarna zie je hier de cijfers."
              : "Zodra er leads zijn, zie je hier de cijfers."}
          </p>
          <div className="flex gap-2">
            <NewLeadButton />
            {ctx.can("import", "create") && (
              <Button asChild size="sm" variant="outline">
                <Link href={orgPath(slug, "import")}>Importeren</Link>
              </Button>
            )}
          </div>
        </div>
      )}

      <section aria-label="Kengetallen" className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
        <KpiTile label="Nieuwe leads" value={data.newLeads} href={leadsHref({ binnengekomen: periode })}>
          <Comparison value={data.newLeads} previous={data.previousNewLeads} range={data.previous} />
        </KpiTile>
        <KpiTile label="Gewonnen" value={data.won} href={leadsHref({ gewonnen: periode })}>
          {PERIOD_LABELS[periode]}
        </KpiTile>
        <KpiTile label="Open leads" value={data.openLeads} href={leadsHref({ fase: openStages })}>
          Nu
        </KpiTile>
        <KpiTile label="Taken vandaag" value={data.dueToday} href={tasksHref("vandaag")}>
          Nu, van iedereen
        </KpiTile>
        <KpiTile
          label="Achterstallige taken"
          value={data.overdue}
          href={tasksHref("achterstallig")}
          isAlert={data.overdue > 0}
        >
          Nu, van iedereen
        </KpiTile>
        <KpiTile label="Zonder volgende stap" value={data.withoutNextStep} href={waitingHref}>
          Open leads, nu
        </KpiTile>
      </section>

      {data.totalLeads > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle role="heading" aria-level={2}>
                Leads per fase
              </CardTitle>
              <CardDescription>Alle leads, nu</CardDescription>
            </CardHeader>
            <CardContent>
              <BarList
                label="Leads per fase"
                items={data.leadsPerStage.map((stage) => ({
                  id: stage.id,
                  label: stage.name,
                  count: stage.count,
                  href: leadsHref({ fase: [stage.id] }),
                  icon: (
                    <span
                      aria-hidden
                      className="size-2 shrink-0 rounded-full"
                      style={{ backgroundColor: stage.color }}
                    />
                  ),
                }))}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle role="heading" aria-level={2}>
                Nieuwe leads per bron
              </CardTitle>
              <CardDescription>{PERIOD_LABELS[periode]}</CardDescription>
            </CardHeader>
            <CardContent>
              {data.newLeads === 0 ? (
                <p className="text-sm text-muted-foreground">Geen nieuwe leads in deze periode.</p>
              ) : (
                <BarList
                  label="Nieuwe leads per bron"
                  items={data.newLeadsPerSource.map(({ source, count }) => ({
                    id: source,
                    label: SOURCE_LABELS[source],
                    count,
                    href: leadsHref({ binnengekomen: periode, bron: [source] }),
                  }))}
                />
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {(data.totalLeads > 0 || data.overdue > 0) && (
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Aandacht nodig
            </CardTitle>
          </CardHeader>
          <CardContent>
            <AttentionList
              today={data.today}
              timezone={timezone}
              overdue={data.overdue}
              overdueTasks={data.overdueTasks}
              overdueHref={tasksHref("achterstallig")}
              withoutNextStep={data.withoutNextStep}
              waitingLeads={data.waitingLeads}
              waitingHref={waitingHref}
              leadHref={(leadId) => orgPath(slug, `leads/${leadId}`)}
              canPlan={ctx.can("task", "create")}
            />
          </CardContent>
        </Card>
      )}
    </Page>
  );
}

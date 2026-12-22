import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { LeadContactCard } from "@/components/lead-profile/lead-contact-card";
import { LeadHeader } from "@/components/lead-profile/lead-header";
import { LeadNotes } from "@/components/lead-profile/lead-notes";
import { LeadTasks } from "@/components/tasks/lead-tasks";
import { Page } from "@/components/shell/page";
import { Timeline } from "@/components/timeline/timeline";
import { leadName } from "@/lib/leads";
import { orgPath } from "@/lib/routes";
import { loadTimelineParams, TIMELINE_MAX, TIMELINE_STEP } from "@/lib/timeline-params";
import { getTimeline } from "@/server/activities/queries";
import { requireOrgPage } from "@/server/context/org-context";
import { getLead } from "@/server/leads/queries";
import { listLeadTasks } from "@/server/tasks/queries";

type Props = PageProps<"/o/[orgSlug]/leads/[leadId]">;

/** Lead van een andere organisatie, verwijderd of onbekend: allemaal dezelfde 404. */
const loadLead = cache(async (orgSlug: string, leadId: string) => {
  const ctx = await requireOrgPage(orgSlug, ["lead", "read"]);
  const lead = await getLead(ctx, leadId);
  if (!lead) notFound();
  return { ctx, lead };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { orgSlug, leadId } = await params;
  return { title: leadName((await loadLead(orgSlug, leadId)).lead) };
}

export default async function LeadPage({ params, searchParams }: Props) {
  const { orgSlug, leadId } = await params;
  const { ctx, lead } = await loadLead(orgSlug, leadId);
  const { tijdlijn, aantal } = await loadTimelineParams(searchParams);
  const [timeline, openTasks] = await Promise.all([
    getTimeline(ctx, lead.id, {
      type: tijdlijn ?? undefined,
      limit: Math.min(Math.max(aantal, TIMELINE_STEP), TIMELINE_MAX),
    }),
    listLeadTasks(ctx, lead.id),
  ]);
  const taskLead = { id: lead.id, name: leadName(lead), company: lead.company };

  return (
    <Page title="Lead" back={{ href: orgPath(orgSlug, "leads"), label: "Terug naar leads" }}>
      <LeadHeader lead={lead} />
      <div className="grid items-start gap-4 lg:grid-cols-[24rem_minmax(0,1fr)]">
        <div className="grid gap-4">
          <LeadTasks lead={taskLead} {...openTasks} />
          <LeadContactCard lead={lead} />
          <LeadNotes leadId={lead.id} notes={lead.notes} />
        </div>
        <Timeline lead={taskLead} {...timeline} />
      </div>
    </Page>
  );
}

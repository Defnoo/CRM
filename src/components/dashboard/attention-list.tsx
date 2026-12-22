import type { ReactNode } from "react";
import Link from "next/link";
import { ColorLabel } from "@/components/shared/color-label";
import { PlanButton } from "@/components/tasks/plan-button";
import { TaskRow } from "@/components/tasks/task-row";
import { formatDate, type DateString } from "@/lib/dates";
import type { TaskItem } from "@/lib/tasks";

type WaitingLead = {
  id: string;
  name: string;
  company: string | null;
  stage: { name: string; color: string };
  receivedAt: Date;
};

/** Achterstallige taken en open leads zonder volgende stap: het oudste bovenaan, de rest achter de link. */
export function AttentionList({
  today,
  timezone,
  overdue,
  overdueTasks,
  overdueHref,
  withoutNextStep,
  waitingLeads,
  waitingHref,
  leadHref,
  canPlan,
}: {
  today: DateString;
  timezone: string;
  overdue: number;
  overdueTasks: TaskItem[];
  overdueHref: string;
  withoutNextStep: number;
  waitingLeads: WaitingLead[];
  waitingHref: string;
  leadHref: (leadId: string) => string;
  canPlan: boolean;
}) {
  if (overdue + withoutNextStep === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Niets. Er zijn geen achterstallige taken en elke open lead heeft een volgende stap.
      </p>
    );
  }
  return (
    <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">
      {overdue > 0 && (
        <Block title="Achterstallige taken" total={overdue} shown={overdueTasks.length} href={overdueHref}>
          {overdueTasks.map((task) => (
            <TaskRow key={task.id} task={task} today={today} showLead showAssignee />
          ))}
        </Block>
      )}
      {withoutNextStep > 0 && (
        <Block
          title="Open leads zonder volgende stap"
          total={withoutNextStep}
          shown={waitingLeads.length}
          href={waitingHref}
        >
          {waitingLeads.map((lead) => (
            <li key={lead.id} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1 text-sm">
                <p className="truncate">
                  <Link href={leadHref(lead.id)} prefetch={false} className="font-medium hover:underline">
                    {lead.name}
                  </Link>
                  {lead.company && lead.company !== lead.name && (
                    <span className="text-muted-foreground"> · {lead.company}</span>
                  )}
                </p>
                <p className="text-muted-foreground">Binnen sinds {formatDate(lead.receivedAt, timezone)}</p>
              </div>
              <span className="max-sm:hidden">
                <ColorLabel name={lead.stage.name} color={lead.stage.color} />
              </span>
              {canPlan && <PlanButton lead={lead} />}
            </li>
          ))}
        </Block>
      )}
    </div>
  );
}

function Block({
  title,
  total,
  shown,
  href,
  children,
}: {
  title: string;
  total: number;
  shown: number;
  href: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="min-w-0">
      <h3 className="text-sm font-medium">{title}</h3>
      <ul className="divide-y">{children}</ul>
      {total > shown && (
        <Link href={href} prefetch={false} className="text-sm underline underline-offset-4">
          Alle {total.toLocaleString("nl-NL")} bekijken
        </Link>
      )}
    </section>
  );
}

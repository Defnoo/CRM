import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import { createSerializer } from "nuqs/server";
import { ColorLabel } from "@/components/shared/color-label";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DueLabel } from "@/components/tasks/due-label";
import { PlanButton } from "@/components/tasks/plan-button";
import { formatDate, formatDateTime, type DateString } from "@/lib/dates";
import { leadFilterParsers, type LeadFilters, type LeadSort } from "@/lib/lead-filters";
import { leadName, SOURCE_LABELS, type LeadSource } from "@/lib/leads";
import { orgPath } from "@/lib/routes";
import type { TaskItem } from "@/lib/tasks";

type Lead = {
  id: string;
  firstName: string | null;
  lastName: string | null;
  company: string | null;
  email: string | null;
  source: LeadSource;
  receivedAt: Date;
  lastActivityAt: Date | null;
  stage: { name: string; color: string; type: "OPEN" | "WON" | "LOST" };
  ownerName: string;
  tags: { id: string; name: string; color: string }[];
  nextTask: Pick<TaskItem, "title" | "dueDate" | "dueTime"> | null;
};

const serialize = createSerializer(leadFilterParsers);
/** Datums beginnen met de nieuwste, tekst met de A. */
const STARTS_DESCENDING: LeadSort[] = ["contact", "binnen"];

export function LeadTable({
  orgSlug,
  timezone,
  filters,
  leads,
  today,
  total,
  page,
  pageCount,
}: {
  orgSlug: string;
  timezone: string;
  filters: LeadFilters;
  leads: Lead[];
  today: DateString;
  total: number;
  page: number;
  pageCount: number;
}) {
  const base = orgPath(orgSlug, "leads");

  function sortHeader(sort: LeadSort, label: ReactNode, className?: string) {
    const isActive = filters.sorteer === sort;
    const isAscending = filters.richting === "op";
    const richting = isActive ? (isAscending ? "af" : "op") : STARTS_DESCENDING.includes(sort) ? "af" : "op";
    const Arrow = isAscending ? ArrowUpIcon : ArrowDownIcon;
    return (
      <TableHead className={className} aria-sort={isActive ? (isAscending ? "ascending" : "descending") : undefined}>
        <Link
          href={serialize(base, { ...filters, sorteer: sort, richting, pagina: null })}
          prefetch={false}
          className="inline-flex items-center gap-1 hover:underline"
        >
          {label}
          {isActive && <Arrow className="size-3.5" aria-hidden />}
        </Link>
      </TableHead>
    );
  }

  return (
    <>
      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              {sortHeader("naam", "Naam")}
              {sortHeader("bedrijf", "Bedrijf", "hidden md:table-cell")}
              {sortHeader("fase", "Fase")}
              {sortHeader("eigenaar", "Eigenaar", "hidden lg:table-cell")}
              <TableHead className="hidden 2xl:table-cell">Bron</TableHead>
              <TableHead className="hidden 2xl:table-cell">Tags</TableHead>
              <TableHead className="hidden md:table-cell">Volgende stap</TableHead>
              {sortHeader("contact", "Laatste contact", "hidden lg:table-cell")}
              {sortHeader("binnen", "Binnengekomen", "hidden sm:table-cell")}
            </TableRow>
          </TableHeader>
          <TableBody>
            {leads.map((lead) => {
              const name = leadName(lead);
              return (
                <TableRow key={lead.id} className="relative">
                  <TableCell className="max-w-56">
                    {/* De link beslaat de hele rij. */}
                    <Link
                      href={orgPath(orgSlug, `leads/${lead.id}`)}
                      prefetch={false}
                      className="block truncate font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
                    >
                      {name}
                    </Link>
                    <span className="block truncate text-muted-foreground md:hidden">
                      {lead.company !== name && lead.company}
                    </span>
                  </TableCell>
                  <TableCell className="hidden max-w-48 truncate md:table-cell">{lead.company}</TableCell>
                  <TableCell>
                    <ColorLabel name={lead.stage.name} color={lead.stage.color} />
                  </TableCell>
                  <TableCell className="hidden lg:table-cell">{lead.ownerName}</TableCell>
                  <TableCell className="hidden 2xl:table-cell">{SOURCE_LABELS[lead.source]}</TableCell>
                  <TableCell className="hidden 2xl:table-cell">
                    <div className="flex items-center gap-1">
                      {lead.tags.slice(0, 2).map((tag) => (
                        <ColorLabel key={tag.id} name={tag.name} color={tag.color} />
                      ))}
                      {lead.tags.length > 2 && <span className="text-muted-foreground">+{lead.tags.length - 2}</span>}
                    </div>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    {lead.nextTask ? (
                      <DueLabel task={lead.nextTask} today={today} title={lead.nextTask.title} />
                    ) : lead.stage.type !== "OPEN" ? (
                      "–"
                    ) : (
                      // Boven de link die de hele rij beslaat.
                      <PlanButton className="relative z-10" lead={{ id: lead.id, name, company: lead.company }} />
                    )}
                  </TableCell>
                  <TableCell className="hidden lg:table-cell">
                    {lead.lastActivityAt ? formatDate(lead.lastActivityAt, timezone) : "–"}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell" title={formatDateTime(lead.receivedAt, timezone)}>
                    {formatDate(lead.receivedAt, timezone)}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <nav aria-label="Pagina's" className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>
          {total.toLocaleString("nl-NL")} {total === 1 ? "lead" : "leads"}
        </span>
        {pageCount > 1 && (
          <span className="flex items-center gap-2">
            <PageLink href={page > 1 ? serialize(base, { ...filters, pagina: page - 1 }) : undefined}>Vorige</PageLink>
            Pagina {page} van {pageCount}
            <PageLink href={page < pageCount ? serialize(base, { ...filters, pagina: page + 1 }) : undefined}>
              Volgende
            </PageLink>
          </span>
        )}
      </nav>
    </>
  );
}

function PageLink({ href, children }: { href?: string; children: ReactNode }) {
  if (!href) {
    return (
      <Button variant="outline" size="sm" disabled>
        {children}
      </Button>
    );
  }
  return (
    <Button asChild variant="outline" size="sm">
      <Link href={href} prefetch={false}>
        {children}
      </Link>
    </Button>
  );
}

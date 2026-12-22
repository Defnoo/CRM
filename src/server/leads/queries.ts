import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { LeadFilters, LeadSort } from "@/lib/lead-filters";
import { today } from "@/lib/dates";
import { leadName } from "@/lib/leads";
import { TRASH_DAYS } from "@/lib/constants";
import { periodRange } from "@/lib/periods";
import { BULK_LIMIT } from "@/lib/schemas/lead";
import type { OrgContext } from "@/server/context/org-context";
import { receivedIn, wonIn } from "@/server/metrics/definitions";
import { fromDbDate, fromDbTime } from "@/server/tasks/due";

export const LEADS_PER_PAGE = 50;
const MAX_SEARCH_WORDS = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Elk woord moet ergens voorkomen, zodat "jan bakkerij" en "Jan de Vries" allebei werken. */
function searchFilter(query: string): Prisma.LeadWhereInput[] {
  const words = query.replaceAll("\u0000", "").trim().split(/\s+/).filter(Boolean).slice(0, MAX_SEARCH_WORDS);
  return words.map((word) => {
    // Prisma geeft % en _ ongewijzigd door aan ILIKE, waar het jokertekens zijn.
    const contains = { contains: word.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" } as const;
    return { OR: [{ firstName: contains }, { lastName: contains }, { company: contains }, { email: contains }] };
  });
}

/** Open leads waar niemand nog iets voor gepland heeft (PRD F7). */
export const withoutNextStep = {
  stage: { type: "OPEN" },
  tasks: { none: { completedAt: null } },
} satisfies Prisma.LeadWhereInput;

export function leadWhere(filters: LeadFilters, timezone: string): Prisma.LeadWhereInput {
  const { binnengekomen, gewonnen } = filters;
  const date = today(timezone);
  return {
    AND: searchFilter(filters.zoek),
    ...(filters.fase.length > 0 ? { stageId: { in: filters.fase } } : {}),
    ...(filters.bron.length > 0 ? { source: { in: filters.bron } } : {}),
    ...(filters.eigenaar.length > 0 ? { ownerId: { in: filters.eigenaar } } : {}),
    ...(filters.tag.length > 0 ? { tags: { some: { tagId: { in: filters.tag } } } } : {}),
    ...(filters.stap === "geen" ? withoutNextStep : {}),
    ...(binnengekomen ? receivedIn(periodRange(binnengekomen, date), timezone) : {}),
    ...(gewonnen ? wonIn(periodRange(gewonnen, date), timezone) : {}),
  };
}

function leadOrder(sort: LeadSort, direction: "asc" | "desc"): Prisma.LeadOrderByWithRelationInput[] {
  const nullsLast = { sort: direction, nulls: "last" } as const;
  const order: Record<LeadSort, Prisma.LeadOrderByWithRelationInput[]> = {
    naam: [{ firstName: nullsLast }, { lastName: nullsLast }],
    bedrijf: [{ company: nullsLast }],
    fase: [{ stage: { order: direction } }],
    eigenaar: [{ owner: { user: { name: direction } } }],
    contact: [{ lastActivityAt: nullsLast }],
    binnen: [{ receivedAt: direction }],
  };
  return [...order[sort], { id: "desc" }]; // vaste volgorde bij gelijke waarden, anders verspringt de paginering
}

/** De eerstvolgende open taak, voor de leadlijst en het bord. */
export const nextTaskSelect = {
  where: { completedAt: null },
  orderBy: [{ dueDate: "asc" }, { dueTime: { sort: "asc", nulls: "last" } }],
  take: 1,
  select: { title: true, dueDate: true, dueTime: true },
} satisfies Prisma.Lead$tasksArgs;

export function toNextTask([task]: { title: string; dueDate: Date; dueTime: Date | null }[]) {
  return task ? { title: task.title, dueDate: fromDbDate(task.dueDate), dueTime: fromDbTime(task.dueTime) } : null;
}

const listOrder = (filters: LeadFilters) => leadOrder(filters.sorteer, filters.richting === "op" ? "asc" : "desc");

export async function listLeads(ctx: OrgContext, filters: LeadFilters) {
  const where = leadWhere(filters, ctx.organization.timezone);
  const total = await ctx.db.lead.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / LEADS_PER_PAGE));
  const page = Math.min(Math.max(1, filters.pagina), pageCount);
  const leads = await ctx.db.lead.findMany({
    where,
    orderBy: listOrder(filters),
    skip: (page - 1) * LEADS_PER_PAGE,
    take: LEADS_PER_PAGE,
    select: {
      id: true,
      firstName: true,
      lastName: true,
      company: true,
      email: true,
      source: true,
      receivedAt: true,
      lastActivityAt: true,
      stage: { select: { name: true, color: true, type: true } },
      owner: { select: { user: { select: { name: true } } } },
      tags: { select: { tag: { select: { id: true, name: true, color: true } } }, orderBy: { tag: { name: "asc" } } },
      tasks: nextTaskSelect,
    },
  });
  return {
    total,
    page,
    pageCount,
    today: today(ctx.organization.timezone),
    leads: leads.map(({ owner, tags, tasks, ...lead }) => ({
      ...lead,
      nextTask: toNextTask(tasks),
      ownerName: owner.user.name,
      tags: tags.map(({ tag }) => tag),
    })),
  };
}
export type LeadListItem = Awaited<ReturnType<typeof listLeads>>["leads"][number];

/** De id's van alle leads bij deze filters, hooguit BULK_LIMIT, in de volgorde van de lijst. */
export async function listLeadIds(ctx: OrgContext, filters: LeadFilters): Promise<string[]> {
  const leads = await ctx.db.lead.findMany({
    where: leadWhere(filters, ctx.organization.timezone),
    orderBy: listOrder(filters),
    take: BULK_LIMIT,
    select: { id: true },
  });
  return leads.map((lead) => lead.id);
}

/** Verwijderde leads, de laatste bovenaan. */
export async function listTrash(ctx: OrgContext, requestedPage: number) {
  const where = { deletedAt: { not: null } };
  const total = await ctx.db.lead.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / LEADS_PER_PAGE));
  const page = Math.min(Math.max(1, requestedPage), pageCount);
  const leads = await ctx.db.lead.findMany({
    where,
    orderBy: [{ deletedAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * LEADS_PER_PAGE,
    take: LEADS_PER_PAGE,
    select: {
      id: true,
      firstName: true,
      lastName: true,
      company: true,
      email: true,
      deletedAt: true,
      deletedBy: { select: { name: true } },
    },
  });
  return {
    total,
    page,
    pageCount,
    leads: leads.map(({ id, company, deletedAt, deletedBy, ...lead }) => ({
      id,
      name: leadName({ ...lead, company }),
      company,
      deletedAt: deletedAt!,
      deletedBy: deletedBy?.name ?? null,
      purgeAt: new Date(deletedAt!.getTime() + TRASH_DAYS * DAY_MS),
    })),
  };
}

/** Alle leads bij deze filters met alles wat in de export komt. */
export function findLeadsForExport(ctx: OrgContext, filters: LeadFilters) {
  return ctx.db.lead.findMany({
    where: leadWhere(filters, ctx.organization.timezone),
    orderBy: listOrder(filters),
    select: {
      firstName: true,
      lastName: true,
      company: true,
      jobTitle: true,
      email: true,
      phone: true,
      linkedinUrl: true,
      website: true,
      notes: true,
      receivedAt: true,
      source: true,
      sourceDetail: true,
      lostReasonText: true,
      lastActivityAt: true,
      stage: { select: { name: true, type: true } },
      lostReason: { select: { label: true } },
      owner: { select: { user: { select: { name: true } } } },
      tags: { select: { tag: { select: { name: true } } }, orderBy: { tag: { name: "asc" } } },
    },
  });
}
export type ExportLead = Awaited<ReturnType<typeof findLeadsForExport>>[number];

/** Voor het kiezen van een lead bij een taak. Zonder zoekterm: de nieuwste leads. */
export async function searchLeads(ctx: OrgContext, query: string) {
  const leads = await ctx.db.lead.findMany({
    where: { AND: searchFilter(query) },
    orderBy: [{ receivedAt: "desc" }, { id: "desc" }],
    take: 10,
    select: { id: true, firstName: true, lastName: true, company: true, email: true },
  });
  return leads.map((lead) => ({ id: lead.id, name: leadName(lead), company: lead.company }));
}

/** `null` als de lead niet bestaat, verwijderd is of bij een andere organisatie hoort. */
export async function getLead(ctx: OrgContext, leadId: string) {
  const lead = await ctx.db.lead.findUnique({
    where: { id: leadId },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      company: true,
      jobTitle: true,
      email: true,
      phone: true,
      phoneE164: true,
      linkedinUrl: true,
      website: true,
      source: true,
      sourceDetail: true,
      ownerId: true,
      notes: true,
      receivedAt: true,
      stageId: true,
      stage: { select: { type: true } },
      lostReason: { select: { label: true } },
      lostReasonText: true,
      tags: { select: { tag: { select: { name: true } } }, orderBy: { tag: { name: "asc" } } },
    },
  });
  if (!lead) return null;
  const { tags, stage, lostReason, ...fields } = lead;
  return {
    ...fields,
    tags: tags.map(({ tag }) => tag.name),
    lostReason:
      stage.type === "LOST" ? [lostReason?.label, lead.lostReasonText].filter(Boolean).join(": ") || null : null,
  };
}
export type LeadDetail = NonNullable<Awaited<ReturnType<typeof getLead>>>;

/** Keuzelijsten voor de leadvelden en filters. */
export async function getLeadOptions(ctx: OrgContext) {
  const [stages, members, tags, lostReasons] = await Promise.all([
    ctx.db.pipelineStage.findMany({
      where: { archivedAt: null, pipeline: { isDefault: true } },
      orderBy: { order: "asc" },
      select: { id: true, name: true, color: true, type: true },
    }),
    ctx.db.member.findMany({
      where: { role: { in: ["owner", "editor"] } },
      select: { userId: true, user: { select: { name: true } } },
    }),
    ctx.db.tag.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, color: true } }),
    ctx.db.lostReason.findMany({
      where: { archivedAt: null },
      orderBy: { order: "asc" },
      select: { id: true, label: true },
    }),
  ]);
  const owners = members
    .map(({ userId, user }) => ({ id: userId, name: user.name }))
    .sort((a, b) => a.name.localeCompare(b.name, "nl"));
  return { stages, owners, tags, lostReasons };
}
export type LeadOptions = Awaited<ReturnType<typeof getLeadOptions>>;

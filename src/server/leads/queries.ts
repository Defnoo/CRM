import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { LeadFilters, LeadSort } from "@/lib/lead-filters";
import type { OrgContext } from "@/server/context/org-context";

export const LEADS_PER_PAGE = 50;
const MAX_SEARCH_WORDS = 5;

/** Elk woord moet ergens voorkomen, zodat "jan bakkerij" en "Jan de Vries" allebei werken. */
function searchFilter(query: string): Prisma.LeadWhereInput[] {
  const words = query.replaceAll("\u0000", "").trim().split(/\s+/).filter(Boolean).slice(0, MAX_SEARCH_WORDS);
  return words.map((word) => {
    const contains = { contains: word, mode: "insensitive" } as const;
    return { OR: [{ firstName: contains }, { lastName: contains }, { company: contains }, { email: contains }] };
  });
}

export function leadWhere(filters: LeadFilters): Prisma.LeadWhereInput {
  return {
    AND: searchFilter(filters.zoek),
    ...(filters.fase.length > 0 ? { stageId: { in: filters.fase } } : {}),
    ...(filters.bron.length > 0 ? { source: { in: filters.bron } } : {}),
    ...(filters.eigenaar.length > 0 ? { ownerId: { in: filters.eigenaar } } : {}),
    ...(filters.tag.length > 0 ? { tags: { some: { tagId: { in: filters.tag } } } } : {}),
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

export async function listLeads(ctx: OrgContext, filters: LeadFilters) {
  const where = leadWhere(filters);
  const total = await ctx.db.lead.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / LEADS_PER_PAGE));
  const page = Math.min(Math.max(1, filters.pagina), pageCount);
  const leads = await ctx.db.lead.findMany({
    where,
    orderBy: leadOrder(filters.sorteer, filters.richting === "op" ? "asc" : "desc"),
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
      stage: { select: { name: true, color: true } },
      owner: { select: { user: { select: { name: true } } } },
      tags: { select: { tag: { select: { id: true, name: true, color: true } } }, orderBy: { tag: { name: "asc" } } },
    },
  });
  return {
    total,
    page,
    pageCount,
    leads: leads.map(({ owner, tags, ...lead }) => ({
      ...lead,
      ownerName: owner.user.name,
      tags: tags.map(({ tag }) => tag),
    })),
  };
}
export type LeadListItem = Awaited<ReturnType<typeof listLeads>>["leads"][number];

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

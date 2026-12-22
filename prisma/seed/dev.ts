/**
 * Demo-gegevens voor lokaal gebruik: 3 organisaties, 3 accounts en 300 verzonnen leads met historie.
 * `npm run db:seed:dev` (of met een ander aantal: `npm run db:seed:dev -- 10000`).
 * Werkt alleen op localhost. Bestaan de demo-organisaties al, dan komen er hooguit ontbrekende demotaken bij.
 *
 * Voor een demo op de live site: met SEED_DEMO=true zet de deploy (`npm run db:seed:demo`) dezelfde organisaties
 * klaar voor de bestaande beheerder. De demo-accounts komen daar nooit, want hun wachtwoord staat in de code.
 */
import "dotenv/config";
import { hashPassword, symmetricEncrypt } from "better-auth/crypto";
import { generateNKeysBetween } from "fractional-indexing";
import type { Prisma } from "@/generated/prisma/client";
import { addDays, today } from "@/lib/dates";
import { CALL_OUTCOMES, LEAD_SOURCES, type SystemMetadata } from "@/lib/leads";
import { normalizePhone } from "@/lib/normalize/phone";
import { getAuth } from "@/server/auth/auth";
import { basePrisma } from "@/server/db/client";
import { setTenant } from "@/server/db/tenant-client";
import { provisionOrganization } from "@/server/system/org-provisioning";
import { toDbDate, toDbTime } from "@/server/tasks/due";
import { DEMO_ACCOUNTS, DEMO_ORGANIZATIONS, DEMO_PASSWORD, DEMO_TOTP } from "./demo-accounts";

const DAY = 24 * 60 * 60 * 1000;
const HISTORY_DAYS = 180;
const BATCH = 1000;

const FIRST_NAMES =
  "Anna Bram Carlijn Daan Eline Femke Gijs Hanna Isa Jeroen Karin Lars Maud Niels Olga Pim Roos Sven Tess Wout";
const LAST_NAMES =
  "de Boer|Bakker|van Dijk|Visser|Smit|Meijer|de Groot|Mulder|Bos|Vos|Peters|Hendriks|van Leeuwen|Dekker|Brouwer";
const COMPANY_NAMES =
  "Noorderlicht|De Molen|Kompas|Waterkant|Zilverberg|Stadshart|Groenveld|Oosterpoort|Vuurtoren|Lindehof";
const COMPANY_TYPES = "Bouw|Advies|Logistiek|Techniek|Zorg|Horeca|Media";
const JOB_TITLES = "Directeur|Inkoper|Marketingmanager|Operationeel manager|Eigenaar|Hoofd IT";
const TAGS: [string, string][] = [
  ["Warm", "#f97316"],
  ["Nieuwsbrief", "#0ea5e9"],
  ["Beslisser", "#8b5cf6"],
  ["Beurs", "#22c55e"],
];
const CONTACT_TEXTS = {
  CALL: "Kort gesproken over de huidige aanpak|Terugbellen na de vergadering|Wil graag voorbeelden zien",
  EMAIL: "Kennismakingsmail gestuurd|Brochure nagestuurd|Voorstel voor een datum gemaild",
  LINKEDIN: "Connectieverzoek geaccepteerd|Bericht gestuurd over de nieuwe dienst",
  MEETING: "Kennismaking op kantoor|Online demo gegeven",
  NOTE: "Zit nog vast aan een contract tot de zomer|Beslist samen met een collega",
};

/** Vaste reeks "toevallige" getallen, zodat elke seed dezelfde leads oplevert. */
function createRandom(seed: number) {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T>(items: readonly T[]) => items[Math.floor(next() * items.length)];
  return { next, pick, pickFrom: (list: string, separator = "|") => pick(list.split(separator)) };
}
type Random = ReturnType<typeof createRandom>;

async function createAccounts() {
  const password = await hashPassword(DEMO_PASSWORD);
  const create = async ({ name, email }: { name: string; email: string }, role: "admin" | "user") => {
    const user = await basePrisma().user.create({ data: { name, email, role }, select: { id: true } });
    await basePrisma().account.create({
      data: { userId: user.id, accountId: user.id, providerId: "credential", password },
    });
    return user.id;
  };
  return {
    consultant: await create(DEMO_ACCOUNTS.consultant, "admin"),
    editor: await create(DEMO_ACCOUNTS.editor, "user"),
    viewer: await create(DEMO_ACCOUNTS.viewer, "user"),
  };
}

async function enableTwoFactor(userId: string) {
  const { secretConfig: key } = await getAuth().$context;
  const encrypt = (data: string) => symmetricEncrypt({ key, data });
  await basePrisma().twoFactor.create({
    data: { userId, secret: await encrypt(DEMO_TOTP.secret), backupCodes: await encrypt("[]") },
  });
  await basePrisma().user.update({ where: { id: userId }, data: { twoFactorEnabled: true } });
}

type Organization = {
  id: string;
  owners: string[];
  stages: { id: string; name: string; type: "OPEN" | "WON" | "LOST" }[];
  lostReasons: { id: string; label: string }[];
  tagIds: string[];
};

/** Eén lead met zijn volledige verleden: fases van "Nieuw" tot nu, contactmomenten en tijdlijnregels. */
function buildLead(org: Organization, index: number, random: Random, now: number) {
  const { next, pick, pickFrom } = random;
  const receivedAt = new Date(now - next() * HISTORY_DAYS * DAY);
  const firstName = pickFrom(FIRST_NAMES, " ");
  const lastName = pickFrom(LAST_NAMES);
  const ownerId = pick(org.owners);
  const [first, ...later] = org.stages.filter((stage) => stage.type === "OPEN");
  const [won, lost] = [org.stages.find((stage) => stage.type === "WON")!, org.stages.find((s) => s.type === "LOST")!];

  const activities: Omit<Prisma.ActivityCreateManyInput, "organizationId" | "leadId">[] = [];
  const events: Omit<Prisma.LeadStageEventCreateManyInput, "organizationId" | "leadId">[] = [];
  const system = (at: Date, metadata: SystemMetadata) =>
    activities.push({ type: "SYSTEM", occurredAt: at, createdAt: at, createdById: ownerId, metadata });

  let stage = first;
  let time = receivedAt.getTime();
  events.push({ toStageId: first.id, source: "USER", changedAt: receivedAt, changedById: ownerId });
  system(receivedAt, { event: "lead_created", stage: first.name });

  let lostReason: { id: string; label: string } | undefined;
  while (stage.type === "OPEN") {
    time += (0.5 + next() * 12) * DAY;
    if (time > now) break;
    const chance = next();
    const target = chance < 0.15 ? lost : chance < 0.75 ? (later.shift() ?? won) : undefined;
    const type = pick(["CALL", "EMAIL", "LINKEDIN", "MEETING", "NOTE"] as const);
    const contactAt = new Date(time - next() * 0.4 * DAY);
    activities.push({
      type,
      body: pickFrom(CONTACT_TEXTS[type]),
      outcome: type === "CALL" ? pick(CALL_OUTCOMES) : null,
      visibility: type === "NOTE" && next() < 0.3 ? "OWNERS" : "ALL",
      occurredAt: contactAt,
      createdAt: contactAt,
      createdById: ownerId,
    });
    if (!target) continue;
    const changedAt = new Date(time);
    if (target === lost) lostReason = pick(org.lostReasons);
    events.push({ fromStageId: stage.id, toStageId: target.id, source: "USER", changedAt, changedById: ownerId });
    system(changedAt, {
      event: "stage_changed",
      from: stage.name,
      to: target.name,
      ...(lostReason ? { lostReason: lostReason.label } : {}),
    });
    stage = target;
  }

  const slug = `${firstName}.${lastName}`.toLowerCase().replaceAll(" ", "");
  const email = next() < 0.85 ? `${slug}.${index}@voorbeeld.test` : null;
  const contacts = activities.filter((item) => item.type !== "SYSTEM" && item.visibility === "ALL");
  return {
    data: {
      organizationId: org.id,
      firstName,
      lastName,
      company: next() < 0.9 ? `${pickFrom(COMPANY_NAMES)} ${pickFrom(COMPANY_TYPES)}` : null,
      jobTitle: next() < 0.6 ? pickFrom(JOB_TITLES) : null,
      email,
      emailNormalized: email,
      // 06 1234 xxxx: herkenbaar verzonnen.
      ...(next() < 0.7 ? normalizePhone(`061234${String(index % 10_000).padStart(4, "0")}`) : {}),
      linkedinUrl: next() < 0.5 ? `https://www.linkedin.com/in/voorbeeld-${slug.replace(".", "-")}-${index}` : null,
      source: pick(LEAD_SOURCES),
      ownerId,
      createdById: ownerId,
      receivedAt,
      createdAt: receivedAt,
      stageId: stage.id,
      stageChangedAt: events[events.length - 1].changedAt,
      lostReasonId: lostReason?.id,
      lastActivityAt: contacts.at(-1)?.occurredAt,
    },
    activities,
    events,
    tagIds: org.tagIds.filter(() => next() < 0.2),
  };
}

async function seedLeads(organizationId: string, owners: string[], count: number, random: Random) {
  await basePrisma().$transaction(
    async (tx) => {
      await setTenant(tx, { organizationId, role: "owner" });
      if (await tx.lead.findFirst({ select: { id: true } })) return;
      const tags = await tx.tag.createManyAndReturn({
        data: TAGS.map(([name, color]) => ({ organizationId, name, color })),
        select: { id: true },
      });
      const org: Organization = {
        id: organizationId,
        owners,
        stages: await tx.pipelineStage.findMany({
          orderBy: { order: "asc" },
          select: { id: true, name: true, type: true },
        }),
        lostReasons: await tx.lostReason.findMany({ select: { id: true, label: true } }),
        tagIds: tags.map((tag) => tag.id),
      };
      const now = Date.now();
      const leads = Array.from({ length: count }, (_, index) => buildLead(org, index, random, now));
      // Bovenaan de kolom staat wie er het laatst in kwam.
      leads.sort((a, b) => Number(b.data.stageChangedAt) - Number(a.data.stageChangedAt));
      const positions = generateNKeysBetween(null, null, count);

      for (let start = 0; start < count; start += BATCH) {
        const batch = leads.slice(start, start + BATCH);
        const created = await tx.lead.createManyAndReturn({
          data: batch.map(({ data }, index) => ({ ...data, position: positions[start + index] })),
          select: { id: true, position: true },
        });
        const idAt = new Map(created.map((lead) => [lead.position, lead.id]));
        const withLead = <T extends object>(select: (lead: (typeof batch)[number]) => T[]) =>
          batch.flatMap((lead, index) =>
            select(lead).map((item) => ({ ...item, organizationId, leadId: idAt.get(positions[start + index])! })),
          );
        await tx.leadStageEvent.createMany({ data: withLead((lead) => lead.events) });
        await tx.activity.createMany({ data: withLead((lead) => lead.activities) });
        await tx.leadTag.createMany({ data: withLead((lead) => lead.tagIds.map((tagId) => ({ tagId }))) });
      }
    },
    { timeout: 120_000 },
  );
}

const TASK_TITLES =
  "Bellen over het voorstel|Terugbellen|Offerte nasturen|Afspraak inplannen|Connectieverzoek sturen|Follow-up";

/** Taken voor ruim de helft van de open leads, van een week geleden tot over drie weken, plus een paar losse. */
async function seedTasks(organizationId: string, random: Random) {
  const { next, pickFrom } = random;
  await basePrisma().$transaction(async (tx) => {
    await setTenant(tx, { organizationId, role: "owner" });
    if (await tx.task.findFirst({ select: { id: true } })) return;
    const leads = await tx.lead.findMany({
      where: { deletedAt: null, stage: { type: "OPEN" } },
      orderBy: { id: "asc" },
      select: { id: true, ownerId: true },
    });
    const now = today("Europe/Amsterdam");
    const buildTask = (
      assigneeId: string,
      leadId: string | null,
      title: string,
      isToday = false,
    ): Prisma.TaskCreateManyInput => {
      const isDone = !isToday && next() < 0.25;
      const days = isToday ? 0 : isDone ? -Math.floor(next() * 14) : Math.floor(next() * 28) - 7;
      return {
        organizationId,
        leadId,
        assigneeId,
        createdById: assigneeId,
        title,
        dueDate: toDbDate(addDays(now, days)),
        dueTime: next() < 0.3 ? toDbTime(`${9 + Math.floor(next() * 8)}:30`.padStart(5, "0")) : null,
        ...(isDone ? { completedAt: new Date(Date.now() + days * DAY - DAY / 24), completedById: assigneeId } : {}),
      };
    };
    const tasks = leads.flatMap((lead, index) =>
      index < 4 || next() < 0.6 ? buildTask(lead.ownerId, lead.id, pickFrom(TASK_TITLES), index < 4) : [],
    );
    if (leads[0]) tasks.push(buildTask(leads[0].ownerId, null, "Maandrapport voor de klant maken"));
    await tx.task.createMany({ data: tasks });
  });
}

/** Alleen organisaties, leads en taken, met de beheerder als enige eigenaar. Vaker draaien kan geen kwaad. */
async function seedForAdmin() {
  if (process.env.SEED_DEMO !== "true") return;
  const admin = await basePrisma().user.findFirst({
    where: { role: "admin" },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (!admin) {
    console.log("Demo-seed: er is nog geen beheerder, niets gedaan.");
    return;
  }
  for (const [index, { name, slug, share }] of DEMO_ORGANIZATIONS.entries()) {
    const existing = await basePrisma().organization.findUnique({ where: { slug }, select: { id: true } });
    const { id } = existing ?? (await provisionOrganization({ name, slug, ownerUserId: admin.id }));
    await seedLeads(id, [admin.id], Math.round(300 * share), createRandom(index + 1));
    await seedTasks(id, createRandom(index + 100));
  }
  console.log("Demo-seed: demo-organisaties staan klaar. Verwijder nu SEED_DEMO.");
}

async function main() {
  if (process.argv[2] === "--live") return seedForAdmin();
  const { hostname } = new URL(process.env.DATABASE_URL ?? "postgres://ontbreekt");
  if (!["localhost", "127.0.0.1"].includes(hostname)) {
    throw new Error("Demo-gegevens zijn alleen voor een lokale database.");
  }
  const total = Number(process.argv[2] ?? 300);
  if (!Number.isInteger(total) || total < 1) throw new Error("Geef een geheel aantal leads op.");

  const slugs = DEMO_ORGANIZATIONS.map((organization) => organization.slug);
  const existing = await basePrisma().organization.findMany({ where: { slug: { in: slugs } }, select: { id: true } });
  if (existing.length > 0) {
    // Een demo-database van vóór de taken krijgt die er alsnog bij; verder verandert er niets.
    for (const [index, { id }] of existing.entries()) await seedTasks(id, createRandom(index + 100));
    console.log("Demo-seed: de demo-organisaties bestaan al; alleen ontbrekende taken toegevoegd.");
    return;
  }

  const users = await createAccounts();
  if (process.env.DEMO_TWO_FACTOR === "true") await enableTwoFactor(users.consultant);
  for (const [index, { name, slug, share }] of DEMO_ORGANIZATIONS.entries()) {
    const { id: organizationId } = await provisionOrganization({ name, slug, ownerUserId: users.consultant });
    const owners = [users.consultant];
    if (index === 0) {
      await basePrisma().member.createMany({
        data: [
          { organizationId, userId: users.editor, role: "editor" },
          { organizationId, userId: users.viewer, role: "viewer" },
        ],
      });
      owners.push(users.editor);
    }
    await seedLeads(organizationId, owners, Math.round(total * share), createRandom(index + 1));
    await seedTasks(organizationId, createRandom(index + 100));
  }
  console.log(`Demo-seed: ${DEMO_ORGANIZATIONS.length} organisaties met samen ${total} leads aangemaakt.`);
  console.log(
    `Inloggen met ${Object.values(DEMO_ACCOUNTS)
      .map(({ email }) => email)
      .join(", ")}.`,
  );
  console.log("Het wachtwoord staat in prisma/seed/demo-accounts.ts.");
}

main()
  .catch((error: unknown) => {
    console.error("Demo-seed mislukt:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => basePrisma().$disconnect());

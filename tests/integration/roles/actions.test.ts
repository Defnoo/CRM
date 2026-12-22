import { readdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/lib/action-result";
import type { OrgRole } from "@/server/auth/permissions";
import type { SessionUser } from "@/server/auth/session";
import type { OrgContext } from "@/server/context/org-context";
import { basePrisma } from "@/server/db/client";
import { startImport } from "@/server/imports/service";
import { createLead, softDeleteLead } from "@/server/leads/service";
import { createTask } from "@/server/tasks/service";
import { addToOrganization, createOrganization, createUser } from "../../helpers/factories";

const session = vi.hoisted(() => ({ user: null as SessionUser | null }));
vi.mock("@/server/auth/session", () => ({ getSessionUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const importActions = await import("@/server/imports/actions");
const activityActions = await import("@/server/activities/actions");
const leadActions = await import("@/server/leads/actions");
const taskActions = await import("@/server/tasks/actions");
const memberActions = await import("@/server/members/actions");
const organizationActions = await import("@/server/organizations/actions");

type Target = {
  memberId: string;
  userId: string;
  leadId: string;
  deletedLeadId: string;
  activityId: string;
  taskId: string;
  importJobId: string;
};
type OrgCase = {
  run: (slug: string, target: Target) => Promise<ActionResult<unknown>>;
  /** Wie mag dit? "editor" = ook de eigenaar; "admin" = alleen een eigenaar die ook platform-admin is. */
  allowed: "editor" | "owner" | "admin";
  /** Terughalen uit het archief moet juist wel kunnen. */
  worksWhenArchived?: boolean;
};

const FORBIDDEN = "Je hebt geen rechten voor deze actie.";
const NOT_FOUND = "Deze organisatie bestaat niet of je hebt geen toegang.";
const newEmail = () => `${crypto.randomUUID()}@example.test`;

const ORG_ACTIONS: Record<string, OrgCase> = {
  updateOrganizationAction: {
    run: (slug) => organizationActions.updateOrganizationAction(slug, { name: "Nieuwe naam", slug }),
    allowed: "owner",
  },
  archiveOrganizationAction: {
    run: (slug) => organizationActions.archiveOrganizationAction(slug, { archived: false }),
    allowed: "admin",
    worksWhenArchived: true,
  },
  addMemberAction: {
    run: (slug) => memberActions.addMemberAction(slug, { name: "Nieuw Lid", email: newEmail(), role: "viewer" }),
    allowed: "admin",
  },
  updateMemberRoleAction: {
    run: (slug, { memberId }) => memberActions.updateMemberRoleAction(slug, { memberId, role: "viewer" }),
    allowed: "admin",
  },
  resetMemberPasswordAction: {
    run: (slug, { memberId }) => memberActions.resetMemberPasswordAction(slug, { memberId }),
    allowed: "admin",
  },
  removeMemberAction: {
    run: (slug, { memberId }) => memberActions.removeMemberAction(slug, { memberId }),
    allowed: "admin",
  },
  createLeadAction: {
    run: (slug) => leadActions.createLeadAction(slug, { firstName: "Nieuw", source: "LINKEDIN" }),
    allowed: "editor",
  },
  checkLeadEmailAction: {
    run: (slug) => leadActions.checkLeadEmailAction(slug, { email: newEmail() }),
    allowed: "editor",
  },
  updateLeadAction: {
    run: (slug, { leadId }) => leadActions.updateLeadAction(slug, { leadId, company: "Gewijzigd BV" }),
    allowed: "editor",
  },
  changeLeadStageAction: {
    run: (slug, { leadId }) => leadActions.changeLeadStageAction(slug, { leadId, stageId: nextStageId }),
    allowed: "editor",
  },
  deleteLeadAction: { run: (slug, { leadId }) => leadActions.deleteLeadAction(slug, { leadId }), allowed: "owner" },
  restoreLeadAction: {
    run: (slug, { deletedLeadId }) => leadActions.restoreLeadAction(slug, { leadId: deletedLeadId }),
    allowed: "owner",
  },
  bulkUpdateLeadsAction: {
    run: (slug, { leadId }) =>
      leadActions.bulkUpdateLeadsAction(slug, { leadIds: [leadId], change: { type: "addTag", tag: "Bulk" } }),
    allowed: "editor",
  },
  bulkDeleteLeadsAction: {
    run: (slug, { leadId }) => leadActions.bulkDeleteLeadsAction(slug, { leadIds: [leadId] }),
    allowed: "owner",
  },
  bulkRestoreLeadsAction: {
    run: (slug, { deletedLeadId }) => leadActions.bulkRestoreLeadsAction(slug, { leadIds: [deletedLeadId] }),
    allowed: "owner",
  },
  selectAllLeadsAction: {
    run: (slug) => leadActions.selectAllLeadsAction(slug, { query: "zoek=doel" }),
    allowed: "editor",
  },
  createActivityAction: {
    run: (slug, { leadId }) => activityActions.createActivityAction(slug, { leadId, type: "CALL", body: "Gebeld" }),
    allowed: "editor",
  },
  updateActivityAction: {
    run: (slug, { activityId }) =>
      activityActions.updateActivityAction(slug, {
        activityId,
        body: "Aangepast",
        occurredAt: new Date().toISOString(),
      }),
    allowed: "editor",
  },
  createTaskAction: {
    run: (slug, { leadId }) => taskActions.createTaskAction(slug, { title: "Bellen", dueDate: "2026-12-23", leadId }),
    allowed: "editor",
  },
  updateTaskAction: {
    run: (slug, { taskId }) => taskActions.updateTaskAction(slug, { taskId, title: "Gewijzigd" }),
    allowed: "editor",
  },
  completeTaskAction: {
    run: (slug, { taskId }) => taskActions.completeTaskAction(slug, { taskId }),
    allowed: "editor",
  },
  reopenTaskAction: {
    run: (slug, { taskId }) => taskActions.reopenTaskAction(slug, { taskId }),
    allowed: "editor",
  },
  deleteTaskAction: { run: (slug, { taskId }) => taskActions.deleteTaskAction(slug, { taskId }), allowed: "editor" },
  searchLeadsAction: { run: (slug) => leadActions.searchLeadsAction(slug, { query: "doel" }), allowed: "editor" },
  checkImportEmailsAction: {
    run: (slug) => importActions.checkImportEmailsAction(slug, { emails: [newEmail()] }),
    allowed: "editor",
  },
  startImportAction: { run: (slug) => importActions.startImportAction(slug, importInput()), allowed: "editor" },
  importBatchAction: {
    run: (slug, { importJobId }) =>
      importActions.importBatchAction(slug, {
        jobId: importJobId,
        offset: 0,
        rows: [{ values: { firstName: "Rij" } }],
      }),
    allowed: "editor",
  },
  deleteActivityAction: {
    run: (slug, { activityId }) => activityActions.deleteActivityAction(slug, { activityId }),
    allowed: "editor",
  },
};
const importInput = () => ({
  fileName: "leads.csv",
  totalRows: 1,
  mapping: [{ column: "Voornaam", field: "firstName" as const }],
  defaults: {
    source: "EVENT" as const,
    sourceDetail: null,
    stageId: nextStageId,
    ownerId: ownerCtx.actor.userId,
    tags: [],
  },
});
const USER_ACTIONS = [
  "createOrganizationAction",
  "changePasswordAction",
  "signOutAction",
  // Zie services/two-factor.test.ts.
  "verifySignInCodeAction",
  "startTwoFactorAction",
  "confirmTwoFactorAction",
  "renewBackupCodesAction",
  "disableTwoFactorAction",
];

let slug: string;
let organizationId: string;
let admin: SessionUser;
let target: Target;
let ownerCtx: OrgContext;
let nextStageId: string;
const users = {} as Record<OrgRole | "outsider", SessionUser>;

beforeAll(async () => {
  const { owner, ctx } = await createOrganization();
  admin = owner;
  slug = ctx.organization.slug;
  organizationId = ctx.organization.id;
  ownerCtx = ctx;
  nextStageId = (await ctx.db.pipelineStage.findFirstOrThrow({ where: { name: "Benaderd" } })).id;
  for (const role of ["owner", "editor", "viewer"] as const) {
    users[role] = await createUser();
    await addToOrganization(organizationId, users[role].id, role);
  }
  users.outsider = await createUser();
});

beforeEach(async () => {
  session.user = null;
  const user = await createUser();
  await basePrisma().account.create({
    data: { userId: user.id, accountId: user.id, providerId: "credential", password: "oud" },
  });
  const member = await addToOrganization(organizationId, user.id, "editor");
  const lead = await createLead(ownerCtx, { firstName: "Doel", source: "OTHER" });
  const deleted = await createLead(ownerCtx, { firstName: "Verwijderd", source: "OTHER" });
  await softDeleteLead(ownerCtx, { leadId: deleted.id });
  // Van de editor zelf, zodat de 24-uursregel hier geen rol speelt (zie leads.test.ts).
  const activity = await ownerCtx.db.activity.create({
    data: { organizationId, leadId: lead.id, type: "NOTE", body: "Notitie", createdById: users.editor.id },
  });
  const task = await createTask(ownerCtx, { title: "Taak", dueDate: "2026-12-22", leadId: lead.id });
  const { jobId } = await startImport(ownerCtx, importInput());
  target = {
    memberId: member.id,
    userId: user.id,
    leadId: lead.id,
    deletedLeadId: deleted.id,
    activityId: activity.id,
    taskId: task.id,
    importJobId: jobId,
  };
});

it("elke Server Action staat in deze test", async () => {
  const root = path.resolve("src/server");
  const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter(
    (file) => path.basename(file) === "actions.ts" && !file.startsWith("context"),
  );
  const names: string[] = [];
  for (const file of files)
    names.push(...Object.keys(await import(/* @vite-ignore */ pathToFileURL(path.join(root, file)).href)));
  expect(names.sort()).toEqual([...Object.keys(ORG_ACTIONS), ...USER_ACTIONS].sort());
});

describe.each(Object.entries(ORG_ACTIONS))("%s", (_name, { run, allowed, worksWhenArchived }) => {
  const refused = allowed === "editor" ? (["viewer"] as const) : (["editor", "viewer"] as const);
  it.each(refused)("weigert %s", async (role) => {
    session.user = users[role];
    expect(await run(slug, target)).toEqual({ ok: false, error: FORBIDDEN });
    // Ook een platform-admin krijgt binnen een organisatie niet meer dan zijn rol.
    session.user = { ...users[role], isPlatformAdmin: true };
    expect(await run(slug, target)).toEqual({ ok: false, error: FORBIDDEN });
  });

  it.runIf(allowed === "editor")("mag voor een editor", async () => {
    session.user = users.editor;
    expect(await run(slug, target)).toMatchObject({ ok: true });
  });

  it(`eigenaar zonder platform-admin: ${allowed === "admin" ? "geweigerd" : "mag"}`, async () => {
    session.user = users.owner;
    const result = await run(slug, target);
    if (allowed !== "admin") expect(result).toMatchObject({ ok: true });
    else expect(result).toEqual({ ok: false, error: FORBIDDEN });
  });

  it("mag voor de eigenaar die platform-admin is", async () => {
    session.user = admin;
    expect(await run(slug, target)).toMatchObject({ ok: true });
  });

  it("geeft een buitenstaander en een onbekende organisatie exact hetzelfde antwoord", async () => {
    session.user = { ...users.outsider, isPlatformAdmin: true };
    const outsider = await run(slug, target);
    expect(outsider).toEqual({ ok: false, error: NOT_FOUND });
    expect(await run("bestaat-niet", target)).toEqual(outsider);
  });

  it("weigert zonder sessie, vóór de eerste stappen en in een gearchiveerde organisatie", async () => {
    expect(await run(slug, target)).toMatchObject({ ok: false, error: "Je bent uitgelogd. Log opnieuw in." });
    session.user = { ...admin, mustChangePassword: true };
    expect(await run(slug, target)).toMatchObject({ ok: false, error: "Kies eerst een nieuw wachtwoord." });
    session.user = { ...admin, mustSetUpTwoFactor: true };
    expect(await run(slug, target)).toMatchObject({ ok: false, error: "Stel eerst tweestapsverificatie in." });

    const { owner, ctx } = await createOrganization();
    await basePrisma().organization.update({ where: { id: ctx.organization.id }, data: { archivedAt: new Date() } });
    session.user = owner;
    expect(await run(ctx.organization.slug, target)).toMatchObject(
      worksWhenArchived ? { ok: true } : { ok: false, error: expect.stringContaining("gearchiveerd") },
    );
  });
});

describe("leden van een andere organisatie", () => {
  it.each(["updateMemberRoleAction", "resetMemberPasswordAction", "removeMemberAction"])(
    "%s raakt ze niet",
    async (name) => {
      const other = await createOrganization();
      session.user = other.owner;
      const before = await basePrisma().account.findFirst({ where: { userId: target.userId } });
      const result = await ORG_ACTIONS[name].run(other.ctx.organization.slug, target);
      expect(result).toEqual({ ok: false, error: "Dit lid bestaat niet (meer)." });
      expect(await basePrisma().member.findUnique({ where: { id: target.memberId } })).toMatchObject({
        role: "editor",
      });
      expect(await basePrisma().account.findFirst({ where: { userId: target.userId } })).toEqual(before);
    },
  );
});

describe("leads van een andere organisatie", () => {
  const LEAD_ACTIONS = [
    "updateLeadAction",
    "changeLeadStageAction",
    "deleteLeadAction",
    "restoreLeadAction",
    "createActivityAction",
    "updateActivityAction",
    "deleteActivityAction",
    "createTaskAction",
    "updateTaskAction",
    "completeTaskAction",
    "deleteTaskAction",
  ];
  it.each(LEAD_ACTIONS)("%s raakt ze niet", async (name) => {
    const other = await createOrganization();
    session.user = other.owner;
    const snapshot = () =>
      ownerCtx.db.lead.findMany({
        where: { id: { in: [target.leadId, target.deletedLeadId] }, deletedAt: undefined },
        include: { activities: { orderBy: { id: "asc" } }, tasks: { orderBy: { id: "asc" } } },
        orderBy: { id: "asc" },
      });
    const before = await snapshot();
    expect(await ORG_ACTIONS[name].run(other.ctx.organization.slug, target)).toMatchObject({ ok: false });
    expect(await snapshot()).toEqual(before);
  });

  it.each(["bulkUpdateLeadsAction", "bulkDeleteLeadsAction", "bulkRestoreLeadsAction"])(
    "%s slaat ze over",
    async (name) => {
      const other = await createOrganization();
      session.user = other.owner;
      const where = { id: { in: [target.leadId, target.deletedLeadId] }, deletedAt: undefined };
      const snapshot = () => ownerCtx.db.lead.findMany({ where, include: { tags: true }, orderBy: { id: "asc" } });
      const before = await snapshot();
      expect(await ORG_ACTIONS[name].run(other.ctx.organization.slug, target)).toMatchObject({
        ok: true,
        data: { done: 0, failed: 1 },
      });
      expect(await snapshot()).toEqual(before);
    },
  );
});

describe("bescherming van eigenaren en beheerders", () => {
  it("een eigenaar is niet te wijzigen, resetten of verwijderen", async () => {
    session.user = admin;
    const owner = await basePrisma().member.findFirstOrThrow({ where: { organizationId, userId: users.owner.id } });
    for (const name of ["updateMemberRoleAction", "resetMemberPasswordAction", "removeMemberAction"]) {
      expect(await ORG_ACTIONS[name].run(slug, { ...target, memberId: owner.id })).toMatchObject({
        ok: false,
        error: expect.stringContaining("eigenaar"),
      });
    }
  });

  it("het wachtwoord van een andere beheerder is niet te resetten", async () => {
    session.user = admin;
    const otherAdmin = await createUser({ role: "admin" });
    const member = await addToOrganization(organizationId, otherAdmin.id, "editor");
    expect(await memberActions.resetMemberPasswordAction(slug, { memberId: member.id })).toMatchObject({ ok: false });
  });

  it("de rol eigenaar kan niet worden toegekend, ook niet via een directe aanroep", async () => {
    session.user = admin;
    const role = "owner" as "editor";
    expect(await memberActions.updateMemberRoleAction(slug, { memberId: target.memberId, role })).toMatchObject({
      ok: false,
      fieldErrors: { role: expect.any(String) },
    });
    expect(await memberActions.addMemberAction(slug, { name: "Xx", email: newEmail(), role })).toMatchObject({
      ok: false,
    });
  });
});

describe("createOrganizationAction", () => {
  const input = () => ({ name: "Nieuwe Klant", slug: `klant-${crypto.randomUUID().slice(0, 8)}` });

  it("mag alleen voor de platform-admin", async () => {
    expect(await organizationActions.createOrganizationAction(input())).toMatchObject({ ok: false });
    for (const user of Object.values(users)) {
      session.user = user;
      expect(await organizationActions.createOrganizationAction(input())).toEqual({ ok: false, error: FORBIDDEN });
    }
    session.user = admin;
    expect(await organizationActions.createOrganizationAction(input())).toMatchObject({ ok: true });
  });

  it("meldt een bezette url-naam bij het veld", async () => {
    session.user = admin;
    expect(await organizationActions.createOrganizationAction({ name: "Dubbel", slug })).toMatchObject({
      ok: false,
      fieldErrors: { slug: "Deze url-naam is al in gebruik" },
    });
  });
});

import { beforeAll, describe, expect, it, vi } from "vitest";
import { getAuth } from "@/server/auth/auth";
import { loadOrgContext, type OrgContext } from "@/server/context/org-context";
import { basePrisma } from "@/server/db/client";
import { addMember, removeMember, resetMemberPassword, updateMemberRole } from "@/server/members/service";
import { DEFAULT_LOST_REASONS, DEFAULT_STAGES } from "@/server/system/organization-defaults";
import { provisionOrganization } from "@/server/system/org-provisioning";
import { createOrganization, createUser } from "../../helpers/factories";

let ip = 0;
/** Inloggen via dezelfde route als de browser, dus met rate limiting. */
async function signIn(email: string, password: string, clientIp = `10.0.0.${++ip}`) {
  const { POST } = await import("@/app/api/auth/[...all]/route");
  return POST(
    new Request("http://localhost:3000/api/auth/sign-in/email", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000", "X-Real-IP": clientIp },
      body: JSON.stringify({ email, password }),
    }),
  );
}
const cookieOf = (response: Response) =>
  new Headers({
    cookie: response.headers
      .getSetCookie()
      .map((cookie) => cookie.split(";")[0])
      .join("; "),
  });
const newEmail = () => `${crypto.randomUUID()}@example.test`;

let ctx: OrgContext;
beforeAll(async () => {
  ({ ctx } = await createOrganization());
});

async function createClient(email = newEmail()) {
  const result = await addMember(ctx, { name: "Klant Kees", email, role: "editor" });
  if (result.kind !== "created") throw new Error("Account bestond al");
  const user = await basePrisma().user.findUniqueOrThrow({ where: { email } });
  const member = await ctx.db.member.findFirstOrThrow({ where: { userId: user.id } });
  return { email, password: result.temporaryPassword, user, member };
}

describe("organisatie aanmaken", () => {
  it("maakt pipeline, fases met meetpunten en verliesredenen", async () => {
    expect(await ctx.db.pipeline.findMany()).toMatchObject([{ isDefault: true, entityType: "LEAD" }]);
    const stages = await ctx.db.pipelineStage.findMany({ orderBy: { order: "asc" } });
    expect(stages.map(({ name, type, metricKey }) => ({ name, type, metricKey }))).toEqual(
      DEFAULT_STAGES.map(({ name, type, metricKey }) => ({ name, type, metricKey: metricKey ?? null })),
    );
    expect(await ctx.db.lostReason.count()).toBe(DEFAULT_LOST_REASONS.length);
  });

  it("laat niets achter als de url-naam bezet is", async () => {
    const user = await createUser({ role: "admin" });
    await expect(
      provisionOrganization({ name: "Dubbel", slug: ctx.organization.slug, ownerUserId: user.id }),
    ).rejects.toThrow();
    expect(await basePrisma().member.count({ where: { userId: user.id } })).toBe(0);
  });

  it("staat maar één standaardpipeline toe", async () => {
    await expect(
      ctx.db.pipeline.create({ data: { organizationId: ctx.organization.id, name: "Tweede", isDefault: true } }),
    ).rejects.toThrow();
  });
});

describe("account met tijdelijk wachtwoord", () => {
  it("kan inloggen, moet het wachtwoord wijzigen, en het oude werkt daarna niet meer", async () => {
    const client = await createClient();
    expect(client.user).toMatchObject({ role: "user", mustChangePassword: true });

    const response = await signIn(client.email.toUpperCase(), client.password);
    expect(response.status).toBe(200);
    const headers = cookieOf(response);
    const session = await getAuth().api.getSession({ headers });
    expect(session?.user).toMatchObject({ id: client.user.id, mustChangePassword: true });
    const otherDevice = cookieOf(await signIn(client.email, client.password));

    vi.resetModules();
    vi.doMock("next/headers", () => ({
      headers: async () => headers,
      cookies: async () => ({ set: () => {}, toString: () => headers.get("cookie") }),
    }));
    const { changePasswordAction } = await import("@/server/account/actions");
    const next = "mijn eigen wachtwoord 1";
    const wrong = await changePasswordAction({
      currentPassword: "verkeerd-verkeerd",
      newPassword: next,
      confirmPassword: next,
    });
    expect(wrong).toMatchObject({ ok: false, fieldErrors: { currentPassword: "Dit wachtwoord klopt niet" } });
    const changed = await changePasswordAction({
      currentPassword: client.password,
      newPassword: next,
      confirmPassword: next,
    });
    expect(changed).toEqual({ ok: true, data: undefined });
    vi.doUnmock("next/headers");

    expect(await basePrisma().user.findUnique({ where: { id: client.user.id } })).toMatchObject({
      mustChangePassword: false,
    });
    expect(await getAuth().api.getSession({ headers: otherDevice })).toBeNull();
    expect((await signIn(client.email, client.password)).status).toBe(401);
    expect((await signIn(client.email, next)).status).toBe(200);
  });

  it("slaat het wachtwoord nergens leesbaar op", async () => {
    const client = await createClient();
    const account = await basePrisma().account.findFirstOrThrow({ where: { userId: client.user.id } });
    expect(account.password).toBeTruthy();
    expect(JSON.stringify([account, client.user])).not.toContain(client.password);
  });

  it("resetten beëindigt sessies en vervangt het wachtwoord", async () => {
    const client = await createClient();
    const headers = cookieOf(await signIn(client.email, client.password));
    const { temporaryPassword } = await resetMemberPassword(ctx, { memberId: client.member.id });
    expect(await getAuth().api.getSession({ headers })).toBeNull();
    expect((await signIn(client.email, client.password)).status).toBe(401);
    expect((await signIn(client.email, temporaryPassword)).status).toBe(200);
  });
});

describe("leden", () => {
  it("een bestaand account krijgt alleen toegang; het wachtwoord blijft werken", async () => {
    const client = await createClient();
    const other = await createOrganization();
    expect(await addMember(other.ctx, { name: "Andere naam", email: client.email, role: "viewer" })).toEqual({
      kind: "linked",
    });
    expect((await signIn(client.email, client.password)).status).toBe(200);
    expect(await basePrisma().user.findUnique({ where: { id: client.user.id } })).toMatchObject({ name: "Klant Kees" });
    const again = addMember(other.ctx, { name: "Nog eens", email: client.email, role: "viewer" });
    await expect(again).rejects.toMatchObject({ fieldErrors: { email: expect.stringContaining("al lid") } });
  });

  it("rol wijzigen en verwijderen werken bij het eerstvolgende verzoek", async () => {
    const client = await createClient();
    const user = { id: client.user.id, name: client.user.name, isPlatformAdmin: false };
    const load = () => loadOrgContext(user, ctx.organization.slug);
    expect((await load())?.can("lead", "create")).toBe(true);
    await updateMemberRole(ctx, { memberId: client.member.id, role: "viewer" });
    expect((await load())?.can("lead", "create")).toBe(false);
    await removeMember(ctx, { memberId: client.member.id });
    expect(await load()).toBeNull();
  });
});

describe("inlogroute", () => {
  it("laat alleen inloggen toe; alle andere eindpunten van Better Auth zijn dicht", async () => {
    const route = await import("@/app/api/auth/[...all]/route");
    expect(Object.keys(route)).toEqual(["POST"]);
    for (const path of [
      "sign-up/email",
      "change-password",
      "update-user",
      "sign-out",
      "admin/create-user",
      "admin/set-role",
      "admin/set-user-password",
      "admin/impersonate-user",
      "organization/create",
      "organization/update-member-role",
      "organization/add-member",
      "sign-in/email/",
      "sign-in/email/../../admin/set-role",
      "Sign-In/Email",
    ]) {
      const response = await route.POST(
        new Request(`http://localhost:3000/api/auth/${path}`, { method: "POST", body: "{}" }),
      );
      expect(response.status, path).toBe(404);
    }
  });

  it("blokkeert na 10 pogingen per minuut, per IP-adres", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++)
      statuses.push((await signIn("niemand@example.test", "fout-fout-fout", "10.9.9.9")).status);
    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(401));
    expect(statuses.slice(10)).toEqual([429, 429]);
    expect((await signIn("niemand@example.test", "fout-fout-fout", "10.9.9.10")).status).toBe(401);
  });
});

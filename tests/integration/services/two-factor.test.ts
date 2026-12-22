import { execFileSync } from "node:child_process";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getAuth } from "@/server/auth/auth";
import { basePrisma } from "@/server/db/client";
import { addMember, resetMemberPassword } from "@/server/members/service";
import { createOrganization } from "../../helpers/factories";
import { totpCode } from "../../helpers/totp";

/** Een browser: onthoudt cookies van de inlogroute en van Server Actions. */
const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: [...jar].map(([name, value]) => `${name}=${value}`).join("; ") }),
  cookies: async () => ({
    toString: () => [...jar].map(([name, value]) => `${name}=${value}`).join("; "),
    set: (name: string, value: string, options?: { maxAge?: number }) =>
      options?.maxAge === 0 ? jar.delete(name) : jar.set(name, encodeURIComponent(value)),
  }),
}));
vi.mock("react", async (original) => ({ ...(await original<object>()), cache: (fn: unknown) => fn }));

const { POST } = await import("@/app/api/auth/[...all]/route");
const actions = await import("@/server/account/actions");
const { getSessionUser } = await import("@/server/auth/session");

const PASSWORD = "een goed wachtwoord 1";
let ip = 0;

async function signIn(email: string, password = PASSWORD) {
  const response = await POST(
    new Request("http://localhost:3000/api/auth/sign-in/email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        "X-Real-IP": `10.3.0.${++ip}`,
        cookie: [...jar].map(([name, value]) => `${name}=${value}`).join("; "),
      },
      body: JSON.stringify({ email, password }),
    }),
  );
  for (const cookie of response.headers.getSetCookie()) {
    const [, name, value] = /^([^=]+)=([^;]*)/.exec(cookie)!;
    if (/max-age=0/i.test(cookie)) jar.delete(name);
    else jar.set(name, value);
  }
  return response.json();
}

async function createAccount(role: "admin" | "user" = "admin") {
  const { password: hasher } = await getAuth().$context;
  const user = await basePrisma().user.create({
    data: { name: "Tweestaps Test", email: `${crypto.randomUUID()}@example.test`, role },
  });
  await basePrisma().account.create({
    data: { userId: user.id, accountId: user.id, providerId: "credential", password: await hasher.hash(PASSWORD) },
  });
  return user;
}

async function enable() {
  const setup = await actions.startTwoFactorAction({ password: PASSWORD });
  if (!setup.ok) throw new Error(setup.error);
  expect(await actions.confirmTwoFactorAction({ code: totpCode(setup.data.secret) })).toMatchObject({ ok: true });
  return setup.data;
}

beforeEach(() => jar.clear());

describe("instellen", () => {
  it("is voor een beheerder verplicht: tot die tijd kan er niets anders", async () => {
    const admin = await createAccount();
    await signIn(admin.email);
    expect(await getSessionUser()).toMatchObject({ hasTwoFactor: false, mustSetUpTwoFactor: true });
    const { createOrganizationAction } = await import("@/server/organizations/actions");
    expect(await createOrganizationAction({ name: "Mag niet", slug: "mag-niet" })).toEqual({
      ok: false,
      error: "Stel eerst tweestapsverificatie in.",
    });

    const wrong = await actions.startTwoFactorAction({ password: "fout" });
    expect(wrong).toMatchObject({ ok: false, fieldErrors: { password: "Dit wachtwoord klopt niet" } });
    const setup = await actions.startTwoFactorAction({ password: PASSWORD });
    if (!setup.ok) throw new Error(setup.error);
    expect(setup.data.qrCode).toMatch(/^data:image\/svg/);
    expect(setup.data.backupCodes).toHaveLength(10);

    // Zonder geldige code staat het nog niet aan.
    expect(await actions.confirmTwoFactorAction({ code: "000000" })).toMatchObject({
      ok: false,
      fieldErrors: { code: "Deze code klopt niet" },
    });
    expect(await getSessionUser()).toMatchObject({ mustSetUpTwoFactor: true });
    expect(await actions.confirmTwoFactorAction({ code: totpCode(setup.data.secret) })).toMatchObject({ ok: true });
    expect(await getSessionUser()).toMatchObject({ id: admin.id, hasTwoFactor: true, mustSetUpTwoFactor: false });
  });

  it("logt andere apparaten uit en bewaart geheim en herstelcodes versleuteld", async () => {
    const admin = await createAccount();
    await signIn(admin.email);
    const otherDevice = new Map(jar);
    jar.clear();
    await signIn(admin.email);
    const { secret, backupCodes } = await enable();
    expect(await basePrisma().session.count({ where: { userId: admin.id } })).toBe(1);
    expect(await getSessionUser()).toMatchObject({ id: admin.id });
    jar.clear();
    otherDevice.forEach((value, name) => jar.set(name, value));
    expect(await getSessionUser()).toBeNull();

    const stored = JSON.stringify(await basePrisma().twoFactor.findUniqueOrThrow({ where: { userId: admin.id } }));
    for (const value of [secret, Buffer.from(secret).toString("base64"), ...backupCodes]) {
      expect(stored).not.toContain(value);
    }
  });

  it("is voor een klantaccount een keuze", async () => {
    const user = await createAccount("user");
    await signIn(user.email);
    expect(await getSessionUser()).toMatchObject({ mustSetUpTwoFactor: false });
    await enable();
    expect(await actions.disableTwoFactorAction({ password: "fout" })).toMatchObject({ ok: false });
    expect(await actions.disableTwoFactorAction({ password: PASSWORD })).toMatchObject({ ok: true });
    expect(await getSessionUser()).toMatchObject({ id: user.id, hasTwoFactor: false });
  });
});

describe("inloggen", () => {
  it("geeft na alleen het wachtwoord nog geen sessie", async () => {
    const admin = await createAccount();
    await signIn(admin.email);
    const { secret } = await enable();
    jar.clear();

    expect(await signIn(admin.email)).toMatchObject({ twoFactorRedirect: true });
    expect(await getSessionUser()).toBeNull();
    expect(await basePrisma().session.count({ where: { userId: admin.id } })).toBe(1);
    expect(await actions.verifySignInCodeAction({ code: "000000" })).toMatchObject({ ok: false });
    expect(await getSessionUser()).toBeNull();
    // Een code met een spatie ertussen, zoals apps hem tonen.
    const code = totpCode(secret).replace(/^(...)/, "$1 ");
    expect(await actions.verifySignInCodeAction({ code })).toMatchObject({ ok: true });
    expect(await getSessionUser()).toMatchObject({ id: admin.id });
  });

  it("een code zonder wachtwoord doet niets", async () => {
    expect(await actions.verifySignInCodeAction({ code: "123456" })).toMatchObject({
      ok: false,
      error: expect.stringContaining("Log opnieuw in"),
    });
  });

  it("een herstelcode werkt één keer; nieuwe codes vervangen de oude", async () => {
    const admin = await createAccount();
    await signIn(admin.email);
    const { backupCodes } = await enable();
    const signInWith = async (code: string) => {
      jar.clear();
      await signIn(admin.email);
      return actions.verifySignInCodeAction({ code });
    };
    expect(await signInWith(backupCodes[0])).toMatchObject({ ok: true });
    expect(await signInWith(backupCodes[0])).toMatchObject({ ok: false });
    expect(await signInWith(backupCodes[1])).toMatchObject({ ok: true });
    const renewed = await actions.renewBackupCodesAction({ password: PASSWORD });
    if (!renewed.ok) throw new Error(renewed.error);
    expect(await signInWith(backupCodes[2])).toMatchObject({ ok: false });
    expect(await signInWith(renewed.data[0])).toMatchObject({ ok: true });
  });

  it("stopt na 5 foute codes per poging en vergrendelt na 10", async () => {
    const admin = await createAccount();
    await signIn(admin.email);
    const { secret } = await enable();
    const guess = async () => {
      const result = await actions.verifySignInCodeAction({ code: "000000" });
      return result.ok ? "ok" : (result.fieldErrors?.code ?? result.error);
    };
    jar.clear();
    await signIn(admin.email);
    for (let i = 0; i < 5; i++) expect(await guess()).toBe("Deze code klopt niet");
    expect(await actions.verifySignInCodeAction({ code: totpCode(secret) })).toMatchObject({ ok: false });

    jar.clear();
    await signIn(admin.email);
    for (let i = 0; i < 5; i++) expect(await guess()).toBe("Deze code klopt niet");
    jar.clear();
    await signIn(admin.email);
    expect(await actions.verifySignInCodeAction({ code: totpCode(secret) })).toMatchObject({
      ok: false,
      error: expect.stringContaining("Te veel foute codes"),
    });
  });
});

it("een wachtwoordreset door de consultant zet tweestapsverificatie uit", async () => {
  const { ctx } = await createOrganization();
  const email = `${crypto.randomUUID()}@example.test`;
  const added = await addMember(ctx, { name: "Klant", email, role: "editor" });
  if (added.kind !== "created") throw new Error("Bestond al");
  const user = await basePrisma().user.update({ where: { email }, data: { mustChangePassword: false } });
  const member = await ctx.db.member.findFirstOrThrow({ where: { userId: user.id } });
  await signIn(email, added.temporaryPassword);
  const setup = await actions.startTwoFactorAction({ password: added.temporaryPassword });
  if (!setup.ok) throw new Error(setup.error);
  await actions.confirmTwoFactorAction({ code: totpCode(setup.data.secret) });

  const { temporaryPassword } = await resetMemberPassword(ctx, { memberId: member.id });
  jar.clear();
  expect(await signIn(email, temporaryPassword)).not.toHaveProperty("twoFactorRedirect");
  expect(await getSessionUser()).toMatchObject({ mustChangePassword: true, hasTwoFactor: false });
});

it("SEED_ADMIN_RESET laat een buitengesloten beheerder weer binnen", async () => {
  const admin = await createAccount();
  await signIn(admin.email);
  await enable();
  const runSeed = (email: string) =>
    execFileSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "prisma/seed/index.ts"], {
      env: {
        ...process.env,
        SEED_ADMIN_EMAIL: email,
        SEED_ADMIN_PASSWORD: "tijdelijk-herstel-1",
        SEED_ADMIN_RESET: "true",
      },
      encoding: "utf8",
      stdio: "pipe",
    });
  // Een gewoon account krijgt zo geen ander wachtwoord.
  const client = await createAccount("user");
  expect(() => runSeed(client.email)).toThrow(/geen beheerder/);

  expect(runSeed(admin.email.toUpperCase())).toContain("toegang van de beheerder hersteld");
  expect(await getSessionUser()).toBeNull();
  jar.clear();
  expect(await signIn(admin.email)).toMatchObject({ code: "INVALID_EMAIL_OR_PASSWORD" });
  await signIn(admin.email, "tijdelijk-herstel-1");
  expect(await getSessionUser()).toMatchObject({ id: admin.id, mustChangePassword: true, mustSetUpTwoFactor: true });
});

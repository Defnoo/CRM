import { describe, expect, it } from "vitest";
import { initials } from "@/components/shared/initials";
import { switchTargetPath } from "@/lib/routes";
import { addMemberSchema } from "@/lib/schemas/member";
import { organizationSchema } from "@/lib/schemas/organization";
import { changePasswordSchema } from "@/lib/schemas/password";
import { slugify } from "@/lib/slug";
import { generateTemporaryPassword } from "@/server/auth/temporary-password";

describe("switchTargetPath", () => {
  it.each([
    ["/o/a/dashboard", "/o/b/dashboard"],
    ["/o/a/pipeline", "/o/b/pipeline"],
    ["/o/a/taken", "/o/b/taken"],
    ["/o/a/leads/0192-abc", "/o/b/leads"],
    ["/o/a/import", "/o/b/import"],
    ["/o/a/import/0192-abc", "/o/b/import"],
    ["/o/a/instellingen", "/o/b/instellingen"],
    ["/o/a/instellingen/leden", "/o/b/instellingen/leden"],
    ["/o/a/instellingen/formulieren/0192-abc", "/o/b/instellingen/formulieren"],
    ["/o/a", "/o/b/dashboard"],
    ["/o/a/onbekend", "/o/b/dashboard"],
    ["/account", "/o/b/dashboard"],
    ["/", "/o/b/dashboard"],
  ])("%s → %s (eigenaar)", (from, to) => {
    expect(switchTargetPath(from, "b", "owner")).toBe(to);
  });

  it("gaat naar het dashboard als je in het doel de rechten mist", () => {
    expect(switchTargetPath("/o/a/instellingen/leden", "b", "editor")).toBe("/o/b/dashboard");
    expect(switchTargetPath("/o/a/leads", "b", "viewer")).toBe("/o/b/leads");
    expect(switchTargetPath("/o/a/import", "b", "editor")).toBe("/o/b/import");
    expect(switchTargetPath("/o/a/import", "b", "viewer")).toBe("/o/b/dashboard");
  });
});

describe("slugify", () => {
  it.each([
    ["Bakkerij Jansen & Zn.", "bakkerij-jansen-zn"],
    ["  Café Één  ", "cafe-een"],
    ["Ivo's Leads", "ivos-leads"],
    ["***", ""],
  ])("%s → %s", (name, slug) => expect(slugify(name)).toBe(slug));

  it("levert ook bij een lange naam een geldige url-naam", () => {
    const slug = slugify("a".repeat(47) + " bcd");
    expect(organizationSchema.safeParse({ name: "Naam", slug }).success).toBe(true);
  });
});

describe("schema's", () => {
  it("weigert ongeldige url-namen", () => {
    for (const slug of ["A", "Hoofdletter", "-a-", "a--b", "a/b", "../x", ""]) {
      expect(organizationSchema.safeParse({ name: "Naam", slug }).success).toBe(false);
    }
  });

  it("normaliseert het e-mailadres en staat de rol eigenaar niet toe", () => {
    const parsed = addMemberSchema.parse({ name: " Eva ", email: " Eva@Example.TEST ", role: "viewer" });
    expect(parsed).toEqual({ name: "Eva", email: "eva@example.test", role: "viewer" });
    expect(addMemberSchema.safeParse({ name: "Eva", email: "eva@example.test", role: "owner" }).success).toBe(false);
  });

  it("controleert een nieuw wachtwoord", () => {
    const base = {
      currentPassword: "oud-wachtwoord-1",
      newPassword: "nieuw-wachtwoord-1",
      confirmPassword: "nieuw-wachtwoord-1",
    };
    expect(changePasswordSchema.safeParse(base).success).toBe(true);
    expect(changePasswordSchema.safeParse({ ...base, confirmPassword: "anders" }).success).toBe(false);
    expect(changePasswordSchema.safeParse({ ...base, newPassword: "kort", confirmPassword: "kort" }).success).toBe(
      false,
    );
    const same = { ...base, newPassword: base.currentPassword, confirmPassword: base.currentPassword };
    expect(changePasswordSchema.safeParse(same).success).toBe(false);
  });
});

describe("generateTemporaryPassword", () => {
  it("is lang, leesbaar en steeds anders", () => {
    const passwords = new Set(Array.from({ length: 200 }, generateTemporaryPassword));
    expect(passwords.size).toBe(200);
    for (const password of passwords)
      expect(password).toMatch(/^([A-HJ-NP-Za-km-z2-9]{4}-){3}[A-HJ-NP-Za-km-z2-9]{4}$/);
  });
});

describe("initials", () => {
  it.each([
    ["Bakkerij Jansen", "BJ"],
    ["Acme", "AC"],
    ["Jan de Vries", "JV"],
    ["", "?"],
  ])("%s → %s", (name, expected) => expect(initials(name)).toBe(expected));
});

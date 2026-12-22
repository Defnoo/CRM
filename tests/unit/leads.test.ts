import { describe, expect, it } from "vitest";
import { formatDate, formatDateTime, formatRelative, fromDateTimeInput, toDateTimeInput } from "@/lib/dates";
import { leadName, systemText } from "@/lib/leads";
import { normalizeEmail, normalizeLinkedInUrl, normalizeWebsite, parseLinkedInSlug } from "@/lib/normalize";
import { normalizePhone } from "@/lib/normalize/phone";
import { createActivitySchema } from "@/lib/schemas/activity";
import { createLeadSchema, updateLeadSchema } from "@/lib/schemas/lead";
import { canEditActivity } from "@/server/auth/permissions";

const TZ = "Europe/Amsterdam";

describe("normaliseren", () => {
  it("e-mail: spaties weg en kleine letters", () => expect(normalizeEmail(" Jan@Bedrijf.NL ")).toBe("jan@bedrijf.nl"));

  it.each([
    ["0612345678", "06 12345678", "+31612345678"],
    ["+31 6 1234 5678", "06 12345678", "+31612345678"],
    ["020-6241111", "020 624 1111", "+31206241111"],
    ["+32 470 12 34 56", "+32 470 12 34 56", "+32470123456"],
    ["vraag naar Jan", "vraag naar Jan", null],
  ])("telefoon %s", (input, phone, phoneE164) => expect(normalizePhone(input)).toEqual({ phone, phoneE164 }));

  it.each([
    ["bedrijf.nl", "https://bedrijf.nl"],
    ["http://bedrijf.nl/over", "http://bedrijf.nl/over"],
    ["javascript:alert(1)", null],
    ["data:text/html,x", null],
    ["https://gebruiker:geheim@bedrijf.nl", null],
    ["geen url", null],
  ])("website %s", (input, expected) => expect(normalizeWebsite(input)).toBe(expected));

  it.each([
    ["linkedin.com/in/jan-jansen", "https://www.linkedin.com/in/jan-jansen"],
    ["https://nl.linkedin.com/in/jan-jansen/?utm=x", "https://www.linkedin.com/in/jan-jansen"],
    ["https://linkedin.com.nep.test/in/jan", null],
    ["https://nep.test/linkedin.com/in/jan", null],
  ])("LinkedIn %s", (input, expected) => expect(normalizeLinkedInUrl(input)).toBe(expected));

  it.each([
    ["linkedin.com/in/jan-jansen-1a2b3c4", "Jan", "Jansen"],
    ["linkedin.com/in/petra-van-der-berg", "Petra", "van der Berg"],
    ["linkedin.com/in/zo%C3%AB-smit", "Zoë", "Smit"],
  ])("naam uit %s", (url, firstName, lastName) => expect(parseLinkedInSlug(url)).toEqual({ firstName, lastName }));

  it.each(["linkedin.com/in/janjansen", "linkedin.com/company/acme-bv", "linkedin.com/in/%E0%A4%A", ""])(
    "raadt geen naam bij %s",
    (url) => expect(parseLinkedInSlug(url)).toBeNull(),
  );
});

describe("datums in de tijdzone van de organisatie", () => {
  const winter = new Date("2026-12-21T23:30:00Z");
  const summer = new Date("2026-07-01T12:00:00Z");

  it("toont de lokale dag en tijd", () => {
    expect(formatDate(winter, TZ)).toBe("22 dec 2026");
    expect(formatDateTime(winter, TZ)).toBe("22 dec 2026, 00:30");
    expect(formatDateTime(summer, TZ)).toBe("1 jul 2026, 14:00");
  });

  it("heen en terug via het invoerveld geeft hetzelfde tijdstip", () => {
    for (const date of [winter, summer]) expect(fromDateTimeInput(toDateTimeInput(date, TZ), TZ)).toEqual(date);
    expect(fromDateTimeInput("", TZ)).toBeNull();
  });

  it.each([
    [30, "zojuist"],
    [60, "1 minuut geleden"],
    [59 * 60, "59 minuten geleden"],
    [2 * 3600, "2 uur geleden"],
    [24 * 3600, "1 dag geleden"],
    [6 * 86400, "6 dagen geleden"],
    [7 * 86400, "15 dec 2026"],
  ])("%i seconden terug", (seconds, expected) =>
    expect(formatRelative(new Date(winter.getTime() - seconds * 1000), winter, TZ)).toBe(expected),
  );
});

describe("invoer van een lead", () => {
  const errors = (input: object) =>
    createLeadSchema.safeParse(input).error?.issues.map((issue) => issue.path.join(".")) ?? [];

  it("een voornaam, bedrijf of e-mailadres en een bron zijn genoeg", () => {
    for (const identity of [{ firstName: "Jan" }, { company: "Acme" }, { email: "a@b.nl" }]) {
      expect(errors({ ...identity, source: "LINKEDIN" })).toEqual([]);
    }
    expect(errors({ lastName: "Jansen", source: "LINKEDIN" })).toEqual(["firstName"]);
    expect(errors({ firstName: "Jan", source: "" })).toEqual(["source"]);
  });

  it("weigert een ongeldig e-mailadres, een nep-url en een datum in de toekomst", () => {
    const base = { firstName: "Jan", source: "LINKEDIN" };
    expect(errors({ ...base, email: "geen-mail" })).toEqual(["email"]);
    expect(errors({ ...base, linkedinUrl: "https://nep.test/in/jan" })).toEqual(["linkedinUrl"]);
    expect(errors({ ...base, website: "javascript:alert(1)" })).toEqual(["website"]);
    expect(errors({ ...base, receivedAt: new Date(Date.now() + 86_400_000).toISOString() })).toEqual(["receivedAt"]);
  });

  it("laat organizationId en andere onbekende velden nooit door", () => {
    const parsed = createLeadSchema.parse({ firstName: "Jan", source: "OTHER", organizationId: "x", createdById: "y" });
    expect(parsed).not.toHaveProperty("organizationId");
    expect(parsed).not.toHaveProperty("createdById");
  });

  it("bij wijzigen blijft een ontbrekend veld ontbreken en wordt leeg null", () => {
    expect(updateLeadSchema.parse({ leadId: "abc", company: "" })).toEqual({ leadId: "abc", company: null });
  });

  it("een notitie zonder tekst mag niet, een telefoontje wel", () => {
    expect(createActivitySchema.safeParse({ leadId: "abc", type: "NOTE", body: " " }).success).toBe(false);
    expect(createActivitySchema.safeParse({ leadId: "abc", type: "CALL", body: "" }).success).toBe(true);
  });
});

describe("teksten", () => {
  it("naam van een lead valt terug op bedrijf en e-mail", () => {
    const empty = { firstName: null, lastName: null, company: null, email: null };
    expect(leadName({ ...empty, firstName: "Jan", lastName: "de Vries", company: "Acme" })).toBe("Jan de Vries");
    expect(leadName({ ...empty, company: "Acme", email: "a@b.nl" })).toBe("Acme");
    expect(leadName({ ...empty, email: "a@b.nl" })).toBe("a@b.nl");
  });

  it("systeemregels noemen fase, reden en eigenaar", () => {
    expect(systemText({ event: "stage_changed", from: "Nieuw", to: "Verloren", lostReason: "Geen budget" })).toMatch(
      /Nieuw.*Verloren.*Geen budget/,
    );
    expect(systemText({ event: "owner_changed", from: "Ivo", to: "Eva" })).toMatch(/Ivo.*Eva/);
  });
});

describe("24-uursregel", () => {
  const now = new Date("2026-12-22T12:00:00Z");
  const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000);
  const subject = (role: "owner" | "editor" | "viewer", userId = "ik") => ({ role, userId, isPlatformAdmin: false });
  const activity = (hours: number, createdById: string | null = "ik") => ({
    type: "CALL" as const,
    createdById,
    createdAt: ago(hours),
  });

  it.each([
    ["editor, eigen, 23 uur", subject("editor"), activity(23), true],
    ["editor, eigen, 25 uur", subject("editor"), activity(25), false],
    ["editor, van een ander", subject("editor"), activity(1, "ander"), false],
    ["editor, onbekende maker", subject("editor"), activity(1, null), false],
    ["eigenaar, van een ander, oud", subject("owner"), activity(999, "ander"), true],
    ["kijker, zelfs eigen", subject("viewer"), activity(1), false],
    ["eigenaar, systeemregel", subject("owner"), { ...activity(1), type: "SYSTEM" as const }, false],
  ])("%s", (_name, who, what, expected) => expect(canEditActivity(who, what, now)).toBe(expected));
});

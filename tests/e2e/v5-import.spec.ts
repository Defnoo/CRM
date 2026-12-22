import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { choose, openAs, ORG, statusOf, unique } from "./helpers";

/** Het "klaar als" van fase V5: een CSV uit Nederlandse Excel met 1.000 rijen, waarvan 50 dubbel, staat er snel correct in. */

const EXAMPLE = "docs/voorbeeld-import.csv";
const next = (page: Page, name: string | RegExp = "Volgende") =>
  page.getByRole("button", { name, exact: true }).click();
const step = (page: Page, name: string) => expect(page.getByRole("heading", { name, level: 2 })).toBeVisible();
const tile = (page: Page, name: RegExp) =>
  page.getByRole("group", { name: "Rijen tonen" }).getByRole("button", { name });
const result = (page: Page, label: string) => page.locator("dl > div").filter({ hasText: label }).locator("dd").first();

const csv = (text: string, name = "leads.csv") => ({ name, mimeType: "text/csv", buffer: Buffer.from(text) });
const upload = (page: Page, file: string | ReturnType<typeof csv>) =>
  page.getByLabel("CSV-bestand").setInputFiles(file);

/** Tot en met de controle, met bron Evenement. */
async function toPreview(page: Page, file: string | ReturnType<typeof csv>) {
  await page.goto(`${ORG}/import`);
  await upload(page, file);
  await step(page, "Koppel de kolommen");
  await next(page);
  await choose(page, "Bron", "Evenement");
  await next(page, "Controleren");
  await step(page, "Controleer de gegevens");
}

test("Excel-CSV met 1.000 rijen: herkend, gecontroleerd en binnen 2 minuten correct geïmporteerd", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const page = await openAs(browser, "consultant", { acceptDownloads: true });
  // Een eigen organisatie: dan kloppen de aantallen precies, ook naast andere tests en bij herhalen.
  await page.goto("/o/demo-software/leads");
  const org = "/o/demo-software";
  // De adressen uniek maken per testrun; het bestand blijft Windows-1252.
  const id = unique();
  const buffer = Buffer.from(readFileSync(EXAMPLE, "latin1").replaceAll(/@voorbeeld\.test/gi, `@${id}.test`), "latin1");

  await page.getByRole("link", { name: "Import", exact: true }).click();
  const startedAt = Date.now();
  await upload(page, { name: "Leads beurs.csv", mimeType: "text/csv", buffer });
  await step(page, "Koppel de kolommen");
  await expect(page.getByText("1.000 rijen")).toBeVisible();
  for (const [column, field] of [
    ["Voornaam", "Voornaam"],
    ["Bedrijfsnaam", "Bedrijf"],
    ["E-mailadres", "E-mail"],
    ["Telefoonnummer", "Telefoon"],
    ["Opmerkingen", "Notities"],
    ["Datum aangemaakt", "Datum binnengekomen"],
    ["Klantnummer", "Niet importeren"],
  ]) {
    await expect(page.getByRole("combobox", { name: `Veld voor ${column}` })).toHaveText(field);
  }
  await next(page);
  await expect(page.getByRole("button", { name: /^Tag import-\d{4}-\d{2}-\d{2} verwijderen$/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Controleren" })).toBeDisabled();
  await choose(page, "Bron", "Evenement");
  await choose(page, "Fase", "Benaderd");
  await next(page, "Controleren");

  await step(page, "Controleer de gegevens");
  await expect(tile(page, /^Nieuw/)).toContainText("945");
  await expect(tile(page, /^Dubbel/)).toContainText("50");
  await expect(page.getByRole("row")).toHaveCount(51);
  await tile(page, /^Met fouten/).click();
  await expect(page.getByRole("row")).toHaveCount(6);
  await expect(page.getByRole("cell", { name: /piet\.fout\(at\).*Vul een geldig e-mailadres in/ })).toBeVisible();
  await next(page, "945 leads importeren");
  await step(page, "De import is klaar");
  expect(Date.now() - startedAt).toBeLessThan(120_000);
  await expect(result(page, "Nieuw")).toHaveText("945");
  await expect(result(page, "Dubbel")).toHaveText("50");
  await expect(result(page, "Met fouten")).toHaveText("5");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Foutrijen downloaden" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("Leads beurs-fouten.csv");
  const lines = readFileSync(await file.path(), "utf8")
    .trimEnd()
    .split("\r\n");
  expect(lines).toHaveLength(6);
  expect(lines[0]).toMatch(/^\uFEFFVoornaam;.*;Klantnummer;Foutmelding$/);
  expect(lines[1]).toMatch(/^Piet;Fout;.*;E-mail: Vul een geldig e-mailadres in$/);

  await page.getByRole("link", { name: "Leads bekijken" }).click();
  await expect(page).toHaveURL(/\/leads\?tag=/);
  await page.goto(`${org}/leads?zoek=${id}`);
  await expect(page.getByText(/945 leads/)).toBeVisible();

  // Euroteken en trema's uit Windows-1252, en de tijdlijn.
  await page.goto(`${org}/leads?zoek=${id}+Zoë`);
  await page.getByRole("main").getByRole("link", { name: /^Zoë/ }).first().click();
  await expect(page.getByText("Geïmporteerd uit Leads beurs.csv")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Fase" })).toHaveText("Benaderd");

  // Nog een keer: alles is nu dubbel.
  await page.goto(`${org}/import`);
  await upload(page, { name: "Leads beurs.csv", mimeType: "text/csv", buffer });
  await next(page);
  await choose(page, "Bron", "Evenement");
  await next(page, "Controleren");
  await expect(tile(page, /^Dubbel/)).toContainText("995");
  await expect(page.getByRole("button", { name: "Niets te importeren" })).toBeDisabled();
});

test("koppeling aanpassen, waarschuwingen en het euroteken", async ({ browser }) => {
  const page = await openAs(browser, "editor");
  const id = unique();
  await page.goto(`${ORG}/import`);

  await upload(page, { name: "leads.xlsx", mimeType: "", buffer: Buffer.from("PK\u0003\u0004rest") });
  await expect(page.getByRole("alert").filter({ hasText: "Excel-bestand" })).toBeVisible();
  await upload(page, csv('A;B\n"x"y;1\n'));
  await expect(page.getByRole("alert").filter({ hasText: "bij rij 2" })).toBeVisible();

  const text = `Wie;Budget\r\n${id};\x80 5.000\r\n`; // 0x80 = € in Windows-1252
  await upload(page, { ...csv(""), buffer: Buffer.from(text, "latin1") });
  await step(page, "Koppel de kolommen");
  await expect(page.getByRole("button", { name: "Volgende" })).toBeDisabled();
  await choose(page, "Veld voor Wie", "Notities");
  await choose(page, "Veld voor Budget", "Notities"); // verhuist: een veld kan maar één keer
  await expect(page.getByRole("combobox", { name: "Veld voor Wie" })).toHaveText("Niet importeren");
  await choose(page, "Veld voor Wie", "Voornaam");
  await expect(page.getByText(/geen dubbelen herkennen/)).toBeVisible();
  await next(page);
  await choose(page, "Bron", "Evenement");
  await next(page, "Controleren");
  await expect(page.getByText(/1 nieuwe rij heeft geen e-mailadres/)).toBeVisible();
  await expect(page.getByRole("cell", { name: "€ 5.000" })).toBeVisible();
  await next(page, "1 lead importeren");
  await step(page, "De import is klaar");
});

test("de verbinding valt weg: verder gaan zonder dubbele of ontbrekende leads", async ({ browser }) => {
  test.setTimeout(60_000);
  const page = await openAs(browser, "editor");
  const id = unique();
  const rows = Array.from({ length: 1_100 }, (_, i) => `${id}-${i}`); // zonder e-mail: dubbel zou opvallen
  await toPreview(page, csv(`Voornaam\n${rows.join("\n")}\n`));

  let posts = 0;
  await page.route("**/import", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    posts++;
    // Verzoek 1 = starten, 2 = eerste batch. De tweede batch komt aan, maar het antwoord raakt steeds kwijt.
    if (posts === 3) await route.fetch();
    return posts > 2 && posts < 6 ? route.abort() : route.continue();
  });
  await next(page, "1.100 leads importeren");
  // Eerst probeert de app het zelf nog twee keer, na 1 en 3 seconden.
  await expect(page.getByRole("heading", { name: "De import is gestopt" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("500 van 1.100 rijen")).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "Geen verbinding" })).toBeVisible();
  await next(page, "Verder gaan");
  await step(page, "De import is klaar");
  await expect(result(page, "Nieuw")).toHaveText("1.100");
  await page.goto(`${ORG}/leads?zoek=${id}`);
  await expect(page.getByText(/1\.?100 leads/)).toBeVisible();
});

test("naar een andere pagina gaan tijdens de import breekt hem niet af", async ({ browser }) => {
  test.setTimeout(60_000);
  const page = await openAs(browser, "editor");
  const id = unique();
  const rows = Array.from({ length: 1_600 }, (_, i) => `${id}-${i}`);
  await toPreview(page, csv(`Voornaam\n${rows.join("\n")}\n`));
  await page.route("**/import", async (route) => {
    if (route.request().method() === "POST") await new Promise((resolve) => setTimeout(resolve, 400));
    await route.continue();
  });
  await next(page, "1.600 leads importeren");
  await step(page, "Bezig met importeren");
  await page.getByRole("link", { name: "Taken" }).click();
  await expect(page).toHaveURL(/\/taken$/);
  await expect(page.getByText("Import klaar: 1600 nieuwe leads")).toBeVisible({ timeout: 20_000 });
  await page.goto(`${ORG}/leads?zoek=${id}`);
  await expect(page.getByText(/1\.?600 leads/)).toBeVisible();
});

test("past in beeld op een telefoon van 375 pixels breed; de knoppen blijven bereikbaar", async ({ browser }) => {
  const page = await openAs(browser, "editor", { viewport: { width: 375, height: 700 } });
  const fits = async () =>
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.goto(`${ORG}/import`);
  await fits();
  await upload(page, EXAMPLE);
  await step(page, "Koppel de kolommen");
  await fits();
  await expect(page.getByRole("button", { name: "Volgende" })).toBeInViewport();
  await next(page);
  await choose(page, "Bron", "Evenement");
  await fits();
  await next(page, "Controleren");
  await step(page, "Controleer de gegevens");
  await fits();
  await expect(page.getByRole("button", { name: /leads importeren$/ })).toBeInViewport();
});

test("een kijker heeft geen toegang, een buitenstaander krijgt 404", async ({ browser }) => {
  const viewer = await openAs(browser, "viewer");
  expect(await statusOf(viewer, `${ORG}/import`)).toBe(403);
  await viewer.goto(`${ORG}/leads`);
  await expect(viewer.getByRole("link", { name: "Import", exact: true })).toHaveCount(0);
  const editor = await openAs(browser, "editor");
  expect(await statusOf(editor, "/o/demo-marketing/import")).toBe(404);
});

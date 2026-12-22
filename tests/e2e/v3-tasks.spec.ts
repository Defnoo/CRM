import { expect, test, type Page } from "@playwright/test";
import { DEMO_ACCOUNTS } from "../../prisma/seed/demo-accounts";
import { addDays, today } from "../../src/lib/dates";
import { addLead, choose, followUp, openAs, ORG, skipFollowUp, timeline, unique } from "./helpers";

/** Het "klaar als" van fase V3 (ARCHITECTURE.md §5.2): de dagstart binnen één organisatie. */

const tasks = (page: Page) => page.getByRole("list", { name: "Taken" });
const openTasks = (page: Page) => page.getByRole("list", { name: "Open taken" });
const rowOf = (page: Page, title: string) => tasks(page).getByRole("listitem").filter({ hasText: title });
const badge = async (page: Page) => {
  const text = await page.locator("[data-slot=sidebar-menu-badge]").innerText();
  return Number(text.replace(/\D/g, ""));
};

async function addTask(page: Page, title: string, date: string) {
  await page.getByRole("button", { name: "Nieuwe taak" }).click();
  await page.getByLabel("Titel").fill(title);
  await page.getByLabel("Datum").fill(date);
  await page.getByRole("button", { name: "Opslaan", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

test("dagstart: taak openen, bellen, loggen, follow-up plannen en afvinken", async ({ browser }) => {
  test.setTimeout(60_000);
  const page = await openAs(browser, "consultant");
  const lead = `Dagstart${unique()}`;
  await addLead(page, lead);
  await expect(page.getByText("Geen volgende stap gepland")).toBeVisible();
  await page.getByRole("button", { name: "Taak toevoegen" }).click();
  await page.getByLabel("Titel").fill(`Bellen ${lead}`);
  await page.getByRole("button", { name: "Opslaan", exact: true }).click();
  await expect(openTasks(page).getByText("Vandaag")).toBeVisible();

  // Vanuit Taken → Vandaag naar het profiel.
  await page.getByRole("link", { name: "Taken" }).click();
  await rowOf(page, lead).getByRole("link", { name: lead }).click();
  await expect(page).toHaveURL(/\/leads\//);
  await page.getByRole("button", { name: "Gebeld", exact: true }).click();
  await page.getByRole("button", { name: "Bereikt", exact: true }).click();
  await page.getByLabel("Tekst van het contactmoment").fill("Heeft interesse");
  await page.keyboard.press("Enter");

  await followUp(page).getByRole("button", { name: "Over 3 dagen" }).click();
  await expect(page.getByText(/Follow-up gepland/)).toBeVisible();
  await expect(timeline(page).getByText("Heeft interesse")).toBeVisible();
  await expect(openTasks(page).getByRole("listitem")).toHaveCount(2);

  // De taak van vandaag afvinken: de volgende stap staat al, dus overslaan.
  await openTasks(page)
    .getByRole("checkbox", { name: `Bellen ${lead} afvinken` })
    .click();
  await skipFollowUp(page);
  await expect(openTasks(page).getByRole("listitem")).toHaveCount(1);

  // Zelf een datum kiezen neemt lead en titel mee.
  await page.getByRole("button", { name: "Follow-up plannen", exact: true }).click();
  await followUp(page).getByLabel("Titel van de taak").fill("Offerte sturen");
  await followUp(page).getByRole("button", { name: "Kies datum…" }).click();
  await expect(page.getByLabel("Titel")).toHaveValue("Offerte sturen");
  await expect(page.getByLabel("Lead (optioneel)")).toHaveText(lead);
  await page.getByLabel("Datum").fill(addDays(today("Europe/Amsterdam"), -2));
  await page.getByRole("button", { name: "Opslaan", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0); // opgeslagen; eerder weggaan breekt het opslaan af
  await page.goto(`${ORG}/leads?zoek=${lead}`);
  await expect(page.getByRole("row", { name: new RegExp(lead) }).getByText("(te laat)")).toHaveCount(1);
});

test("tabbladen, badge, bewerken, ongedaan maken en verwijderen", async ({ browser }) => {
  const page = await openAs(browser, "editor");
  const id = unique();
  const now = today("Europe/Amsterdam");
  await page.goto(`${ORG}/taken`);
  await addTask(page, `Nu ${id}`, now);
  await expect(rowOf(page, `Nu ${id}`)).toBeVisible();
  const before = await badge(page);
  await addTask(page, `Laat ${id}`, addDays(now, -3));
  await expect.poll(() => badge(page)).toBe(before + 1);
  await expect(rowOf(page, `Laat ${id}`)).toHaveCount(0);
  await page.getByRole("button", { name: /^Achterstallig/ }).click();
  await expect(rowOf(page, `Laat ${id}`)).toBeVisible();

  // Verzetten naar later: verdwijnt hier, staat onder Later.
  await page.getByRole("button", { name: `Laat ${id}`, exact: true }).click();
  await page.getByLabel("Datum").fill(addDays(now, 30));
  await page.getByLabel("Tijd (optioneel)").fill("14:30");
  await page.getByRole("button", { name: "Opslaan", exact: true }).click();
  await expect(rowOf(page, `Laat ${id}`)).toHaveCount(0);
  await page.getByRole("button", { name: /^Later/ }).click();
  await expect(rowOf(page, `Laat ${id}`)).toContainText("14:30");
  await expect.poll(() => badge(page)).toBe(before);

  // Een taak zonder lead vraagt niet naar een volgende stap.
  await page.getByRole("checkbox", { name: `Laat ${id} afvinken` }).click();
  await expect(rowOf(page, `Laat ${id}`)).toHaveCount(0);
  await expect(followUp(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Afgerond", exact: true }).click();
  await expect(rowOf(page, `Laat ${id}`)).toContainText(DEMO_ACCOUNTS.editor.name);
  await page.getByRole("button", { name: "Ongedaan maken" }).click();
  await expect(rowOf(page, `Laat ${id}`)).toHaveCount(0);

  await page.goto(`${ORG}/taken?tab=later`);
  await page.getByRole("button", { name: `Laat ${id}`, exact: true }).click();
  await page.getByRole("button", { name: "Verwijderen", exact: true }).click();
  await page.getByRole("button", { name: "Definitief verwijderen" }).click();
  await expect(rowOf(page, `Laat ${id}`)).toHaveCount(0);
});

test("een taak voor een collega met een opgezochte lead", async ({ browser }) => {
  const editor = await openAs(browser, "editor");
  const lead = `Collega${unique()}`;
  await addLead(editor, lead);
  await editor.goto(`${ORG}/taken`);
  await editor.getByRole("button", { name: "Nieuwe taak" }).click();
  await editor.getByLabel("Titel").fill(`Voor Ivo ${lead}`);
  await choose(editor, "Voor wie", DEMO_ACCOUNTS.consultant.name);
  await editor.getByLabel("Lead (optioneel)").click();
  await editor.getByPlaceholder("Zoek een lead").fill(lead);
  await editor.getByRole("option", { name: lead }).click();
  await editor.getByRole("button", { name: "Opslaan", exact: true }).click();
  await expect(editor.getByText("Taak toegevoegd")).toBeVisible();
  await expect(rowOf(editor, lead)).toHaveCount(0); // staat onder Iedereen
  await editor.getByRole("button", { name: "Iedereen" }).click();
  await expect(rowOf(editor, lead)).toContainText(DEMO_ACCOUNTS.consultant.name);
});

test("open leads zonder volgende stap zijn te vinden en direct in te plannen", async ({ browser }) => {
  const page = await openAs(browser, "editor");
  const lead = `Vergeten${unique()}`;
  await addLead(page, lead);
  await page.getByRole("link", { name: "Taken" }).click();
  await page.getByRole("link", { name: /open leads? zonder volgende stap/ }).click();
  await expect(page).toHaveURL(/stap=geen/);
  await page.getByLabel("Zoek leads").fill(lead);
  await expect(page.getByText("1 lead", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: `Follow-up plannen voor ${lead}` }).click();
  await page.keyboard.press("Enter"); // "Morgen" heeft de focus
  await expect(page.getByText("Geen leads gevonden")).toBeVisible();
  await page.getByRole("button", { name: "Zonder volgende stap" }).click();
  await expect(page.getByRole("row", { name: new RegExp(lead) })).toContainText("Morgen");
});

test("een kijker ziet alle taken maar kan niets wijzigen", async ({ browser }) => {
  const page = await openAs(browser, "viewer");
  await page.goto(`${ORG}/taken?tab=later`);
  await expect(tasks(page).getByRole("listitem").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Nieuwe taak" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Mijn taken" })).toHaveCount(0);
  await expect(tasks(page).getByRole("checkbox").first()).toBeDisabled();
  await expect(tasks(page).getByRole("button")).toHaveCount(0);
  await page.goto(`${ORG}/leads?stap=geen`);
  await expect(page.getByRole("table")).toBeVisible();
  await expect(page.getByRole("button", { name: /plannen voor/ })).toHaveCount(0);
});

test("taken op een telefoon van 375 pixels breed", async ({ browser }) => {
  const page = await openAs(browser, "editor", { viewport: { width: 375, height: 740 } });
  await page.goto(`${ORG}/taken?wie=iedereen&tab=later`);
  await expect(tasks(page)).toBeVisible();
  const sideScroll = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(sideScroll).toBe(false);
  await page.getByRole("button", { name: "Nieuwe taak" }).click();
  await expect(page.getByRole("button", { name: "Opslaan", exact: true })).toBeInViewport();
});

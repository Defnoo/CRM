import { expect, test, type Page } from "@playwright/test";
import { DEMO_ACCOUNTS } from "../../prisma/seed/demo-accounts";
import { openAs, statusOf } from "./helpers";

/** Het "klaar als" van fase V2 (ARCHITECTURE.md §5.2), op de gegevens van de demo-seed. */

const ORG = "/o/demo-installatie";
const unique = () => crypto.randomUUID().slice(0, 8);
const dialog = (page: Page) => page.getByRole("dialog", { name: "Nieuwe lead" });
const timeline = (page: Page) => page.getByRole("list", { name: "Tijdlijn" });

async function choose(page: Page, label: string, option: string) {
  await page.getByRole("combobox", { name: label, exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

/** Voegt een lead toe via de dialoog en opent het profiel. */
async function addLead(page: Page, firstName: string, email = "") {
  await page.goto(`${ORG}/leads`);
  await page.getByRole("banner").getByRole("button", { name: "Lead", exact: true }).click();
  await page.getByLabel("Voornaam").fill(firstName);
  await page.getByLabel("E-mail").fill(email);
  await choose(page, "Bron", "LinkedIn");
  await page.getByRole("button", { name: "Opslaan", exact: true }).click();
  await page.getByRole("button", { name: "Bekijk lead" }).click();
  await expect(page).toHaveURL(/\/leads\/[^/]+$/);
  await expect(page.getByRole("main").getByText(firstName, { exact: true }).first()).toBeVisible();
}

test("20 leads achter elkaar invoeren met het toetsenbord", async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await openAs(browser, "editor");
  const batch = `Serie${unique()}`;
  await page.goto(`${ORG}/dashboard`);
  await page.keyboard.press("n");
  await expect(dialog(page)).toBeVisible();
  await expect(page.getByLabel("Voornaam")).toBeFocused();

  for (let i = 1; i <= 20; i++) {
    await page.keyboard.type(`Lead${i}`);
    await page.keyboard.press("Tab");
    await page.keyboard.type(batch);
    await page.keyboard.press("Tab");
    await page.keyboard.type("Noord BV"); // de n opent hier geen tweede dialoog
    if (i === 1) {
      await choose(page, "Bron", "Evenement");
      await page.getByRole("button", { name: "Tag toevoegen" }).click();
      await page.getByPlaceholder("Zoek of maak een tag").fill(batch);
      await page.keyboard.press("Enter");
      await page.keyboard.press("Escape");
    }
    await page.keyboard.press("Control+Shift+Enter");
    // Persoonsvelden leeg en klaar voor de volgende; bron en tag blijven staan.
    await expect(page.getByLabel("Voornaam")).toHaveValue("");
    await expect(page.getByLabel("Voornaam")).toBeFocused();
    await expect(page.getByRole("combobox", { name: "Bron" })).toHaveText("Evenement");
  }
  await page.keyboard.press("Escape");
  await page.goto(`${ORG}/leads?zoek=${batch}`);
  await expect(page.getByText("20 leads")).toBeVisible();
});

test("LinkedIn-url vult de naam in en een dubbel e-mailadres wordt tegengehouden", async ({ browser }) => {
  const page = await openAs(browser, "editor");
  const name = `Dubbel${unique()}`;
  await addLead(page, name, `${name}@voorbeeld.test`);
  await page.keyboard.press("n");

  await page.getByLabel("LinkedIn-url").fill("https://www.linkedin.com/in/petra-de-wit-1a2b3c4d/");
  await expect(page.getByLabel("Voornaam")).toHaveValue("Petra");
  await expect(page.getByLabel("Achternaam")).toHaveValue("de Wit");

  await page.getByLabel("E-mail").fill(`${name.toUpperCase()}@Voorbeeld.test`);
  await page.getByLabel("Telefoon").focus();
  await expect(dialog(page).getByText("Deze lead bestaat al")).toBeVisible();
  await expect(dialog(page).getByRole("link", { name })).toHaveAttribute("href", /\/leads\//);
  await expect(page.getByRole("button", { name: "Opslaan", exact: true })).toBeDisabled();

  // Zonder bron (na verversen is die leeg): een duidelijke melding bij het veld, geen opgeslagen lead.
  await page.reload();
  await page.keyboard.press("n");
  await page.getByLabel("Voornaam").fill("Zonder bron");
  await page.keyboard.press("Control+Enter");
  await expect(dialog(page).getByRole("alert").filter({ hasText: "Kies een bron" })).toBeVisible();
});

test("zoeken, filteren, sorteren en bladeren staan in de url", async ({ browser }) => {
  const page = await openAs(browser, "consultant");
  await page.goto("/o/demo-marketing/leads");
  await expect(page.getByText("90 leads")).toBeVisible();
  await page.getByRole("link", { name: "Volgende" }).click();
  await expect(page.getByText("Pagina 2 van 2")).toBeVisible();

  await page.getByRole("button", { name: "Fase" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Gewonnen" }).click();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/fase=/);
  await expect(page).not.toHaveURL(/pagina=/);
  const rows = page.getByRole("row").filter({ has: page.getByRole("cell") });
  await expect(rows.filter({ hasNotText: "Gewonnen" })).toHaveCount(0);
  await expect(rows.first()).toBeVisible();

  await page.reload();
  await expect(page.getByRole("button", { name: /^Fase\s*1$/ })).toBeVisible();
  await page.getByRole("link", { name: "Naam" }).click();
  await expect(page.getByRole("columnheader", { name: "Naam" })).toHaveAttribute("aria-sort", "ascending");

  await page.getByRole("button", { name: "Filters wissen" }).click();
  await expect(page.getByText("90 leads")).toBeVisible();
  await page.getByLabel("Zoek leads").fill("bestaat echt niet");
  await expect(page.getByText("Geen leads gevonden")).toBeVisible();
});

test("lead bewerken, verliezen met reden en contactmomenten loggen", async ({ browser }) => {
  const page = await openAs(browser, "editor");
  const name = `Profiel${unique()}`;
  await addLead(page, name);

  await page.getByRole("button", { name: "Bewerken", exact: true }).click();
  await page.getByLabel("Bedrijf").fill("Aangepast BV");
  await page.getByLabel("Telefoon").fill("0612345678");
  await page.getByRole("button", { name: "Opslaan", exact: true }).click();
  await expect(page.getByRole("main").getByText("Aangepast BV").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Bellen" })).toHaveAttribute("href", "tel:+31612345678");

  await choose(page, "Fase", "Benaderd");
  await expect(timeline(page).getByText(/Benaderd/)).toBeVisible();
  await choose(page, "Fase", "Verloren");
  await choose(page, "Reden", "Geen budget");
  await page.getByRole("button", { name: "Verplaatsen" }).click();
  await expect(page.getByText("Reden: Geen budget")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Fase" })).toHaveText("Verloren");

  await page.getByRole("button", { name: "Gebeld", exact: true }).click();
  await page.getByRole("button", { name: "Voicemail" }).click();
  await page.keyboard.press("Tab");
  await page.getByLabel("Tekst van het contactmoment").fill("Voicemail ingesproken");
  await page.keyboard.press("Enter");
  const moment = timeline(page).getByRole("listitem").filter({ hasText: "Voicemail ingesproken" });
  await expect(moment).toBeVisible();

  await moment.getByRole("button", { name: /bewerken/ }).click();
  await page.getByLabel("Tekst bewerken").fill("Toch gesproken");
  await page.getByRole("button", { name: "Opslaan", exact: true }).click();
  await expect(timeline(page).getByText("Toch gesproken")).toBeVisible();
  await expect(page.getByText("Voicemail ingesproken")).toHaveCount(0);

  await choose(page, "Tijdlijn filteren", "Notitie");
  await expect(page.getByText("Niets gevonden voor dit filter")).toBeVisible();
});

test("een interne notitie ziet alleen de eigenaar", async ({ browser }) => {
  const owner = await openAs(browser, "consultant");
  const secret = `Vertrouwelijk ${unique()}`;
  await addLead(owner, `Intern${unique()}`);
  await owner.getByLabel("Tekst van het contactmoment").fill(secret);
  await owner.getByLabel(/Interne notitie/).check();
  await owner.getByRole("button", { name: "Toevoegen", exact: true }).click();
  await expect(timeline(owner).getByText(secret)).toBeVisible();

  for (const account of ["editor", "viewer"] as const) {
    const page = await openAs(browser, account);
    expect(await statusOf(page, owner.url())).toBe(200);
    await expect(timeline(page)).toBeVisible();
    expect(await page.content()).not.toContain(secret);
    await expect(page.getByLabel(/Interne notitie/)).toHaveCount(0);
  }
});

test("verwijderen met ongedaan maken", async ({ browser }) => {
  const page = await openAs(browser, "consultant");
  await addLead(page, `Weg${unique()}`);
  const url = page.url();
  await page.getByRole("button", { name: "Lead verwijderen" }).click();
  await expect(page).toHaveURL(/\/leads$/);
  const other = await openAs(browser, "editor");
  expect(await statusOf(other, url)).toBe(404);
  await page.getByRole("button", { name: "Ongedaan maken" }).click();
  await expect(page.getByText(/is hersteld/)).toBeVisible();
  expect(await statusOf(other, url)).toBe(200);
  await expect(other.getByRole("button", { name: "Lead verwijderen" })).toHaveCount(0); // alleen de eigenaar
});

test("een kijker kan niets wijzigen en komt niet bij leads van een andere klant", async ({ browser }) => {
  const viewer = await openAs(browser, "viewer");
  await viewer.goto(`${ORG}/leads`);
  await viewer.keyboard.press("n");
  await expect(dialog(viewer)).toHaveCount(0);
  await expect(viewer.getByRole("button", { name: "Lead", exact: true })).toHaveCount(0);
  await viewer.getByRole("table").getByRole("link").nth(6).click();
  await expect(timeline(viewer)).toBeVisible();
  for (const name of ["Bewerken", "Loggen", "Lead verwijderen", "Tag toevoegen", "Toevoegen"]) {
    await expect(viewer.getByRole("button", { name, exact: true }), name).toHaveCount(0);
  }
  await expect(viewer.getByRole("combobox", { name: "Fase" })).toHaveCount(0);

  const consultant = await openAs(browser, "consultant");
  await consultant.goto("/o/demo-marketing/leads");
  const href = await consultant.locator("tbody a").first().getAttribute("href");
  const foreignId = href?.split("/").at(-1);
  expect(await statusOf(consultant, href!)).toBe(200);
  expect(await statusOf(viewer, href!)).toBe(404);
  // Ook via de eigen organisatie is een lead van een andere klant onvindbaar.
  expect(await statusOf(viewer, `${ORG}/leads/${foreignId}`)).toBe(404);
  expect(await statusOf(consultant, `${ORG}/leads/${foreignId}`)).toBe(404);
});

test("een lid met leads verwijderen vraagt om een nieuwe eigenaar", async ({ browser }) => {
  const page = await openAs(browser, "consultant");
  await page.goto(`${ORG}/instellingen/leden`);
  await page.getByRole("button", { name: `Acties voor ${DEMO_ACCOUNTS.editor.name}` }).click();
  await page.getByRole("menuitem", { name: "Lid verwijderen" }).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm.getByRole("button", { name: "Verwijderen" })).toBeDisabled();
  await choose(page, `Leads van ${DEMO_ACCOUNTS.editor.name} gaan naar`, DEMO_ACCOUNTS.consultant.name);
  await expect(confirm.getByRole("button", { name: "Verwijderen" })).toBeEnabled();
  // Niet bevestigen: andere tests gebruiken dit account.
  await confirm.getByRole("button", { name: "Annuleren" }).click();
});

test("bruikbaar op een telefoon van 375 pixels breed", async ({ browser }) => {
  const page = await openAs(browser, "editor", { viewport: { width: 375, height: 740 } });
  const hasSideScroll = () =>
    page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  await page.goto(`${ORG}/leads`);
  expect(await hasSideScroll()).toBe(false);
  await page.getByRole("button", { name: "Lead toevoegen" }).click();
  await expect(dialog(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "Opslaan", exact: true })).toBeInViewport();
  await page.keyboard.press("Escape");
  await page.getByRole("table").getByRole("link").nth(6).click();
  await expect(timeline(page)).toBeVisible();
  expect(await hasSideScroll()).toBe(false);
});

test("de knop + Lead past ook in beeld naast een brede tabel", async ({ browser }) => {
  const page = await openAs(browser, "consultant", { viewport: { width: 1024, height: 740 } });
  await page.goto(`${ORG}/leads`);
  await expect(page.getByRole("banner").getByRole("button", { name: "Lead", exact: true })).toBeInViewport({
    ratio: 1,
  });
});

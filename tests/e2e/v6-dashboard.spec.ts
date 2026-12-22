import { expect, test, type Page } from "@playwright/test";
import { addLead, choose, openAs, ORG, skipFollowUp, unique } from "./helpers";

/** Het "klaar als" van fase V6: elke tegel klopt met de lijst erachter, ook in een lege organisatie. */

const tiles = (page: Page) => page.getByRole("region", { name: "Kengetallen" });
const tile = (page: Page, name: string) => tiles(page).getByRole("link", { name: new RegExp(`^${name}`) });
const bar = (page: Page, chart: string, name: string) =>
  page.getByRole("list", { name: chart }).getByRole("link", { name: new RegExp(`^${name}`) });
const numberIn = (text: string) => Number(text.replaceAll(".", ""));
const valueOf = async (page: Page, name: string) => numberIn(await tile(page, name).locator("span").nth(1).innerText());
const totalOf = async (page: Page) => {
  const empty = page.getByText("Geen leads gevonden");
  const total = page.getByRole("navigation", { name: "Pagina's" }).locator("span").first();
  await expect(empty.or(total)).toBeVisible();
  return (await empty.isVisible()) ? 0 : numberIn((await total.innerText()).split(" ")[0]);
};

test("elke tegel en elke staaf geeft hetzelfde aantal als de lijst erachter", async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await openAs(browser, "consultant");
  const url = "/o/demo-marketing/dashboard"; // deze organisatie wijzigt in geen enkele test
  for (const period of ["Deze week", "Deze maand", "Laatste 30 dagen"]) {
    await page.goto(url);
    await page.getByRole("navigation", { name: "Periode" }).getByRole("link", { name: period }).click();
    await expect(page.getByRole("link", { name: period, exact: true })).toHaveAttribute("aria-current", "page");
    const dashboard = page.url();
    for (const name of ["Nieuwe leads", "Gewonnen"]) {
      await page.goto(dashboard);
      const value = await valueOf(page, name);
      await tile(page, name).click();
      await expect(page).toHaveURL(/\/leads\?/);
      expect(await totalOf(page), `${name}, ${period}`).toBe(value);
      await expect(page.getByRole("button", { name: new RegExp(`: ${period}`, "i") })).toBeVisible();
    }
  }

  for (const name of ["Open leads", "Zonder volgende stap"]) {
    await page.goto(url);
    const value = await valueOf(page, name);
    expect(value, name).toBeGreaterThan(0);
    await tile(page, name).click();
    await expect(page).toHaveURL(/\/leads\?/);
    expect(await totalOf(page), name).toBe(value);
  }

  await page.goto(url);
  const overdue = await valueOf(page, "Achterstallige taken");
  await tile(page, "Achterstallige taken").click();
  await expect(page.getByRole("button", { name: /^Achterstallig/ })).toHaveText(`Achterstallig${overdue || ""}`);
  await expect(page.getByRole("button", { name: "Iedereen" })).toHaveAttribute("aria-pressed", "true");

  await page.goto(url);
  const won = numberIn(await bar(page, "Leads per fase", "Gewonnen").locator("> span").last().innerText());
  await bar(page, "Leads per fase", "Gewonnen").click();
  await expect(page).toHaveURL(/fase=/);
  expect(await totalOf(page)).toBe(won);
});

test("van een lege organisatie naar de eerste gewonnen lead", async ({ browser }) => {
  test.setTimeout(60_000);
  const page = await openAs(browser, "consultant");
  const slug = `dash-${unique()}`;
  await page.getByRole("button", { name: "Organisatie wisselen" }).click();
  await page.getByRole("menuitem", { name: "Nieuwe organisatie" }).click();
  await page.getByLabel("Naam", { exact: true }).fill(`Leeg ${slug}`);
  await page.getByLabel("Url-naam").fill(slug);
  await page.getByRole("button", { name: "Aanmaken" }).click();
  await expect(page).toHaveURL(new RegExp(`/o/${slug}/dashboard`));
  await expect(page.getByText("Nog geen leads")).toBeVisible();
  await expect(page.getByText("Aandacht nodig")).toHaveCount(0);
  expect(await valueOf(page, "Nieuwe leads")).toBe(0);

  const lead = `Eerste${unique()}`;
  await addLead(page, lead, "", `/o/${slug}`);
  await page.getByRole("link", { name: "Dashboard" }).click();
  await expect(tile(page, "Nieuwe leads")).toContainText(/^Nieuwe leads1Geen in 1 /);
  await expect(bar(page, "Nieuwe leads per bron", "LinkedIn")).toHaveText("LinkedIn1");

  // Direct vanaf het dashboard een follow-up plannen: dan is er niets meer dat aandacht vraagt.
  const waiting = page.getByRole("region", { name: "Open leads zonder volgende stap" });
  await expect(waiting.getByRole("link", { name: lead })).toBeVisible();
  await waiting.getByRole("button", { name: `Follow-up plannen voor ${lead}` }).click();
  await page.keyboard.press("Enter"); // "Morgen" heeft de focus
  await expect(page.getByText(/elke open lead heeft een volgende stap/)).toBeVisible();

  await page.goto(`/o/${slug}/leads`);
  await page.getByRole("link", { name: lead }).click();
  await choose(page, "Fase", "Gewonnen");
  await expect(page.getByRole("combobox", { name: "Fase" })).toHaveText("Gewonnen");
  await page.getByRole("link", { name: "Dashboard" }).click();
  await expect(tile(page, "Gewonnen")).toContainText(/^Gewonnen1/);
  await expect(tile(page, "Open leads")).toContainText(/^Open leads0/);
  await tile(page, "Gewonnen").click();
  await expect(page.getByRole("link", { name: lead })).toBeVisible();
  await page.getByRole("button", { name: /^Gewonnen: deze maand/ }).click();
  await expect(page).not.toHaveURL(/gewonnen=/);
});

test("een achterstallige taak is op het dashboard af te vinken", async ({ browser }) => {
  const page = await openAs(browser, "editor");
  await page.goto(`${ORG}/dashboard`);
  const overdue = page.getByRole("region", { name: "Achterstallige taken" });
  const row = overdue
    .getByRole("listitem")
    .filter({ has: page.getByRole("link") })
    .first();
  const leadHref = (await row.getByRole("link").getAttribute("href"))!;
  await row.getByRole("checkbox").click();
  await skipFollowUp(page);
  await expect(overdue.locator(`a[href="${leadHref}"]`)).toHaveCount(0);
});

test("een kijker ziet de cijfers maar kan niets wijzigen", async ({ browser }) => {
  const page = await openAs(browser, "viewer");
  await page.goto(`${ORG}/dashboard`);
  await expect(tiles(page).getByRole("link")).toHaveCount(6);
  await expect(page.getByRole("button", { name: /plannen/ })).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("checkbox").first()).toBeDisabled();
  expect((await page.goto("/o/demo-marketing/dashboard"))?.status()).toBe(404);
});

test("past op een telefoon van 375 pixels breed", async ({ browser }) => {
  const page = await openAs(browser, "editor", { viewport: { width: 375, height: 740 } });
  await page.goto(`${ORG}/dashboard`);
  await expect(tiles(page)).toBeVisible();
  const { scrollWidth, clientWidth } = await page.evaluate(() => document.documentElement);
  expect(scrollWidth).toBe(clientWidth);
});

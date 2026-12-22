import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { DEMO_ACCOUNTS } from "../../prisma/seed/demo-accounts";
import {
  addLead,
  chooseNewPassword,
  ORG,
  openAs,
  setUpTwoFactor,
  signIn,
  statusOf,
  timeline,
  unique,
  withIp,
} from "./helpers";

/** Fase N1 (ARCHITECTURE.md §5.4): tweestapsverificatie, bulkacties, prullenbak, export en archiveren. */

const PASSWORD = "tess haar eigen wachtwoord";
const bar = (page: Page) => page.getByRole("region", { name: "Acties voor de selectie" });
const row = (page: Page, name: string) => page.getByRole("row").filter({ hasText: name });

async function addThree(page: Page) {
  const batch = `Bulk${unique()}`;
  for (const letter of ["A", "B", "C"]) await addLead(page, `${batch}${letter}`);
  await page.goto(`${ORG}/leads?zoek=${batch}`);
  await expect(page.getByText("3 leads")).toBeVisible();
  return batch;
}

test("tweestapsverificatie: een foute code houdt je buiten, en uitzetten vraagt je wachtwoord", async ({ browser }) => {
  // Een eigen klantaccount, want de andere tests loggen tegelijk in met de demo-accounts.
  const email = `tweestaps-${unique()}@klant.test`;
  const admin = await openAs(browser, "consultant");
  await admin.goto(`${ORG}/instellingen/leden`);
  await admin.getByRole("button", { name: "Account aanmaken" }).click();
  await admin.getByLabel("Naam", { exact: true }).fill("Tess Tweestaps");
  await admin.getByLabel("E-mailadres").fill(email);
  await admin.getByRole("button", { name: "Toevoegen" }).click();
  const temporaryPassword = await admin.getByTestId("tijdelijk-wachtwoord").innerText();

  const page = await (await browser.newContext(withIp("10.4.0.1"))).newPage();
  await signIn(page, email, temporaryPassword);
  await chooseNewPassword(page, temporaryPassword, PASSWORD);
  await page.waitForURL(/\/o\//);
  await page.goto("/account");
  await page.getByRole("button", { name: "Instellen", exact: true }).click();
  const key = await setUpTwoFactor(page, PASSWORD);
  await expect(page.getByText("Tweestapsverificatie staat aan")).toBeVisible();

  const other = await (await browser.newContext(withIp("10.4.0.2"))).newPage();
  await signIn(other, email, PASSWORD);
  await other.getByLabel("Code", { exact: true }).fill("000000");
  await other.getByRole("button", { name: "Inloggen" }).click();
  await expect(other.getByText("Deze code klopt niet")).toBeVisible();
  await other.goto(`${ORG}/dashboard`);
  await expect(other).toHaveURL(/\/login/);
  await signIn(other, email, PASSWORD, key);
  await expect(other).toHaveURL(/\/o\//);

  await page.getByRole("button", { name: "Uitzetten" }).click();
  await page.getByLabel("Je wachtwoord").fill(PASSWORD);
  await page.getByRole("button", { name: "Uitzetten" }).click();
  await expect(page.getByText("Tweestapsverificatie staat uit")).toBeVisible();
});

test("bulkacties: fase, tag, eigenaar, verwijderen, ongedaan maken en de prullenbak", async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await openAs(browser, "consultant");
  const batch = await addThree(page);

  // Eén aanvinken en dan de rest erbij; de klik opent de lead niet.
  await page.getByRole("checkbox", { name: `${batch}A selecteren` }).click();
  await expect(page).toHaveURL(/\/leads\?/);
  await expect(bar(page).getByText("1 lead geselecteerd")).toBeVisible();
  await bar(page).getByRole("button", { name: "Alle 3 selecteren" }).click();
  await expect(bar(page).getByText("3 leads geselecteerd")).toBeVisible();

  await bar(page).getByRole("button", { name: "Fase" }).click();
  await page.getByRole("menuitem", { name: "Verloren" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Verplaatsen" }).click();
  await expect(page.getByText("3 leads verplaatst naar Verloren")).toBeVisible();
  await expect(bar(page)).toHaveCount(0);
  await expect(row(page, `${batch}A`)).toContainText("Verloren");

  const selectPage = page.getByRole("checkbox", { name: "Hele pagina selecteren" });
  await selectPage.click();
  await bar(page).getByRole("button", { name: "Tag toevoegen" }).click();
  await page.getByPlaceholder("Zoek of maak een tag").fill(batch.toLowerCase());
  await page.getByRole("option", { name: /Maak/ }).click();
  await expect(page.getByText(`Tag ${batch.toLowerCase()} toegevoegd aan 3 leads`)).toBeVisible();

  await selectPage.click();
  await bar(page).getByRole("button", { name: "Eigenaar" }).click();
  await page.getByRole("menuitem", { name: DEMO_ACCOUNTS.editor.name }).click();
  await expect(page.getByText(`3 leads overgedragen aan ${DEMO_ACCOUNTS.editor.name}`)).toBeVisible();
  await expect(row(page, `${batch}B`)).toContainText(DEMO_ACCOUNTS.editor.name);

  const remove = async () => {
    await selectPage.click();
    await bar(page).getByRole("button", { name: "Verwijderen" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Verwijderen" }).click();
    await expect(page.getByText("3 leads naar de prullenbak verplaatst").first()).toBeVisible();
    await expect(row(page, batch)).toHaveCount(0);
  };
  await remove();
  await page.getByRole("button", { name: "Ongedaan maken" }).click();
  await expect(page.getByText("3 leads hersteld")).toBeVisible();
  await expect(row(page, batch)).toHaveCount(3);

  await remove();
  await page.goto(`${ORG}/instellingen/prullenbak`);
  await expect(row(page, `${batch}C`)).toContainText(DEMO_ACCOUNTS.consultant.name);
  await page.getByRole("button", { name: `${batch}C herstellen` }).click();
  await expect(page.getByText(`${batch}C is hersteld`)).toBeVisible();
  await expect(row(page, `${batch}C`)).toHaveCount(0);
  await page.goto(`${ORG}/leads?zoek=${batch}`);
  await row(page, `${batch}C`).getByRole("link").first().click();
  await expect(timeline(page)).toBeVisible();
});

test("een editor kan in bulk wijzigen maar niet verwijderen of exporteren; een kijker ziet geen vinkjes", async ({
  browser,
}) => {
  const editor = await openAs(browser, "editor");
  await editor.goto(`${ORG}/leads`);
  await editor.getByRole("checkbox", { name: "Hele pagina selecteren" }).click();
  // De selectie blijft staan bij het bladeren.
  await editor.getByRole("link", { name: "Volgende" }).click();
  await expect(editor.getByText(/Pagina 2 van/)).toBeVisible();
  await expect(bar(editor).getByText("50 leads geselecteerd")).toBeVisible();
  await expect(bar(editor).getByRole("button", { name: "Fase" })).toBeVisible();
  await expect(bar(editor).getByRole("button", { name: "Verwijderen" })).toHaveCount(0);
  await expect(editor.getByRole("link", { name: "Exporteren als CSV" })).toHaveCount(0);
  expect(await statusOf(editor, `${ORG}/leads/export`)).toBe(403);
  expect(await statusOf(editor, "/o/demo-marketing/leads/export")).toBe(404);
  expect(await statusOf(editor, `${ORG}/instellingen/prullenbak`)).toBe(403);
  expect(await statusOf(editor, "/o/demo-marketing/instellingen/prullenbak")).toBe(404);

  const viewer = await openAs(browser, "viewer");
  await viewer.goto(`${ORG}/leads`);
  await expect(viewer.getByRole("table")).toBeVisible();
  await expect(viewer.getByRole("checkbox")).toHaveCount(0);
});

test("exporteren volgt de filters", async ({ browser }) => {
  const page = await openAs(browser, "consultant", { acceptDownloads: true });
  const batch = await addThree(page);
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Exporteren als CSV" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^leads-demo-installatie-\d{4}-\d{2}-\d{2}\.csv$/);
  const lines = readFileSync(await file.path(), "utf8")
    .trimEnd()
    .split("\r\n");
  expect(lines[0]).toMatch(/^\uFEFFVoornaam;Achternaam;Bedrijf;/);
  expect(
    lines
      .slice(1)
      .map((line) => line.split(";")[0])
      .sort(),
  ).toEqual([`${batch}A`, `${batch}B`, `${batch}C`]);
});

test("archiveren maakt een organisatie alleen-lezen; terughalen maakt alles weer mogelijk", async ({ browser }) => {
  const page = await openAs(browser, "consultant");
  const slug = `archief-${unique()}`;
  await page.getByRole("button", { name: "Organisatie wisselen" }).click();
  await page.getByRole("menuitem", { name: "Nieuwe organisatie" }).click();
  await page.getByLabel("Naam", { exact: true }).fill(slug);
  await page.getByRole("button", { name: "Aanmaken" }).click();
  await expect(page).toHaveURL(new RegExp(`/o/${slug}/dashboard$`));
  await addLead(page, "Gebleven", "", `/o/${slug}`);

  await page.goto(`/o/${slug}/instellingen`);
  await page.getByRole("button", { name: "Organisatie archiveren" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Archiveren" }).click();
  await expect(page.getByText(`${slug} is gearchiveerd`)).toBeVisible();
  await expect(page.getByText(/Je kunt alles bekijken, maar niets wijzigen/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Opslaan" })).toHaveCount(0);

  await page.goto(`/o/${slug}/leads`);
  await expect(page.getByRole("link", { name: "Gebleven" })).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Lead", exact: true })).toHaveCount(0);
  // Na het inloggen kom je niet in een gearchiveerde organisatie terecht.
  await page.goto("/");
  await expect(page).toHaveURL(/\/o\/demo-/);

  await page.goto(`/o/${slug}/instellingen`);
  await page.getByRole("button", { name: "Terughalen uit archief" }).click();
  await expect(page.getByText(`${slug} is weer actief`)).toBeVisible();
  await expect(page.getByRole("button", { name: "Opslaan" })).toBeVisible();
});

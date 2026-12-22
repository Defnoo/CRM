import { expect, test, type Page } from "@playwright/test";
import { E2E_ADMIN } from "./credentials";

/** Het "klaar als" van fase V1 (ARCHITECTURE.md §5.2), van begin tot eind in de browser. */

// Elke browser een eigen IP-adres, anders telt de rate limiting alle logins bij elkaar op.
const withIp = (ip: string) => ({ extraHTTPHeaders: { "X-Real-IP": ip } });

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("E-mailadres").fill(email);
  await page.getByLabel("Wachtwoord").fill(password);
  await page.getByRole("button", { name: "Inloggen" }).click();
}

async function chooseNewPassword(page: Page, current: string, next: string) {
  await expect(page).toHaveURL(/\/wachtwoord-wijzigen$/);
  await page.getByLabel("Tijdelijk wachtwoord").fill(current);
  await page.getByLabel("Nieuw wachtwoord", { exact: true }).fill(next);
  await page.getByLabel("Herhaal nieuw wachtwoord").fill(next);
  await page.getByRole("button", { name: "Wachtwoord opslaan" }).click();
}

const statusOf = async (page: Page, path: string) => (await page.goto(path))?.status();

test("beheerder richt twee klanten in; een klantmedewerker ziet alleen de eigen organisatie", async ({ browser }) => {
  test.setTimeout(120_000);
  const adminContext = await browser.newContext({
    ...withIp("10.1.0.1"),
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const admin = await adminContext.newPage();

  // Eerste login van de beheerder: eerst een eigen wachtwoord.
  await signIn(admin, E2E_ADMIN.email, "een-fout-wachtwoord");
  await expect(admin.getByText("E-mailadres of wachtwoord klopt niet.")).toBeVisible();
  await signIn(admin, E2E_ADMIN.email, E2E_ADMIN.temporaryPassword);
  await expect(admin).toHaveURL(/\/wachtwoord-wijzigen$/);
  await admin.goto("/account");
  await expect(admin).toHaveURL(/\/wachtwoord-wijzigen$/);
  await chooseNewPassword(admin, E2E_ADMIN.temporaryPassword, E2E_ADMIN.password);

  // Twee organisaties.
  await expect(admin).toHaveURL(/\/geen-organisatie$/);
  await admin.getByRole("main").getByRole("button", { name: "Nieuwe organisatie" }).click();
  await admin.getByLabel("Naam", { exact: true }).fill("Bakkerij Jansen & Zn.");
  await expect(admin.getByLabel("Url-naam")).toHaveValue("bakkerij-jansen-zn");
  await admin.getByRole("button", { name: "Aanmaken" }).click();
  await expect(admin).toHaveURL(/\/o\/bakkerij-jansen-zn\/dashboard$/);
  await expect(admin.getByRole("list", { name: "Fases" }).getByRole("listitem")).toHaveText([
    "Nieuw",
    "Benaderd",
    "Reactie",
    "Gesprek gepland",
    "Voorstel",
    "Gewonnen",
    "Verloren",
  ]);

  await admin.getByRole("button", { name: "Organisatie wisselen" }).click();
  await admin.getByRole("menuitem", { name: "Nieuwe organisatie" }).click();
  await admin.getByLabel("Naam", { exact: true }).fill("Acme");
  await admin.getByRole("button", { name: "Aanmaken" }).click();
  await expect(admin).toHaveURL(/\/o\/acme\/dashboard$/);

  // Wisselen houdt je op dezelfde pagina.
  await admin.goto("/o/acme/instellingen/leden");
  await admin.getByRole("button", { name: "Organisatie wisselen" }).click();
  await admin.getByRole("menuitem", { name: /Bakkerij Jansen/ }).click();
  await expect(admin).toHaveURL(/\/o\/bakkerij-jansen-zn\/instellingen\/leden$/);

  // Klantaccount met een tijdelijk wachtwoord.
  await admin.getByRole("button", { name: "Account aanmaken" }).click();
  await admin.getByLabel("Naam", { exact: true }).fill("Kees Klant");
  await admin.getByLabel("E-mailadres").fill("Kees@Klant.test");
  await admin.getByRole("button", { name: "Toevoegen" }).click();
  const temporaryPassword = await admin.getByTestId("tijdelijk-wachtwoord").innerText();
  expect(temporaryPassword).toMatch(/^(\w{4}-){3}\w{4}$/);
  await admin.getByRole("button", { name: "Wachtwoord kopiëren" }).click();
  expect(await admin.evaluate(() => navigator.clipboard.readText())).toBe(temporaryPassword);
  await admin.keyboard.press("Escape");
  await expect(admin.getByTestId("tijdelijk-wachtwoord")).toBeVisible();
  await admin.getByRole("button", { name: "Ik heb het wachtwoord bewaard" }).click();
  await admin.reload();
  await expect(admin.getByText("kees@klant.test")).toBeVisible();
  await expect(admin.getByText(temporaryPassword)).toHaveCount(0);

  // De klant logt in en moet eerst een eigen wachtwoord kiezen.
  const clientContext = await browser.newContext(withIp("10.1.0.2"));
  const client = await clientContext.newPage();
  await signIn(client, "kees@klant.test", temporaryPassword);
  await expect(client).toHaveURL(/\/wachtwoord-wijzigen$/);
  await client.goto("/o/bakkerij-jansen-zn/dashboard");
  await chooseNewPassword(client, temporaryPassword, "kees zijn eigen wachtwoord");
  await expect(client).toHaveURL(/\/o\/bakkerij-jansen-zn\/dashboard$/);

  // Alleen de eigen organisatie, zonder wisselaar en zonder instellingen.
  await expect(client.getByText("Acme")).toHaveCount(0);
  await expect(client.getByRole("button", { name: "Organisatie wisselen" })).toHaveCount(0);
  await expect(client.getByRole("link", { name: "Instellingen" })).toHaveCount(0);

  // Echte statuscodes: andermans organisatie is niet te onderscheiden van een niet-bestaande.
  for (const path of ["dashboard", "instellingen", "instellingen/leden", "leads/0192"]) {
    expect(await statusOf(client, `/o/acme/${path}`), `acme/${path}`).toBe(404);
    expect(await statusOf(client, `/o/bestaat-niet/${path}`), `onbekend/${path}`).toBe(404);
  }
  await client.goto("/o/acme/dashboard");
  await expect(client.getByRole("heading", { name: "Pagina niet gevonden" })).toBeVisible();
  expect(await client.content()).not.toContain("Acme");
  expect(await client.title()).not.toContain("Acme");
  expect(await statusOf(client, "/o/bakkerij-jansen-zn/instellingen")).toBe(403);
  expect(await statusOf(client, "/o/bakkerij-jansen-zn/instellingen/leden")).toBe(403);
  await expect(client.getByRole("heading", { name: "Geen toegang" })).toBeVisible();
  expect(await statusOf(client, "/o/bakkerij-jansen-zn/dashboard")).toBe(200);

  // Rol wijzigen en wachtwoord resetten: de klant ligt er direct uit.
  await admin.getByRole("combobox", { name: "Rol van Kees Klant" }).click();
  await admin.getByRole("option", { name: "Alleen lezen" }).click();
  await expect(admin.getByText("Rol van Kees Klant is nu: Alleen lezen")).toBeVisible();
  await admin.getByRole("button", { name: "Acties voor Kees Klant" }).click();
  await admin.getByRole("menuitem", { name: "Wachtwoord resetten" }).click();
  await admin.getByRole("button", { name: "Resetten" }).click();
  const secondPassword = await admin.getByTestId("tijdelijk-wachtwoord").innerText();
  expect(secondPassword).not.toBe(temporaryPassword);
  await admin.getByRole("button", { name: "Ik heb het wachtwoord bewaard" }).click();
  await client.goto("/o/bakkerij-jansen-zn/dashboard");
  await expect(client).toHaveURL(/\/login$/);
  await signIn(client, "kees@klant.test", secondPassword);
  await chooseNewPassword(client, secondPassword, "kees zijn tweede wachtwoord");
  await expect(client).toHaveURL(/\/o\/bakkerij-jansen-zn\/dashboard$/);

  // Lid verwijderen: direct geen toegang meer.
  await admin.getByRole("button", { name: "Acties voor Kees Klant" }).click();
  await admin.getByRole("menuitem", { name: "Lid verwijderen" }).click();
  await admin.getByRole("button", { name: "Verwijderen" }).click();
  await expect(admin.getByText("kees@klant.test")).toHaveCount(0);
  expect(await statusOf(client, "/o/bakkerij-jansen-zn/dashboard")).toBe(404);
  await client.goto("/");
  await expect(client.getByText("Nog geen organisatie", { exact: true })).toBeVisible();

  // Naam en url wijzigen; daarna onthoudt de app de laatst gebruikte organisatie.
  await admin.getByRole("link", { name: "Algemeen" }).click();
  await admin.getByLabel("Url-naam").fill("acme");
  await admin.getByRole("button", { name: "Opslaan" }).click();
  await expect(admin.getByText("Deze url-naam is al in gebruik")).toBeVisible();
  await admin.getByLabel("Url-naam").fill("jansen");
  await admin.getByRole("button", { name: "Opslaan" }).click();
  await expect(admin).toHaveURL(/\/o\/jansen\/instellingen$/);
  expect(await statusOf(admin, "/o/bakkerij-jansen-zn/dashboard")).toBe(404);

  await admin.goto("/o/jansen/dashboard");
  await admin.getByRole("button", { name: "Accountmenu" }).click();
  await admin.getByRole("menuitem", { name: "Uitloggen" }).click();
  await expect(admin).toHaveURL(/\/login$/);
  await signIn(admin, E2E_ADMIN.email, E2E_ADMIN.password);
  await expect(admin).toHaveURL(/\/o\/jansen\/dashboard$/);
});

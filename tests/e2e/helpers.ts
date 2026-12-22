import { expect, type Browser, type Page } from "@playwright/test";
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from "../../prisma/seed/demo-accounts";

/** Elke browser een eigen IP-adres, anders telt de rate limiting alle logins bij elkaar op. */
export const withIp = (ip: string) => ({ extraHTTPHeaders: { "X-Real-IP": ip } });

export async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("E-mailadres").fill(email);
  await page.getByLabel("Wachtwoord").fill(password);
  await page.getByRole("button", { name: "Inloggen" }).click();
}

export const statusOf = async (page: Page, path: string) => (await page.goto(path))?.status();

let lastIp = 0;

/** Nieuwe browser, ingelogd met een account uit de demo-seed. */
export async function openAs(browser: Browser, account: keyof typeof DEMO_ACCOUNTS, options: object = {}) {
  const ip = `10.2.${process.env.TEST_WORKER_INDEX ?? 0}.${++lastIp}`;
  const page = await (await browser.newContext({ ...withIp(ip), ...options })).newPage();
  await signIn(page, DEMO_ACCOUNTS[account].email, DEMO_PASSWORD);
  await page.waitForURL(/\/o\//);
  return page;
}

/** De eerste demo-organisatie: hier zijn de editor en de viewer lid van. */
export const ORG = "/o/demo-installatie";
export const unique = () => crypto.randomUUID().slice(0, 8);
export const timeline = (page: Page) => page.getByRole("list", { name: "Tijdlijn" });
export const followUp = (page: Page) => page.getByRole("dialog", { name: "Volgende follow-up plannen?" });

export async function choose(page: Page, label: string, option: string) {
  await page.getByRole("combobox", { name: label, exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

/** Voegt een lead toe via de dialoog en opent het profiel. */
export async function addLead(page: Page, firstName: string, email = "", org = ORG) {
  await page.goto(`${org}/leads`);
  await page.getByRole("banner").getByRole("button", { name: "Lead", exact: true }).click();
  await page.getByLabel("Voornaam").fill(firstName);
  await page.getByLabel("E-mail").fill(email);
  await choose(page, "Bron", "LinkedIn");
  await page.getByRole("button", { name: "Opslaan", exact: true }).click();
  await page.getByRole("button", { name: "Bekijk lead" }).click();
  await expect(page).toHaveURL(/\/leads\/[^/]+$/);
  await expect(page.getByRole("main").getByText(firstName, { exact: true }).first()).toBeVisible();
}

export async function skipFollowUp(page: Page) {
  await followUp(page).getByRole("button", { name: "Overslaan" }).click();
  await expect(followUp(page)).toHaveCount(0);
}

import type { Browser, Page } from "@playwright/test";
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

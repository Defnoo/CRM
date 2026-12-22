import { expect, test } from "@playwright/test";
import { DEMO_ACCOUNTS, DEMO_PASSWORD, DEMO_TOTP } from "../../prisma/seed/demo-accounts";
import { addLead, choose, followUp, signIn, timeline, unique, withIp } from "./helpers";

/**
 * De hoofdflows in één keer, ook tegen productie: E2E_BASE_URL, E2E_EMAIL, E2E_PASSWORD, E2E_CODE en E2E_ORG (de url-naam van
 * een testorganisatie waar het account eigenaar van is). Maakt twee leads aan en verwijdert ze weer.
 */
const isRemote = !!process.env.E2E_BASE_URL;
const { E2E_EMAIL, E2E_PASSWORD, E2E_ORG } = isRemote
  ? process.env
  : { E2E_EMAIL: DEMO_ACCOUNTS.consultant.email, E2E_PASSWORD: DEMO_PASSWORD, E2E_ORG: "demo-installatie" };

test.skip(!E2E_EMAIL || !E2E_PASSWORD || !E2E_ORG, "Zonder E2E_EMAIL, E2E_PASSWORD en E2E_ORG");
test.use({ ...(isRemote ? {} : withIp("10.6.0.1")), trace: "off" }); // geen wachtwoord in een trace

test("inloggen, lead, contactmoment, taak, winnen, dashboard, bord, import en verwijderen", async ({ page }) => {
  test.setTimeout(120_000);
  const org = `/o/${E2E_ORG}`;
  const id = unique();
  const name = `Rooktest${id}`;
  const imported = `Rookimport${id}`;

  if (isRemote) {
    // De code uit de app is maar kort geldig: vraag hem op vlak voordat de test begint. Een herstelcode kan ook.
    await signIn(page, E2E_EMAIL!, E2E_PASSWORD!);
    if (process.env.E2E_CODE) {
      await page.getByLabel("Code", { exact: true }).fill(process.env.E2E_CODE);
      await page.getByRole("button", { name: "Inloggen" }).click();
    }
  } else {
    await signIn(page, E2E_EMAIL!, E2E_PASSWORD!, DEMO_TOTP.key);
  }
  await page.waitForURL(/\/o\/|\/geen-organisatie/);
  await addLead(page, name, `${name}@voorbeeld.test`, org);
  const leadUrl = page.url();

  await page.getByLabel("Tekst van het contactmoment").fill("Rooktest gesprek");
  await page.getByRole("button", { name: "Toevoegen", exact: true }).click();
  await followUp(page).getByRole("button", { name: "Morgen" }).click();
  await expect(timeline(page).getByText("Rooktest gesprek")).toBeVisible();
  await page.getByRole("checkbox", { name: "Follow-up afvinken" }).click();
  await followUp(page).getByRole("button", { name: "Overslaan" }).click();

  await choose(page, "Fase", "Gewonnen");
  await expect(timeline(page).getByText(/Gewonnen/)).toBeVisible();
  await page.goto(`${org}/dashboard?periode=week`);
  await page
    .getByRole("link", { name: /^Gewonnen/ })
    .first()
    .click();
  await expect(page.getByRole("link", { name })).toBeVisible();
  await page.goto(`${org}/pipeline?zoek=${id}`);
  await expect(
    page.getByRole("region", { name: "Gewonnen" }).getByRole("link", { name: new RegExp(name) }),
  ).toBeVisible();

  await page.goto(`${org}/import`);
  const buffer = Buffer.from(`Voornaam;E-mail\n${imported};${imported}@voorbeeld.test\n`);
  await page.getByLabel("CSV-bestand").setInputFiles({ name: "rooktest.csv", mimeType: "text/csv", buffer });
  await page.getByRole("button", { name: "Volgende", exact: true }).click();
  await page.getByRole("button", { name: /^Tag import-.* verwijderen$/ }).click();
  await choose(page, "Bron", "Anders");
  await page.getByRole("button", { name: "Controleren", exact: true }).click();
  await page.getByRole("button", { name: "1 lead importeren", exact: true }).click();
  await expect(page.getByRole("heading", { name: "De import is klaar" })).toBeVisible();

  // Opruimen.
  await page.goto(leadUrl);
  await page.getByRole("button", { name: "Lead verwijderen" }).click();
  await expect(page).toHaveURL(/\/leads$/);
  await page.goto(`${org}/leads?zoek=${id}`);
  await page.getByRole("link", { name: imported }).click();
  await page.getByRole("button", { name: "Lead verwijderen" }).click();
  await expect(page).toHaveURL(/\/leads$/);
  await page.goto(`${org}/leads?zoek=${id}`);
  await expect(page.getByText("Geen leads gevonden")).toBeVisible();
});

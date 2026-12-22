import { expect, test } from "@playwright/test";

test("zonder sessie kom je altijd op de inlogpagina", async ({ page }) => {
  for (const path of ["/", "/o/willekeurig/dashboard", "/account", "/wachtwoord-wijzigen"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
  await expect(page.locator("html")).toHaveAttribute("lang", "nl");
  await expect(page.getByRole("heading", { name: "Inloggen" })).toBeVisible();
});

test("de healthcheck bereikt de database als crm_app", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({ status: "ok", database: "ok", databaseRole: "crm_app" });
});

test("beheer-eindpunten van Better Auth zijn van buiten niet bereikbaar", async ({ request }) => {
  for (const path of ["sign-up/email", "admin/create-user", "organization/create", "change-password"]) {
    expect((await request.post(`/api/auth/${path}`, { data: {} })).status(), path).toBe(404);
  }
  expect((await request.get("/api/auth/get-session")).status()).toBe(405);
});

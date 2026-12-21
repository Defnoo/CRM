import { expect, test } from "@playwright/test";

test("de lege layout laadt in het Nederlands", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "nl");
  await expect(page.getByRole("heading", { name: "Welkom" })).toBeVisible();
  await expect(page.getByText("Het fundament staat")).toBeVisible();
  await expect(page.getByRole("button", { name: "Lead", exact: true })).toBeDisabled();
});

test("de healthcheck bereikt de database als crm_app", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({ status: "ok", database: "ok", databaseRole: "crm_app" });
});

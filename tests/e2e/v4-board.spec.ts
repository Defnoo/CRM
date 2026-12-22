import { expect, test, type Locator, type Page } from "@playwright/test";
import { addLead, choose, openAs, ORG, unique } from "./helpers";

/** Het "klaar als" van fase V4: soepel slepen, ook met het toetsenbord; bewaard na herladen; kijker sleept niet. */

const column = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const card = (page: Page, name: string) => page.getByRole("listitem").filter({ hasText: name });
const link = (page: Page, name: string) => page.getByRole("link", { name });
const cardsIn = (page: Page, name: string) => column(page, name).getByRole("listitem").getByRole("link");

/** Telt opgeslagen verplaatsingen, om pas te herladen als alles verstuurd is. */
function countSaves(page: Page) {
  let saves = 0;
  page.on("requestfinished", (request) => (saves += request.method() === "POST" ? 1 : 0));
  return () => saves;
}

async function openBoard(page: Page, search: string) {
  await page.goto(`${ORG}/pipeline?zoek=${search}`);
  await expect(page.getByRole("region", { name: "Kanbanbord" })).toBeVisible();
}

async function center(locator: Locator) {
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function drag(page: Page, from: Locator, to: Locator, offsetY = 0) {
  const [start, end] = [await center(from), await center(to)];
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 8, start.y, { steps: 2 });
  await page.mouse.move(end.x, end.y + offsetY, { steps: 12 });
  await page.mouse.up();
}

test("slepen met de muis: meteen zichtbaar, op volgorde en bewaard na herladen", async ({ browser }) => {
  test.setTimeout(60_000);
  const page = await openAs(browser, "editor");
  const id = unique();
  const [a, b, c] = ["A", "B", "C"].map((letter) => `${id}-${letter}`);
  for (const name of [c, b, a]) await addLead(page, name);
  await openBoard(page, id);
  await expect(cardsIn(page, "Nieuw")).toHaveText([a, b, c]);

  // Vertraag de server: de kaart staat er al voordat het antwoord er is, en springt daarna niet terug.
  await page.route("**/pipeline*", async (route) => {
    if (route.request().method() === "POST") await new Promise((resolve) => setTimeout(resolve, 700));
    await route.continue();
  });
  const saves = countSaves(page);
  await page.evaluate((name) => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    const check = () => {
      const place = [...document.querySelectorAll("section")].find((section) => section.textContent?.includes(name));
      const heading = place?.querySelector("h2")?.textContent ?? "weg";
      if (seen.at(-1) !== heading) seen.push(heading);
      requestAnimationFrame(check);
    };
    check();
  }, a);
  const response = page.waitForResponse((r) => r.request().method() === "POST");
  await drag(page, card(page, a), column(page, "Benaderd"));
  await expect(cardsIn(page, "Benaderd")).toHaveText([a], { timeout: 500 });
  await expect(column(page, "Benaderd").getByLabel("1 leads")).toBeVisible();
  await response;
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual(["Nieuw", "Benaderd"]);
  expect(new URL(page.url()).pathname).toBe(`${ORG}/pipeline`); // slepen opent het profiel niet

  // Binnen een kolom, en daarna snel achter elkaar terwijl het vorige verzoek nog loopt.
  await drag(page, card(page, b), card(page, c), 10);
  await expect(cardsIn(page, "Nieuw")).toHaveText([c, b]);
  await drag(page, card(page, c), card(page, a), 70);
  await expect(cardsIn(page, "Benaderd")).toHaveText([a, c]);
  await expect.poll(saves).toBe(3);
  await page.reload();
  await expect(cardsIn(page, "Nieuw")).toHaveText([b]);
  await expect(cardsIn(page, "Benaderd")).toHaveText([a, c]);

  await link(page, a).click();
  await expect(page.getByText("Fase gewijzigd van Nieuw naar Benaderd")).toHaveCount(1);
});

test("weigert de server, dan gaat de kaart terug met een melding", async ({ browser }) => {
  const page = await openAs(browser, "editor");
  const name = `Terug${unique()}`;
  await addLead(page, name);
  await openBoard(page, name);
  await page.route("**/pipeline*", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await drag(page, card(page, name), column(page, "Reactie"));
  await expect(page.getByText(/Geen verbinding met de server/)).toBeVisible();
  await expect(cardsIn(page, "Nieuw")).toHaveText([name]);
  await expect(cardsIn(page, "Reactie")).toHaveCount(0);
});

test("slepen met het toetsenbord", async ({ browser }) => {
  test.setTimeout(60_000);
  const page = await openAs(browser, "editor");
  const id = unique();
  const [a, b] = [`${id}-A`, `${id}-B`];
  for (const name of [b, a]) await addLead(page, name);
  await openBoard(page, id);
  const saves = countSaves(page);
  const press = async (...keys: string[]) => {
    for (const key of keys) {
      await page.keyboard.press(key);
      await page.waitForTimeout(150);
    }
  };
  await link(page, a).focus();
  await press("Space", "ArrowDown", "Space");
  await expect(cardsIn(page, "Nieuw")).toHaveText([b, a]);
  await expect(link(page, a)).toBeFocused();

  // Vier kolommen naar rechts, voorbij de rand van het scherm.
  await press("Space", "ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight");
  await expect(page.getByRole("status").filter({ hasText: "fase Voorstel" })).toHaveCount(1);
  await press("Space");
  await expect(cardsIn(page, "Voorstel")).toHaveText([a]);
  await expect(card(page, a)).toBeInViewport();
  await expect(link(page, a)).toBeFocused();

  // Escape zet alles terug.
  await press("Space", "ArrowLeft", "Escape");
  await expect(cardsIn(page, "Voorstel")).toHaveText([a]);
  await expect.poll(saves).toBe(2);
  await page.reload();
  await expect(cardsIn(page, "Voorstel")).toHaveText([a]);
  await link(page, a).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/leads\//);
});

test("naar Verloren vraagt een reden; annuleren zet de kaart terug", async ({ browser }) => {
  const page = await openAs(browser, "editor", { viewport: { width: 2200, height: 900 } });
  const name = `Verlies${unique()}`;
  await addLead(page, name);
  await openBoard(page, name);
  await drag(page, card(page, name), column(page, "Verloren"));
  const dialog = page.getByRole("dialog", { name: "Naar Verloren" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Annuleren" }).click();
  await expect(cardsIn(page, "Nieuw")).toHaveText([name]);

  // Ook op een ingeklapte kolom; de keuze blijft na herladen bewaard.
  await page.getByRole("button", { name: "Verloren inklappen" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Verloren uitklappen" })).toBeVisible();
  await drag(page, card(page, name), page.getByRole("button", { name: "Verloren uitklappen" }));
  await choose(page, "Reden", "Geen budget");
  await dialog.getByRole("button", { name: "Verplaatsen" }).click();
  await expect(card(page, name)).toHaveCount(0);
  await page.getByRole("button", { name: "Verloren uitklappen" }).click();
  await expect(cardsIn(page, "Verloren")).toHaveText([name]);
  await link(page, name).click();
  await expect(page.getByText("Reden: Geen budget")).toBeVisible();
});

test("filters: alleen mijn leads, zoeken en wissen", async ({ browser }) => {
  const page = await openAs(browser, "editor");
  await page.goto(`${ORG}/pipeline`);
  const mine = page.getByRole("button", { name: "Alleen mijn leads" });
  await mine.click();
  await expect(page).toHaveURL(/eigenaar=/);
  await expect(page.getByRole("listitem").getByText("Eigenaar: Ivo Demo")).toHaveCount(0);
  await expect(page.getByRole("listitem").getByText("Eigenaar: Eva Editor").first()).toBeAttached();
  await page.getByLabel("Zoek leads").fill("bestaatniet");
  await expect(page.getByText("Geen leads")).toHaveCount(7);
  await page.getByRole("button", { name: "Filters wissen" }).click();
  await expect(page.getByRole("listitem").getByText("Eigenaar: Ivo Demo").first()).toBeAttached();
});

test("een kijker ziet het bord maar kan niet slepen", async ({ browser }) => {
  const page = await openAs(browser, "viewer");
  let posts = 0;
  await page.goto(`${ORG}/pipeline`);
  page.on("request", (request) => (posts += request.method() === "POST" ? 1 : 0));
  const first = cardsIn(page, "Nieuw").first();
  const name = await first.innerText();
  await expect(first).not.toHaveAttribute("aria-roledescription");
  await expect(page.getByRole("button", { name: "Alleen mijn leads" })).toHaveCount(0);
  await drag(page, column(page, "Nieuw").getByRole("listitem").first(), column(page, "Benaderd"));
  await first.focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Space");
  await expect(cardsIn(page, "Nieuw").first()).toHaveText(name);
  expect(posts).toBe(0);
});

test("telefoon: één kolom per scherm, vegen scrolt en vasthouden sleept", async ({ browser }) => {
  const page = await openAs(browser, "editor", {
    viewport: { width: 375, height: 740 },
    hasTouch: true,
    isMobile: true,
  });
  const name = `Tik${unique()}`;
  await page.goto(`${ORG}/leads`);
  await page.getByRole("button", { name: "Lead toevoegen" }).click();
  await page.getByLabel("Voornaam").fill(name);
  await choose(page, "Bron", "LinkedIn");
  await page.getByRole("button", { name: "Opslaan", exact: true }).click();
  await expect(page.getByText("Lead opgeslagen")).toBeVisible();
  await openBoard(page, name);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  const box = (await column(page, "Nieuw").boundingBox())!;
  expect(box.width).toBeGreaterThan(300);
  await expect(column(page, "Reactie")).not.toBeInViewport();

  const touch = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
    touch.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  const start = await center(card(page, name));

  // Vegen: scrollt naar de volgende kolom en verplaatst niets.
  const board = page.getByRole("region", { name: "Kanbanbord" });
  await send("touchStart", start.x, start.y);
  for (let step = 1; step <= 10; step++) await send("touchMove", start.x - step * 20, start.y);
  await send("touchEnd");
  await expect.poll(() => board.evaluate((element) => element.scrollLeft)).toBeGreaterThan(200);
  await expect(cardsIn(page, "Nieuw")).toHaveText([name]);

  // Vasthouden en naar de rand: het bord schuift mee en de kaart komt in een andere kolom.
  await expect(async () => {
    // Het naschuiven na het vegen kan nog bezig zijn.
    await board.evaluate((element) => element.scrollTo({ left: 0, behavior: "instant" }));
    await page.waitForTimeout(150);
    expect((await center(card(page, name))).x).toBeCloseTo(start.x, 0);
  }).toPass();
  await send("touchStart", start.x, start.y);
  await page.waitForTimeout(350);
  for (let step = 1; step <= 10; step++) {
    await send("touchMove", start.x + (step * (365 - start.x)) / 10, start.y);
    await page.waitForTimeout(20);
  }
  await expect(cardsIn(page, "Nieuw")).toHaveCount(0);
  await send("touchEnd");
  await expect(card(page, name)).toHaveCount(1);
  await expect(page).toHaveURL(/pipeline/);
});

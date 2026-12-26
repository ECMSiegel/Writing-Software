import { expect, type Page, test } from "@playwright/test";

// The line of a page that is still loading (web/build/shell.ts, boot.css, boot.js). Set PW_BROWSER=webkit for the same
// cases in WebKit.
test.use({ serviceWorkers: "block" });

const OPENING = "Opening Writing Software…";
const LOST = "The connection was lost before Writing Software could open. It opens by itself once the connection is back.";
const NOT_OPENED = "Writing Software could not open. Check the connection, then reload the page.";
const APP = /\/assets\/index-[^/]+\.js$/;

const line = (page: Page) => page.locator("#starting");
const usable = (page: Page) => expect(page.getByRole("button", { name: "Start new project" })).toBeVisible({ timeout: 30_000 });
/** The browser has drawn words, and not only put them in the page. */
const drawn = (page: Page) => expect.poll(() => page.evaluate(() => performance.getEntriesByName("first-contentful-paint").length)).toBe(1);
/** How often the page was loaded. */
const loads = (page: Page) => {
  let n = 0;
  page.on("request", (request) => void (request.isNavigationRequest() && n++));
  return () => n;
};

for (const [scheme, paper, text] of [
  ["light", "rgb(255, 255, 255)", "rgb(36, 36, 40)"],
  ["dark", "rgb(32, 32, 35)", "rgb(237, 237, 240)"],
] as const) {
  test(`a slow start says so after a second and not before, in ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    // How long after the visit began the line was first seen: no frame comes before the browser draws.
    await page.addInitScript(() => {
      const look = () => {
        if (document.getElementById("starting")?.checkVisibility()) return Object.assign(window, { shown: performance.now() });
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    let go = () => {};
    const held = new Promise<void>((done) => (go = done));
    await page.route(APP, async (route) => { await held; await route.continue(); });
    await page.goto("/", { waitUntil: "commit" });
    await expect(line(page)).toBeVisible();
    await expect(line(page)).toHaveText(OPENING);
    await expect.poll(() => page.evaluate(() => (window as unknown as { shown?: number }).shown ?? 0)).toBeGreaterThan(990);
    const look = await line(page).evaluate((el) => {
      const own = getComputedStyle(el);
      const body = getComputedStyle(document.body);
      return { color: own.color, paper: body.backgroundColor, size: own.fontSize, same: own.fontFamily === body.fontFamily };
    });
    expect(look).toEqual({ color: text, paper, size: "13px", same: true });
    go();
    await usable(page);
    await expect(line(page)).toHaveCount(0);
  });
}

test("a line that drops while the scripts come in: the page says so and opens by itself once the host answers", async ({ page }) => {
  const count = loads(page);
  let gone = true;
  await page.route(/\/assets\/.*\.js$/, (route) => gone ? route.abort("connectionreset") : route.continue());
  await page.goto("/", { waitUntil: "commit" });
  await expect(line(page)).toHaveText(LOST);
  await drawn(page);
  // As long as the line is down the page only asks, twice in this time, and stays as it is.
  await page.waitForTimeout(7500);
  expect(count()).toBe(1);
  await expect(line(page)).toHaveText(LOST);
  gone = false;
  await usable(page);
  expect(count()).toBe(2);
  await page.waitForTimeout(4000);
  expect(count()).toBe(2);
});

test("the part that the first script asks for is missed in the same way", async ({ page }) => {
  let gone = true;
  await page.route(/\/assets\/WriterGate-[^/]+\.js$/, (route) => gone ? route.abort("connectionreset") : route.continue());
  await page.goto("/", { waitUntil: "commit" });
  await expect(line(page)).toHaveText(LOST);
  gone = false;
  await usable(page);
});

test("a host that is out of order: the page waits, and does not open anew into its error page", async ({ page }) => {
  const count = loads(page);
  let broken = true;
  await page.route(APP, (route) => broken ? route.fulfill({ status: 503 }) : route.continue());
  await page.goto("/", { waitUntil: "commit" });
  await expect(line(page)).toHaveText(LOST);
  await page.waitForTimeout(7500);
  expect(count()).toBe(1);
  await expect(line(page)).toHaveText(LOST);
  broken = false;
  await usable(page);
  expect(count()).toBe(2);
});

test("a host that gives the files again but not yet the page: the page waits for both", async ({ page }) => {
  const count = loads(page);
  let [files, itself] = [true, false];
  await page.route(APP, (route) => files ? route.fulfill({ status: 503 }) : route.continue());
  await page.route((url) => url.pathname === "/", (route) => itself ? route.fulfill({ status: 503, body: "host error" }) : route.continue());
  await page.goto("/", { waitUntil: "commit" });
  await expect(line(page)).toHaveText(LOST);
  [files, itself] = [false, true];
  await page.waitForTimeout(7500);
  expect(count()).toBe(1);
  await expect(line(page)).toHaveText(LOST);
  itself = false;
  await usable(page);
  expect(count()).toBe(2);
});

test("a file that is gone for good makes no loop: one new try, then the writer is asked", async ({ page }) => {
  const count = loads(page);
  await page.route(APP, (route) => route.fulfill({ status: 404 }));
  await page.goto("/", { waitUntil: "commit" });
  await expect(line(page)).toHaveText(LOST);
  await expect(line(page)).toHaveText(NOT_OPENED, { timeout: 15_000 });
  await page.waitForTimeout(8000);
  expect(count()).toBe(2);
});

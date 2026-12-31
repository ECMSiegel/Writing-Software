import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { create } from "../tests/pages-helpers";
import { welcomeWords } from "../web/build/shell";
import { ONLY_COPY } from "../src/web/warnings";
import { dialog, editor, notice, projects, saved, type } from "./carry-pages";

// The landing page is a project, and the pages outside the app. Set PW_BROWSER=webkit for the same cases in WebKit.
// Nothing here depends on the Welcome words: they are read from the file, which the owner rewrites.

// A first visitor: the config's "welcomed already" is taken away.
test.use({ storageState: { cookies: [], origins: [] } });

const MARK = "folio.web.welcomed";
const words = () => welcomeWords(new Uint8Array(readFileSync("web/welcome/welcome.pwproject")));
const mark = (page: Page) => page.evaluate((key) => localStorage.getItem(key), MARK);
const start = (page: Page) => page.getByRole("button", { name: "Start new project" });
/** Every time the page asks for the file. */
function asked(page: Page) {
  let n = 0;
  page.on("request", (request) => void (request.url().endsWith("/welcome.pwproject") && n++));
  return () => n;
}
async function welcomed(page: Page) {
  await expect(editor(page)).toContainText((await words()).first, { timeout: 30_000 });
}
async function about(page: Page) {
  await page.getByRole("button", { name: "Settings", exact: true }).first().click();
  await page.getByRole("button", { name: "About", exact: true }).click();
}

test("a first visit lands in the Welcome project, which is told of by no notice while it is unchanged", async ({ page, context }) => {
  await page.goto("/");
  await welcomed(page);
  expect(await mark(page)).toMatch(/^[0-9a-f-]{36}$/);
  await expect(dialog(page)).toHaveCount(0); // no "What's new", no question
  // The one notice of a session comes after the browser has answered about keeping the writing.
  await page.waitForTimeout(12_000);
  for (const text of await notice(page).allTextContents()) expect(text).not.toMatch(/only copy|no copy/);
  await page.close();

  // A later visit: the Projects page as ever, the project on it, and still nothing to say about copies.
  const again = await context.newPage();
  const fetched = asked(again);
  await again.goto("/");
  await expect(again.locator("[data-key]", { hasText: "Welcome" })).toBeVisible();
  await again.waitForTimeout(2000);
  for (const text of await notice(again).allTextContents()) expect(text).not.toMatch(/only copy|no copy/);
  expect(fetched()).toBe(0);

  // Once it is changed it is the writer's writing like any other.
  await again.locator("[data-key]", { hasText: "Welcome" }).first().click();
  await type(again, " mine");
  await again.close();
  const third = await context.newPage();
  await third.goto("/");
  await expect(notice(third).filter({ hasText: ONLY_COPY })).toBeVisible();
});

test("a writer who has something is not welcomed, then or after deleting it all", async ({ page }) => {
  const fetched = asked(page);
  await page.addInitScript((key) => {
    if (!sessionStorage.getItem("seeded")) localStorage.setItem(key, "");
    sessionStorage.setItem("seeded", "1");
  }, MARK);
  await create(page, "Tides");
  // As one who came before there was a welcome: no mark, in a new tab. "seeded" stays, or the script above marks again.
  const unmarked = () => page.evaluate((key) => {
    localStorage.removeItem(key);
    sessionStorage.clear();
    sessionStorage.setItem("seeded", "1");
  }, MARK);
  await unmarked();
  await page.reload();
  const row = page.locator("[data-key]", { hasText: "Tides" }).first();
  await expect(row).toBeVisible();
  await expect.poll(() => mark(page)).toBe("");
  expect(fetched()).toBe(0);

  // Noted now, so an empty list later brings nothing, in a new tab too.
  await row.hover();
  await row.locator(".delete-entry").click();
  await expect(page.locator("[data-key]", { hasText: "Tides" })).toHaveCount(0);
  await page.evaluate(() => { sessionStorage.clear(); sessionStorage.setItem("seeded", "1"); });
  await page.reload();
  await expect(start(page)).toBeVisible();
  await page.waitForTimeout(1500);
  expect(fetched()).toBe(0);
});

test("with only something in Recently deleted nobody is welcomed", async ({ page }) => {
  const fetched = asked(page);
  await page.goto("/");
  await welcomed(page);
  await projects(page);
  const row = page.locator("[data-key]", { hasText: "Welcome" }).first();
  await row.hover();
  await row.locator(".delete-entry").click();
  await expect(page.locator("[data-key]", { hasText: "Welcome" })).toHaveCount(0);
  await page.evaluate((key) => { localStorage.removeItem(key); sessionStorage.clear(); }, MARK);
  await page.reload();
  await expect(start(page)).toBeVisible();
  await expect.poll(() => mark(page)).toBe("");
  expect(fetched()).toBe(1);
});

test.describe("when the file cannot be had", () => {
  test.use({ serviceWorkers: "block" });
  for (const [name, answer] of [
    ["no line", null],
    ["no such file", { status: 404, body: "Not found" }],
    ["a page in its place", { status: 200, contentType: "text/html", body: "<!doctype html>" }],
  ] as const)
    test(`${name}: the Projects page, without a word, and the next visit tries again`, async ({ page }) => {
      await page.route("**/welcome.pwproject", (route) => answer ? route.fulfill(answer) : route.abort("connectionreset"));
      const answered = page.waitForEvent(answer ? "requestfinished" : "requestfailed", (r) => r.url().endsWith(".pwproject"));
      await page.goto("/");
      await answered;
      await expect(start(page)).toBeVisible();
      await page.waitForTimeout(1500);
      await expect(dialog(page)).toHaveCount(0);
      await expect(notice(page)).toHaveCount(0);
      expect(await mark(page)).toBeNull();
      await page.unroute("**/welcome.pwproject");
      await page.reload();
      await welcomed(page);
    });

  test("a visitor who has gone on to something else is not taken from it", async ({ page }) => {
    let go = () => {};
    const held = new Promise<void>((done) => (go = done));
    await page.route("**/welcome.pwproject", async (route) => { await held; await route.continue(); });
    await page.goto("/");
    await start(page).click();
    await page.getByRole("button", { name: "Blank", exact: true }).click();
    await page.getByLabel("Project title").fill("Tides");
    go();
    await expect.poll(() => mark(page)).not.toBeNull();
    await page.waitForTimeout(1000);
    await expect(page.getByLabel("Project title")).toHaveValue("Tides");
    await page.getByRole("button", { name: /^Create$/ }).click();
    await saved(page);
    await projects(page);
    await expect(page.locator("[data-key]", { hasText: "Welcome" })).toBeVisible();
  });
});

test("after Remove everything the browser holds nothing, also when the page has loaded anew", async ({ page }) => {
  await page.goto("/");
  await welcomed(page);
  await projects(page);
  await page.getByRole("button", { name: "Settings", exact: true }).first().click();
  await page.getByRole("tab", { name: "Storage" }).click();
  await page.getByRole("button", { name: "Remove everything from this browser..." }).click();
  const fetched = asked(page);
  const loaded = page.waitForEvent("load");
  await page.getByRole("dialog", { name: "Remove everything from this browser" })
    .getByRole("button", { name: "Remove everything", exact: true }).click();
  await loaded;
  await expect(start(page)).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.locator("[data-key]", { hasText: "Welcome" })).toHaveCount(0);
  expect(await mark(page)).toBeNull();
  expect(fetched()).toBe(0);
});

test("About opens the Welcome project that is here, and brings it in again when it is gone", async ({ page }) => {
  await page.goto("/");
  await welcomed(page);
  await type(page, " kept");
  await projects(page);
  const fetched = asked(page);
  await about(page);
  await expect(dialog(page)).toHaveCount(0);
  await expect(editor(page)).toContainText("kept");
  expect(fetched()).toBe(0);

  await projects(page);
  const row = page.locator("[data-key]", { hasText: "Welcome" }).first();
  await row.hover();
  await row.locator(".delete-entry").click();
  await expect(page.locator("[data-key]", { hasText: "Welcome" })).toHaveCount(0);
  await about(page);
  await welcomed(page);
  await expect(editor(page)).not.toContainText("kept");
  await projects(page);
  await expect(page.locator("[data-key]", { hasText: "Welcome" })).toHaveCount(1);
});

test("a press on a link in the Welcome project opens it in a new tab; in another project it does not", async ({ page, context }) => {
  await context.route("https://github.com/**", (route) => route.fulfill({ contentType: "text/html", body: "<title>elsewhere</title>" }));
  await page.goto("/");
  await welcomed(page);
  const links = editor(page).page().locator(".ProseMirror a[href]");
  const hrefs = await links.evaluateAll((all) => all.map((a) => a.getAttribute("href")!));
  expect(hrefs.length).toBeGreaterThan(0);
  for (let i = 0; i < hrefs.length; i++) {
    const opened = context.waitForEvent("page");
    await links.nth(i).click();
    const tab = await opened;
    await tab.waitForLoadState();
    // Some hosts send /privacy.html on to /privacy.
    expect(tab.url().replace(/\.html$/, "")).toContain(hrefs[i].replace(/\.html$/, ""));
    await tab.close();
  }
  await expect(editor(page)).toContainText((await words()).first);
});

test("the page's own words are not seen or read out before the app, and are gone once it is drawn", async ({ page }) => {
  await page.addInitScript(() => {
    const look = () => {
      if (document.getElementById("welcome-words")?.checkVisibility()) Object.assign(window, { seen: true });
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  let go = () => {};
  const held = new Promise<void>((done) => (go = done));
  await page.route(/\/assets\/index-[^/]+\.js$/, async (route) => { await held; await route.continue(); });
  await page.goto("/", { waitUntil: "commit" });
  await expect(page.locator("#starting")).toBeVisible();
  await expect(page.locator("#welcome-words")).toBeHidden();
  await expect(page.getByRole("heading")).toHaveCount(0); // what a screen reader is given
  go();
  await welcomed(page);
  await expect(page.locator("#welcome-words")).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { seen?: boolean }).seen ?? false)).toBe(false);
  await expect(page).toHaveTitle("Writing Software");
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", (await words()).first);
});

const COLOURS = { light: ["rgb(255, 255, 255)", "rgb(36, 36, 40)"], dark: ["rgb(32, 32, 35)", "rgb(237, 237, 240)"] } as const;

/** A page of words as it must be anywhere: the app's colours and face, no sideways scroll, links that answer. */
async function looksRight(page: Page) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const [paper, text] = COLOURS[scheme];
    await expect(page.locator("html")).toHaveCSS("background-color", paper);
    await expect(page.locator(".page h1")).toHaveCSS("color", text);
  }
  await expect(page.locator(".page h1")).toHaveCSS("font-size", "28px");
  await expect(page.locator(".page h2").first()).toHaveCSS("font-size", "15px");
  await expect(page.locator(".page p").last()).toHaveCSS("font-size", "13px");
  await expect(page.locator(".page .brand-mark")).toBeVisible();
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 700 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
  const link = page.locator(".page a").last();
  await link.scrollIntoViewIfNeeded();
  const before = await link.boundingBox();
  await link.hover();
  await expect(link).toHaveCSS("text-shadow", /0\.3px 0px 0px$/);
  expect(await link.boundingBox()).toEqual(before);
  await link.focus();
  // It scrolls to its end.
  await page.mouse.wheel(0, 20_000);
  await expect.poll(() => page.evaluate(() => Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight)).toBe(true);
}

test.describe("without scripts", () => {
  test.use({ javaScriptEnabled: false, serviceWorkers: "block" });

  test("the page holds the Welcome file's words and links", async ({ page }) => {
    await page.goto("/");
    const main = page.locator("#welcome-words");
    await expect(main).toBeVisible();
    await expect(main).toContainText((await words()).first);
    await expect(main.locator('a[href="/privacy.html"]')).toBeVisible();
    await expect(page.locator(".page-note")).toBeVisible();
    await expect(page.locator("#starting")).toBeHidden();
    await looksRight(page);
  });

  test("the privacy page is a page of its own", async ({ page }) => {
    await page.goto("/privacy.html");
    await expect(page.getByRole("heading", { level: 1, name: "Privacy" })).toBeVisible();
    await expect(page.locator(".page")).toContainText("The use of information received from Google Workspace scopes will adhere to the " +
      "Google User Data Policy, including the Limited Use requirements.");
    await looksRight(page);
  });
});

test("the privacy page is not kept by the worker", async ({ request }) => {
  const worker = await (await request.get("/sw.js")).text();
  expect(worker).toContain('"/welcome.pwproject"');
  expect(worker).not.toContain('"/privacy.html"');
});

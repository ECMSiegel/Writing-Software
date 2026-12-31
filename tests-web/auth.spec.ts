import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { cpSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, type BrowserContext, type Page, test } from "@playwright/test";
import { startFakeGoogle } from "./fakeGoogle";

// The login service (web/server/worker.js) in real browsers, against a stand-in Google on another site.
// Set PW_BROWSER=webkit for the same cases in WebKit.

// A server of its own for each worker of Playwright: it has the stand-in's settings, and /__swap changes its folder.
const AT = Number(process.env.TEST_PARALLEL_INDEX || 0);
const PORT = Number(process.env.PLAYWRIGHT_WEB_PORT || 1430) + 200 + 10 * AT;
const SITE = `http://127.0.0.1:${PORT}`;
const BUILD = path.resolve(process.env.WEB_OUTDIR || "dist-web");
test.use({ baseURL: SITE });

let google: Awaited<ReturnType<typeof startFakeGoogle>>;
let server: ChildProcess;

test.beforeAll(async () => {
  google = await startFakeGoogle();
  server = spawn(process.execPath, ["web/build/serve.mjs"], {
    env: { ...process.env, ...google.env, WEB_OUTDIR: BUILD, PLAYWRIGHT_WEB_PORT: String(PORT) }, stdio: "ignore",
  });
  await expect.poll(() => fetch(`${SITE}/`).then((r) => r.status, () => 0)).toBe(200);
});
test.afterAll(async () => {
  server?.kill();
  await google?.close();
});
test.beforeEach(async () => {
  google.broken = false;
  google.email = "writer@example.com";
  await fetch(`${SITE}/__swap?dir=${encodeURIComponent(BUILD)}`);
});

/** A tab of the app that notes what the sign-in window says. */
async function app(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  await page.goto("/");
  await page.evaluate(() => {
    const said: string[] = ((window as unknown as { said: string[] }).said = []);
    new BroadcastChannel("folio.drive.auth").onmessage = (e) => said.push(e.data.result);
  });
  return page;
}
const said = (page: Page) => page.evaluate(() => (window as unknown as { said: string[] }).said);

/** What the app does when Sign in is pressed: a window, which arrives at Google's page. */
async function signInWindow(page: Page): Promise<Page> {
  const opened = page.waitForEvent("popup");
  await page.evaluate(() => void window.open("/auth/start", "_blank", "width=520,height=640"));
  const popup = await opened;
  await popup.getByRole("button", { name: "Continue" }).waitFor();
  return popup;
}
async function press(popup: Page, name: "Continue" | "Cancel") {
  const closed = popup.waitForEvent("close");
  await popup.getByRole("button", { name }).click();
  await closed;
}
/** As the app asks (contract 1). The browser adds Origin itself. */
const post = (page: Page, to: string) => page.evaluate(async (url) => {
  const r = await fetch(url, { method: "POST", headers: { "X-Writing-Software": "1" } });
  return { status: r.status, body: r.status === 204 ? null : await r.json() };
}, to);

const controlled = (page: Page) => page.waitForFunction(() => !!navigator.serviceWorker.controller);

test("signs in through a window that closes itself, gives tokens, and signs out", async ({ context }) => {
  const page = await app(context);
  const popup = await signInWindow(page);
  expect(new URL(popup.url()).hostname).toBe("localhost");
  await press(popup, "Continue");
  await expect.poll(() => said(page)).toEqual(["ok"]);

  const token = await post(page, "/auth/token");
  expect(token.status).toBe(200);
  expect(token.body.email).toBe("writer@example.com");
  expect(google.access.get(token.body.accessToken)).toBe("writer@example.com");
  expect(token.body.expiresAt).toBeGreaterThan(Date.now() + 3_000_000);

  const cookies = await context.cookies(`${SITE}/auth/token`);
  expect(cookies.map((c) => c.name)).toEqual(["ws_session"]);
  expect(cookies[0]).toMatchObject({ httpOnly: true, sameSite: "Strict", path: "/auth" });
  // No script can read it, and the app's pages are not sent it.
  expect(await page.evaluate(() => document.cookie)).toBe("");
  expect(await context.cookies(`${SITE}/`)).toEqual([]);

  expect((await post(page, "/auth/signout")).status).toBe(204);
  // Only this browser is signed out: Google still knows the permission.
  expect(google.grants.size).toBe(1);
  expect(await context.cookies(`${SITE}/auth/token`)).toEqual([]);
  expect(await post(page, "/auth/token")).toEqual({ status: 401, body: { error: "signed-out" } });
});

test("Cancel, and Drive unticked, are told apart and leave no session", async ({ context }) => {
  const page = await app(context);
  await press(await signInWindow(page), "Cancel");
  await expect.poll(() => said(page)).toEqual(["cancelled"]);
  const popup = await signInWindow(page);
  await popup.getByRole("checkbox").uncheck();
  await press(popup, "Continue");
  await expect.poll(() => said(page)).toEqual(["cancelled", "no-drive"]);
  expect(await context.cookies(`${SITE}/auth/token`)).toEqual([]);
  expect((await post(page, "/auth/token")).status).toBe(401);
});

test("signing out here leaves the writer's other computer signed in", async ({ context, browser }) => {
  const elsewhere = await browser.newContext();
  const here = await app(context);
  const there = await app(elsewhere);
  await press(await signInWindow(here), "Continue");
  await press(await signInWindow(there), "Continue");
  await expect.poll(() => said(there)).toEqual(["ok"]);
  expect((await post(here, "/auth/signout")).status).toBe(204);
  await here.reload();
  expect((await post(here, "/auth/token")).status).toBe(401);
  expect((await post(there, "/auth/token")).status).toBe(200);
  await elsewhere.close();
});

test("two tabs signing in at once both get through", async ({ context }) => {
  const one = await app(context);
  const two = await app(context);
  const first = await signInWindow(one);
  const second = await signInWindow(two);
  await press(second, "Continue");
  await press(first, "Continue");
  // Each tab hears both.
  await expect.poll(() => said(one)).toEqual(["ok", "ok"]);
  await expect.poll(() => said(two)).toEqual(["ok", "ok"]);
  expect((await post(one, "/auth/token")).status).toBe(200);
});

test("another site can neither sign the writer out nor have a token", async ({ context }) => {
  const page = await app(context);
  await press(await signInWindow(page), "Continue");
  const other = await context.newPage();
  await other.goto(`${google.url}/`);
  // With the header the browser asks first, and is told nothing.
  for (const to of ["/auth/token", "/auth/signout"])
    expect(await other.evaluate((url) => fetch(url, { method: "POST", credentials: "include", headers: { "X-Writing-Software": "1" } })
      .then(() => "answered", () => "blocked"), SITE + to)).toBe("blocked");
  // A plain form needs no leave, and is refused.
  const refused = other.waitForResponse(`${SITE}/auth/signout`);
  await other.evaluate((url) => {
    const form = Object.assign(document.createElement("form"), { method: "post", action: url });
    document.body.append(form);
    form.submit();
  }, `${SITE}/auth/signout`);
  expect((await refused).status()).toBe(403);
  expect((await post(page, "/auth/token")).status).toBe(200);
});

test("the service worker leaves /auth/ alone once it is in charge", async ({ context }) => {
  const page = await app(context);
  await controlled(page);
  await press(await signInWindow(page), "Continue");
  await expect.poll(() => said(page)).toEqual(["ok"]);
  expect((await post(page, "/auth/token")).status).toBe(200);

  // Opened by itself, as a page: the service's own page and not the app's.
  const tab = await context.newPage();
  await tab.goto("/");
  await controlled(tab);
  const answer = await tab.goto("/auth/callback");
  expect(answer!.headers()["cache-control"]).toBe("no-store");
  await expect(tab.getByRole("heading")).toHaveText("Sign-in did not work");

  // Nothing of /auth/ is kept: with no network there is no answer at all.
  const kept = await page.evaluate(async () => {
    const names = await caches.keys();
    const all = await Promise.all(names.map(async (name) => (await (await caches.open(name)).keys()).map((r) => new URL(r.url).pathname)));
    return all.flat().filter((p) => p.startsWith("/auth/"));
  });
  expect(kept).toEqual([]);
  await context.setOffline(true);
  expect(await page.evaluate(() => fetch("/auth/done.js").then(() => "answered", () => "no network"))).toBe("no network");
  await context.setOffline(false);
});

for (const [scheme, paper, ink, accent] of [
  ["light", "rgb(255, 255, 255)", "rgb(36, 36, 40)", "rgb(0, 105, 217)"],
  ["dark", "rgb(32, 32, 35)", "rgb(237, 237, 240)", "rgb(100, 168, 255)"],
] as const)
  test(`the window's last page follows the design rules (${scheme})`, async ({ page }) => {
    const complaints: string[] = [];
    page.on("console", (m) => m.type() === "error" && complaints.push(m.text()));
    await page.emulateMedia({ colorScheme: scheme });
    // A tab with a history cannot be closed by a script: the page stays, as when a window will not close.
    await page.goto("/version.json");
    await page.goto("/auth/callback");
    await expect(page.getByRole("heading")).toHaveText("Sign-in did not work");
    await expect(page.getByRole("img", { name: "Writing Software" }).locator("path")).toHaveCount(2);
    const style = await page.evaluate(() => {
      const font = document.createElement("span");
      font.style.fontFamily = "-apple-system, BlinkMacSystemFont, sans-serif";
      document.body.append(font);
      const all = [...document.querySelectorAll("body, body *:not(svg, svg *, script, span)")].map((el) => getComputedStyle(el));
      const h1 = getComputedStyle(document.querySelector("h1")!);
      return {
        paper: getComputedStyle(document.body).backgroundColor,
        inks: [...new Set(all.map((s) => s.color))],
        fonts: [...new Set(all.map((s) => s.fontFamily))], wanted: getComputedStyle(font).fontFamily,
        round: all.filter((s) => s.borderRadius !== "0px" || s.boxShadow !== "none").length,
        title: [h1.fontSize, h1.fontWeight], body: getComputedStyle(document.body).fontSize,
        logo: document.querySelector("svg")!.getBoundingClientRect().toJSON() as { x: number; width: number; height: number },
        left: document.querySelector("h1")!.getBoundingClientRect().x,
      };
    });
    expect(style.paper).toBe(paper);
    expect(style.inks).toEqual([ink]);
    expect(style.fonts).toEqual([style.wanted]);
    expect(style.round).toBe(0);
    expect(style.title).toEqual(["15px", "600"]);
    expect(style.body).toBe("13px");
    expect(style.logo.height).toBeCloseTo(24, 0);
    expect(style.logo.width).toBeCloseTo(31.5, 0);
    expect(style.logo.x).toBeCloseTo(style.left, 0);

    // The one hover and focus rule: a 0.3 px copy in the text colour, and nothing moves.
    const link = page.getByRole("link", { name: "Open Writing Software" });
    const rest = await link.boundingBox();
    await expect(link).toHaveCSS("text-shadow", "none");
    await link.hover();
    await expect(link).toHaveCSS("text-shadow", `${ink} 0.3px 0px 0px`);
    expect(await link.boundingBox()).toEqual(rest);
    await page.mouse.move(0, 0);
    await page.keyboard.press(process.env.PW_BROWSER === "webkit" ? "Alt+Tab" : "Tab");
    await expect(link).toBeFocused();
    await expect(link).toHaveCSS("outline-style", "solid");
    await expect(link).toHaveCSS("outline-width", "2px");
    await expect(link).toHaveCSS("outline-color", accent);
    expect(complaints).toEqual([]);
    await link.click();
    await expect(page).toHaveURL(`${SITE}/`);
  });

test("a page of the build opens from the kept copy, though the host sends .html addresses on", async ({ context }, testInfo) => {
  test.setTimeout(150_000);
  // The same build with one page more, as privacy.html will be.
  const dir = path.join(testInfo.project.outputDir, `pages-${AT}`);
  rmSync(dir, { recursive: true, force: true });
  cpSync(BUILD, dir, { recursive: true });
  writeFileSync(path.join(dir, "extra.html"), '<!doctype html><meta charset="utf-8"><title>Extra</title><h1>A page of its own</h1>');
  execFileSync(process.execPath, ["web/build/finish.mjs"], { env: { ...process.env, WEB_OUTDIR: dir }, stdio: "pipe" });
  await fetch(`${SITE}/__swap?dir=${encodeURIComponent(dir)}`);
  expect((await fetch(`${SITE}/extra.html`, { redirect: "manual" })).status).toBe(307);

  const page = await app(context);
  await controlled(page);
  await context.setOffline(true);
  await page.goto("/extra.html");
  await expect(page.getByRole("heading")).toHaveText("A page of its own");
  await context.setOffline(false);
});

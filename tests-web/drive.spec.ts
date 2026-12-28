import { readFileSync } from "node:fs";
import { type Browser, type BrowserContext, expect, type Page, test } from "@playwright/test";
import { build } from "vite";
import type { driveStore } from "../src/drive/driveStore";
import { create } from "../tests/pages-helpers";
import { answers, editor, projects, saved, type } from "./carry-pages";
import { openDoor } from "./door";
import { type FakeDrive, fakeDrive, tokenFor } from "./fakeDrive";

// Projects kept in the writer's Drive (src/drive), through the built app, against a stand-in Google: the login service
// and Drive are answered by the test. Set PW_BROWSER=webkit for the same cases in WebKit.

const EMAIL = "writer@example.com";

// The host's `connect-src` gains Google's address with the login service's card; until then the page may not ask.
const bypassCSP = !readFileSync("web/public/_headers", "utf8").includes("https://www.googleapis.com");

type Stand = { drive: FakeDrive; asked: string[]; hold: ((request: { method: string; url: string }) => boolean) | null };
const stand = (): Stand => ({ drive: fakeDrive(), asked: [], hold: null });

/** Pages left open pile up, and WebKit then stops drawing the one in use. */
test.afterEach(async ({ browser }) => {
  for (const context of browser.contexts()) await context.close();
});

async function computer(browser: Browser, baseURL: string | undefined, google: Stand): Promise<BrowserContext> {
  const context = await browser.newContext({ baseURL, bypassCSP, serviceWorkers: "block", acceptDownloads: true });
  await context.route("**/auth/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    google.asked.push(path);
    if (path === "/auth/token")
      return route.fulfill({ json: { accessToken: tokenFor(EMAIL), expiresAt: Date.now() + 3_600_000, email: EMAIL } });
    if (path === "/auth/start")
      return route.fulfill({
        contentType: "text/html",
        body: '<!doctype html><title>in</title><script>new BroadcastChannel("folio.drive.auth").postMessage({result:"ok"});window.close()</script>',
      });
    return route.fulfill({ status: 204 });
  });
  await context.route("https://www.googleapis.com/**", async (route) => {
    const request = route.request();
    const cors = { "access-control-allow-origin": "*", "access-control-expose-headers": "location" };
    if (request.method() === "OPTIONS")
      return route.fulfill({
        status: 204,
        headers: { ...cors, "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,PUT,PATCH" },
      });
    google.asked.push(`${request.method()} ${new URL(request.url()).pathname}`);
    const answer = google.drive.handle({
      method: request.method(),
      url: request.url(),
      headers: request.headers(),
      body: request.postDataBuffer(),
    });
    // Drive has it, and the page never hears.
    if (google.hold?.({ method: request.method(), url: request.url() })) return;
    await route.fulfill({
      status: answer.status,
      headers: { ...answer.headers, ...cors },
      body: typeof answer.body === "string" ? answer.body : Buffer.from(answer.body),
    }).catch(() => {});
  });
  // Loaded once while it holds nothing: "What's new" is then never shown over what comes later.
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Start new project" })).toBeVisible();
  await page.close();
  return context;
}

/** A page of the app, signed in as far as the app itself remembers it. */
async function signedIn(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  await page.goto("/");
  await page.evaluate((email) => localStorage.setItem("folio.drive.account", email), EMAIL);
  await page.reload();
  await expect(page.getByRole("button", { name: "Start new project" })).toBeVisible();
  return page;
}

/** What a page does when it goes out of sight: the app saves, and what waits for Drive goes at once. */
const hide = (page: Page) =>
  page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
  });

const projectFiles = (google: Stand) => google.drive.projects(EMAIL);
/** The writing of each project file's head. */
async function inDrive(page: Page, google: Stand): Promise<string[]> {
  const heads = projectFiles(google).map((f) => Array.from(google.drive.head(f).data));
  const reader = await page.context().newPage();
  await openDoor(reader);
  const texts = await reader.evaluate(
    async (all) => Promise.all(all.map(async (data) =>
      (await window.door.unpackCarryFile(new Uint8Array(data))).project.entries[0].text)),
    heads,
  );
  await reader.close();
  return texts;
}
const sent = (google: Stand, texts: string[], page: Page) =>
  expect.poll(async () => (await inDrive(page, google)).sort(), { timeout: 30_000 }).toEqual(texts);

// ---- the store the interface will read, in an empty page of the site: there is no interface yet ----

declare global {
  interface Window {
    drive: typeof driveStore;
  }
}
let script: Promise<string> | null = null;
async function bundle(): Promise<string> {
  const ENTRY = "virtual:drive-door";
  const built = await build({
    configFile: false,
    publicDir: false,
    logLevel: "error",
    define: { "import.meta.env.VITE_FOLIO_HOME": JSON.stringify("web") },
    plugins: [{
      name: "drive-door",
      resolveId: (id) => (id === ENTRY ? "\0" + ENTRY : null),
      load: (id) => (id === "\0" + ENTRY
        ? 'import { driveStore } from "/src/drive/driveStore.ts"; window.drive = driveStore;'
        : null),
    }],
    build: { write: false, minify: false, rollupOptions: { input: ENTRY, output: { format: "iife", inlineDynamicImports: true } } },
  });
  const { output } = (Array.isArray(built) ? built[0] : built) as { output: { type: string; code?: string }[] };
  return output.find((file) => file.type === "chunk")!.code!;
}
async function storePage(context: BrowserContext): Promise<Page> {
  const code = await (script ??= bundle());
  const page = await context.newPage();
  await page.route("**/__drive", (route) => route.fulfill({
    contentType: "text/html",
    body: '<!doctype html><meta charset="utf-8"><title>drive</title><button onclick="window.drive.signIn()">Sign in</button><script src="/__drive.js"></script>',
  }));
  await page.route("**/__drive.js", (route) => route.fulfill({ contentType: "text/javascript", body: code }));
  await page.goto("/__drive");
  await page.waitForFunction(() => !!window.drive);
  return page;
}

/** Brings every project that only Drive has into this computer's browser. */
async function bringAll(context: BrowserContext): Promise<void> {
  const page = await storePage(context);
  await page.evaluate(async (email) => {
    localStorage.setItem("folio.drive.account", email);
    await window.drive.start();
    for (let i = 0; i < 100 && !window.drive.snapshot().elsewhere.length; i++) await new Promise((r) => setTimeout(r, 50));
    for (const { fileId } of window.drive.snapshot().elsewhere) await window.drive.openFromDrive(fileId);
  }, EMAIL);
  await page.close();
}

const openProject = (page: Page, title: RegExp) => page.locator("[data-key]", { hasText: title }).first().click();

test("nothing is asked of Google, or of the login service, until the writer signs in", async ({ browser, baseURL }) => {
  const google = stand();
  const a = await computer(browser, baseURL, google);
  const page = await a.newPage();
  await create(page, "Tides");
  await type(page, "Words.");
  await hide(page);
  await page.reload();
  await page.waitForTimeout(1_000);
  expect(google.asked).toEqual([]);
});

test("the sign-in window opens at the press and the store is on once it answers", async ({ browser, baseURL }) => {
  const google = stand();
  const context = await computer(browser, baseURL, google);
  const page = await storePage(context);
  const popup = page.waitForEvent("popup");
  await page.getByRole("button", { name: "Sign in" }).click();
  await popup;
  await expect.poll(() => page.evaluate(() => window.drive.snapshot())).toMatchObject({ phase: "on", account: { email: EMAIL } });
  await page.evaluate(() => window.drive.signOut());
  expect(await page.evaluate(() => window.drive.snapshot().phase)).toBe("off");
  expect(google.asked).toContain("/auth/signout");
});

test("writing goes to Drive by itself, and to a second computer and back with no second project", async ({ browser, baseURL }) => {
  const google = stand();
  const first = await computer(browser, baseURL, google);
  const a = await signedIn(first);
  await create(a, "Tides");
  await type(a, "One.");
  // No press and no hiding: about twenty seconds after the last save.
  await sent(google, ["One."], a);
  expect(projectFiles(google).map((f) => f.name)).toEqual(["Tides.pwproject"]);

  const second = await computer(browser, baseURL, google);
  await bringAll(second);
  const b = await signedIn(second);
  await openProject(b, /^Tides/);
  await expect(editor(b)).toHaveText("One.");
  await type(b, " Two.");
  await hide(b);
  await sent(google, ["One. Two."], a);

  // A still holds "One."; the newer writing comes before the project is shown.
  await a.reload();
  await openProject(a, /^Tides/);
  await expect(editor(a)).toHaveText("One. Two.");
  await a.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await expect(a.locator(".versions")).toContainText("Before replacing with a carried copy");
  // Launched again, it is on the Projects page: still one row.
  await a.reload();
  await expect(a.locator("[data-key]", { hasText: /^Tides/ })).toHaveCount(1);
  expect(projectFiles(google)).toHaveLength(1);

  // And back once more, after A has written on what it was given.
  await openProject(a, /^Tides/);
  await type(a, " Three.");
  await hide(a);
  await sent(google, ["One. Two. Three."], a);
  await b.reload();
  await openProject(b, /^Tides/);
  await expect(editor(b)).toHaveText("One. Two. Three.");
});

test("written on both computers: both are kept, here and in Drive", async ({ browser, baseURL }) => {
  const google = stand();
  const first = await computer(browser, baseURL, google);
  const a = await signedIn(first);
  await create(a, "Tides");
  await type(a, "Start.");
  await hide(a);
  await sent(google, ["Start."], a);
  const second = await computer(browser, baseURL, google);
  await bringAll(second);
  const b = await signedIn(second);
  await openProject(b, /^Tides/);
  await type(a, " Mine.");
  await hide(a);
  await sent(google, ["Start. Mine."], a);
  await type(b, " Theirs.");
  await hide(b);
  await sent(google, ["Start. Mine.", "Start. Theirs."], a);
  await expect(editor(b)).toHaveText("Start. Theirs.");
  await projects(b);
  await openProject(b, /^Tides copy/);
  await expect(editor(b)).toHaveText("Start. Mine.");
});

test("a tab closed in the middle of the first upload leaves one file, and the next tab finishes it", async ({ browser, baseURL }) => {
  const google = stand();
  const context = await computer(browser, baseURL, google);
  const a = await signedIn(context);
  await create(a, "Tides");
  await type(a, "Words.");
  google.hold = ({ method }) => method === "PUT";
  await hide(a);
  await expect.poll(() => projectFiles(google).length, { timeout: 30_000 }).toBe(1);
  await a.close();
  google.hold = null;
  const b = await context.newPage();
  await b.goto("/");
  await openProject(b, /^Tides/);
  await type(b, " More.");
  await hide(b);
  await sent(google, ["Words. More."], b);
  expect(projectFiles(google)).toHaveLength(1);
  await projects(b);
  await expect(b.locator("[data-key]", { hasText: /^Tides/ })).toHaveCount(1);
});

test("a change that was not sent before a reload is sent after it", async ({ browser, baseURL }) => {
  const google = stand();
  const context = await computer(browser, baseURL, google);
  const a = await signedIn(context);
  await create(a, "Tides");
  await type(a, "Words.");
  await saved(a);
  await a.reload();
  await sent(google, ["Words."], a);
});

test("what Drive holds is not called the only copy, and Remove everything ends the login", async ({ browser, baseURL }) => {
  const google = stand();
  const context = await computer(browser, baseURL, google);
  const a = await signedIn(context);
  await create(a, "Tides");
  await type(a, "Words.");
  await hide(a);
  await sent(google, ["Words."], a);
  await answers(a, { used: 10, persisted: false });
  await a.evaluate(() => sessionStorage.clear());
  await a.reload();
  const words = a.locator(".notice > span");
  await expect(words).toHaveText("This browser has not promised to keep your writing.");

  await a.getByRole("button", { name: "Settings" }).first().click();
  await a.getByRole("tab", { name: "Storage" }).click();
  await a.getByRole("button", { name: /Remove everything/ }).first().click();
  await a.getByRole("button", { name: "Remove everything", exact: true }).click();
  await expect.poll(() => google.asked.includes("/auth/signout")).toBe(true);
  // The files in Drive are not touched.
  expect(projectFiles(google)).toHaveLength(1);
});

test("a project with a 25 MB PDF goes up and comes to a second computer whole", async ({ browser, baseURL }) => {
  const google = stand();
  const first = await computer(browser, baseURL, google);
  const door = await first.newPage();
  await openDoor(door);
  await door.evaluate(async (email) => {
    const { webHome, newProject, createPendingPdf } = window.door;
    const bytes = new Uint8Array(25 * 1024 * 1024);
    bytes.set(new TextEncoder().encode("%PDF-1.4 "));
    const pdf = await createPendingPdf(bytes);
    const project = newProject("Big / 🌊");
    project.research!.pdfs = [{ id: "p", name: "big.pdf", assetId: pdf.id, byteLength: bytes.length }];
    await webHome.createProject(project, [pdf]);
    localStorage.setItem("folio.drive.account", email);
  }, EMAIL);
  await door.goto("/");
  await expect.poll(() => projectFiles(google).map((f) => f.name), { timeout: 45_000 }).toEqual(["Big / 🌊.pwproject"]);
  const second = await computer(browser, baseURL, google);
  await bringAll(second);
  const reader = await second.newPage();
  await openDoor(reader);
  const size = await reader.evaluate(async () => {
    const { webHome } = window.door;
    const [{ id }] = (await webHome.list()).projects;
    const project = (await webHome.loadRaw(id))!;
    return (await webHome.readAsset(id, project.research!.pdfs![0].assetId))!.bytes.length;
  });
  expect(size).toBe(25 * 1024 * 1024);
});

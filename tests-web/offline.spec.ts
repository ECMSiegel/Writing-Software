import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, type BrowserContext, type Page, test } from "@playwright/test";
import { answers } from "./carry-pages";
import { add, breakSaving, mend, stored, type } from "./db-pages";

// O13: the browser version opens with no network, and offers a new version without losing a letter.
// `/__swap` changes the folder of a whole server, so this file has a server of its own.
// Set PW_BROWSER=webkit for the same cases in WebKit.

// One for each worker of Playwright, for a run that repeats the file.
const AT = Number(process.env.TEST_PARALLEL_INDEX || 0);
const PORT = Number(process.env.PLAYWRIGHT_WEB_PORT || 1430) + 100 + 10 * AT;
const ONE = path.resolve(process.env.WEB_OUTDIR || "dist-web");
test.use({ baseURL: `http://127.0.0.1:${PORT}` });

const GATE = "Writing Software is open in another tab";
const READY = "A new version is ready.";
const NOT_STARTED = "The update waits: The update did not start. Try again.";

// The builds ---------------------------------------------------------------------------------------------------------

let folder = "";
let TWO = "";
let server: ChildProcess;

const node = (args: string[], env: Record<string, string> = {}) =>
  execFileSync(process.execPath, args, { env: { ...process.env, NODE_ENV: "production", ...env }, stdio: "pipe" });
/** Gives a build folder its worker, with a name of its own. */
const finish = (dir: string, env: Record<string, string> = {}) => node(["web/build/finish.mjs"], { WEB_OUTDIR: dir, ...env });
/** A copy of a build with something wrong in it. */
function doctored(name: string, from: string, wrong: (dir: string) => void): string {
  const dir = path.join(folder, name);
  cpSync(from, dir, { recursive: true });
  wrong(dir);
  return dir;
}
/** The same with its worker changed, and named as a build of its own. */
const worker = (name: string, from: string, old: string, next: string) => doctored(name, from, (dir) => {
  finish(dir);
  const file = path.join(dir, "sw.js");
  const text = readFileSync(file, "utf8");
  expect(text).toContain(old);
  writeFileSync(file, text.replace(old, () => next));
});
const TAKES_OVER = 'if (event.data === "SKIP_WAITING") self.skipWaiting();';
/** A part that only a PDF export asks for. */
const pdfPart = (dir: string, assets: string) =>
  path.join(assets, readdirSync(path.join(dir, assets)).find((name) => /^fontkit.*\.js$/.test(name))!);

test.beforeAll(async ({}, testInfo) => {
  test.setTimeout(240_000);
  folder = path.join(testInfo.project.outputDir, `builds-${AT}`);
  TWO = path.join(folder, "two");
  // The new version: the same app with every file under another name, as after a real change.
  if (!existsSync(path.join(TWO, "sw.js"))) {
    node(["node_modules/vite/bin/vite.js", "build", "--mode", "web", "--assetsDir", "assets/two"], { WEB_OUTDIR: TWO });
    finish(TWO);
  }
  server = spawn(process.execPath, ["web/build/serve.mjs"], {
    env: { ...process.env, WEB_OUTDIR: ONE, PLAYWRIGHT_WEB_PORT: String(PORT) }, stdio: "ignore",
  });
  await expect.poll(() => fetch(`http://127.0.0.1:${PORT}/`).then((r) => r.status, () => 0)).toBe(200);
});
test.afterAll(() => void server?.kill());
test.beforeEach(() => swap(ONE));
// The notice of a first project (warnings.spec.ts) would stand in front of the ones read here.
test.beforeEach(({ page }) => page.addInitScript(() => sessionStorage.setItem("folio.web.warned", "1")));

async function swap(dir: string) {
  expect((await fetch(`http://127.0.0.1:${PORT}/__swap?dir=${encodeURIComponent(dir)}`)).status).toBe(200);
}

// The page -----------------------------------------------------------------------------------------------------------

const main = (page: Page) => page.locator("main.library");
const isGate = (page: Page) => expect(main(page)).toHaveAttribute("aria-label", GATE);
const isProjects = (page: Page) => expect(main(page)).toHaveAttribute("aria-label", "Projects");
const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor" }).first();
const row = (page: Page, title: string) => page.locator("[data-key]", { hasText: title }).first();
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const notice = (page: Page) => page.locator(".notice > span");
/** Which build this page runs. */
const version = (page: Page) => page.evaluate(() =>
  document.querySelector<HTMLScriptElement>('script[type="module"]')!.src.includes("/assets/two/") ? 2 : 1);

async function create(page: Page, title: string, words: string) {
  await button(page, "Start new project").click();
  await button(page, "Blank").click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await add(page, words);
}
/** A first visit with a project open in it, and its worker in charge. */
async function first(page: Page) {
  await page.goto("/");
  await create(page, "Tides", "alpha");
  await inCharge(page);
}
const inCharge = (page: Page) => page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 30_000 });
async function open(page: Page) {
  await row(page, "Tides").click();
  await expect(editor(page)).toBeVisible();
}
/** The server has a new build, and the writer comes back to the tab: the browser looks for it and finds it. */
async function offered(page: Page, dir = TWO) {
  await swap(dir);
  await page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));
  await expect(notice(page)).toHaveText(READY, { timeout: 30_000 });
}
const press = (page: Page) => button(page, "Update now").click();
/** The page has gone over to the new build, and holds exactly these words. */
async function updated(page: Page, words: string) {
  await expect.poll(() => version(page).catch(() => 0), { timeout: 30_000 }).toBe(2);
  await isProjects(page);
  // Before the project is opened, which would bring back what only the recovery journal holds.
  expect(await stored(page)).toBe(words);
  await open(page);
  await expect(editor(page)).toHaveText(words);
}
async function exportPdf(page: Page) {
  await page.locator(".topbar").getByRole("button", { name: "Export", exact: true }).click();
  const downloaded = page.waitForEvent("download", { timeout: 30_000 });
  await page.getByRole("menuitem", { name: "PDF", exact: true }).click();
  const file = readFileSync((await (await downloaded).path())!);
  expect(file.subarray(0, 5).toString()).toBe("%PDF-");
  expect(file.length).toBeGreaterThan(1000);
}
/** From now on every write to the database stays open, not yet kept, until window.letGo() is called. */
const holdWrites = (page: Page) => page.evaluate(() => {
  const w = window as unknown as { letGo(): void };
  const real = IDBDatabase.prototype.transaction;
  let open = true;
  w.letGo = () => (open = false);
  IDBDatabase.prototype.transaction = function (this: IDBDatabase, ...args: Parameters<typeof real>) {
    const t = real.apply(this, args);
    if (args[1] !== "readwrite") return t;
    const store = t.objectStore(t.objectStoreNames[0]);
    const hold = () => { if (open) store.count().onsuccess = hold; };
    hold();
    return t;
  };
});
const letGo = (page: Page) => page.evaluate(() => (window as unknown as { letGo(): void }).letGo());
/** Marks the document this page shows; `same` says whether it still shows that one. */
const mark = (page: Page) => page.evaluate(() => void ((window as unknown as { same: boolean }).same = true));
const same = (page: Page) => page.evaluate(() => (window as unknown as { same?: boolean }).same === true);
const copies = (page: Page) => page.evaluate(async () => (await caches.keys()).filter((name) => name.startsWith("ws-")));
const registered = (page: Page) => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()));

// No network ---------------------------------------------------------------------------------------------------------

test("with no network the app opens, shows the writing and makes a PDF", async ({ page, context }) => {
  await first(page);
  await expect(page.locator(".notice", { hasText: READY })).toHaveCount(0);
  await context.setOffline(true);
  await page.reload();
  await isProjects(page);
  await open(page);
  await expect(editor(page)).toHaveText("alpha");
  await exportPdf(page);
  await add(page, " beta");
  // A part that cannot be had now: a reload would not help.
  await expect(page.locator(".notice")).toHaveCount(0, { timeout: 30_000 });
  await page.evaluate(() => void window.dispatchEvent(new Event("vite:preloadError")));
  await expect(page.locator(".notice", { hasText: "Reload" })).toHaveCount(0);
});

test("a first visit is not told of a new version", async ({ page }) => {
  // As WebKit has it now and then: the first worker is in charge before the page hears that it is installed.
  await page.addInitScript(() => {
    const { get } = Object.getOwnPropertyDescriptor(ServiceWorkerContainer.prototype, "controller")!;
    const register = ServiceWorkerContainer.prototype.register;
    let heard = false;
    ServiceWorkerContainer.prototype.register = async function (...args) {
      const found = await register.apply(this, args);
      found.installing?.addEventListener("statechange", () => (heard = true));
      return found;
    };
    Object.defineProperty(ServiceWorkerContainer.prototype, "controller", {
      get() { return get!.call(this) ?? (heard ? {} : null); },
    });
  });
  await page.goto("/");
  await inCharge(page);
  await expect.poll(() => copies(page)).toHaveLength(1);
  await page.waitForTimeout(500);
  await expect(page.locator(".notice", { hasText: READY })).toHaveCount(0);
});

test("with no network Use it here still moves the project, there and back", async ({ page: a, context }) => {
  await first(a);
  const b = await context.newPage();
  await b.goto("/");
  await isGate(b);
  await context.setOffline(true);
  await type(a, " beta");
  await button(b, "Use it here").click();
  await isProjects(b);
  await isGate(a);
  // The first tab is a live gate page again, not a dead one that still holds the lock.
  await expect(a.locator("#root")).not.toHaveAttribute("inert");
  await open(b);
  await add(b, " gamma");
  await button(a, "Use it here").click();
  await isProjects(a);
  await isGate(b);
  await open(a);
  await expect(editor(a)).toHaveText("alpha beta gamma");
});

// A copy of the app that cannot be made whole ------------------------------------------------------------------------

const noCopy: [string, (dir: string) => string][] = [
  ["a file of the list is missing", (name) => doctored(name, ONE, (dir) => rmSync(path.join(dir, pdfPart(dir, "assets"))))],
  ["the server answers a missing file with the page", (name) => doctored(name, ONE, (dir) => {
    const lost = pdfPart(dir, "assets");
    cpSync(path.join(dir, "index.html"), path.join(dir, lost));
    writeFileSync(path.join(dir, "_headers"), `${readFileSync(path.join(dir, "_headers"), "utf8")}\n/${lost}\n  Content-Type: text/html; charset=utf-8\n`);
  })],
  ["the disk is full", (name) => worker(name, ONE, "await cache.addAll(",
    'await cache.add("/"); throw new DOMException("The quota has been exceeded.", "QuotaExceededError"); await cache.addAll(')],
];
for (const [why, build] of noCopy) {
  test(`${why}: the app works from the network, and nothing half made is kept`, async ({ page }, testInfo) => {
    const broken = build(`none-${testInfo.workerIndex}-${why.replaceAll(" ", "-")}`);
    await swap(broken);
    await page.addInitScript(() => {
      const register = ServiceWorkerContainer.prototype.register;
      ServiceWorkerContainer.prototype.register = async function (...args) {
        const found = await register.apply(this, args);
        const next = found.installing;
        const w = window as unknown as { gaveUp?: boolean };
        next?.addEventListener("statechange", () => { if (next.state === "redundant") w.gaveUp = true; });
        return found;
      };
    });
    await page.goto("/");
    await create(page, "Tides", "alpha");
    const gaveUp = () => page.waitForFunction(() => (window as unknown as { gaveUp?: boolean }).gaveUp, null, { timeout: 30_000 });
    await gaveUp();
    expect(await copies(page)).toEqual([]);
    await expect(notice(page)).toHaveText("This browser could not keep the app for use with no network.");
    await page.reload();
    await isProjects(page);
    await open(page);
    await expect(editor(page)).toHaveText("alpha");
    // Once the server is whole again, so is the copy: at the next load after a try that is still running has ended.
    await gaveUp();
    await swap(ONE);
    await page.reload();
    await inCharge(page);
    await open(page);
    await exportPdf(page);
  });
}

/** The browser looks for a new version and tries to keep it: how that try ended. */
const tried = (page: Page) => page.evaluate(async () => {
  const found = (await navigator.serviceWorker.getRegistration())!;
  const ended = new Promise<string>((resolve) => found.addEventListener("updatefound", () => {
    const next = found.installing!;
    next.addEventListener("statechange", () => resolve(next.state), { once: true });
  }, { once: true }));
  document.dispatchEvent(new Event("visibilitychange"));
  return ended;
});
/** With no network the page loads, and the old version makes a PDF. */
async function worksOffline(page: Page, context: BrowserContext) {
  await context.setOffline(true);
  await page.reload();
  await isProjects(page);
  await open(page);
  await exportPdf(page);
}

const notWhole: [string, (dir: string) => void][] = [
  // Its worker and files are there, but the page is still the old version's: kept, it would ask for files that are gone.
  ["its page is another version's", (dir) => cpSync(path.join(ONE, "index.html"), path.join(dir, "index.html"))],
  ["only half of a file is there", (dir) => {
    const file = path.join(dir, pdfPart(dir, "assets/two"));
    writeFileSync(file, readFileSync(file).subarray(0, 1000));
  }],
];
for (const [why, wrong] of notWhole) {
  test(`a new version that cannot be kept (${why}) leaves the old one whole, and is not offered`, async ({ page, context }, testInfo) => {
    await first(page);
    const kept = await copies(page);
    await swap(doctored(`half-${testInfo.workerIndex}-${why.replaceAll(/\W/g, "-")}`, TWO, wrong));
    expect(await tried(page)).toBe("redundant");
    await expect(notice(page)).toHaveText("A newer version could not be kept in this browser, so you stay on the one you have.");
    await button(page, "Dismiss notification").click();
    // Once is enough, however often it is tried.
    expect(await tried(page)).toBe("redundant");
    await page.waitForTimeout(500);
    await expect(notice(page)).toHaveCount(0);
    expect(await copies(page)).toEqual(kept);
    await worksOffline(page, context);
  });
}

test("going back to the version in use while a newer one waits does not cost its copy", async ({ page, context }, testInfo) => {
  await first(page);
  const [kept] = await copies(page);
  await offered(page);
  // The very build this page runs, put up again, with a download that fails.
  await swap(doctored(`back-${testInfo.workerIndex}`, ONE, (dir) => rmSync(path.join(dir, pdfPart(dir, "assets")))));
  await tried(page);
  await page.waitForTimeout(500);
  expect(await copies(page)).toContain(kept);
  await worksOffline(page, context);
});

test("a version that was still being copied when another took over is copied again", async ({ page, context }, testInfo) => {
  await first(page);
  await offered(page);
  const third = worker(`third-${testInfo.workerIndex}`, TWO, "await cache.addAll(",
    'await new Promise((go) => { new BroadcastChannel("let-go").onmessage = go; }); await cache.addAll(');
  await swap(third);
  const name = /"ws-" \+ "(.*?)"/.exec(readFileSync(path.join(third, "sw.js"), "utf8"))![1];
  const installing = () => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())!.installing);
  await page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));
  await expect.poll(() => copies(page)).toHaveLength(3);
  await press(page);
  await updated(page, "alpha");
  // Taking over removes every other copy, the unfinished one too.
  await expect.poll(async () => { await page.evaluate(() => new BroadcastChannel("let-go").postMessage("")); return installing(); }).toBe(false);
  await page.reload();
  await expect.poll(async () => { await page.evaluate(() => new BroadcastChannel("let-go").postMessage("")); return copies(page); }, { timeout: 30_000 })
    .toContain(`ws-${name}`);
  await expect(notice(page)).toHaveText(READY, { timeout: 30_000 });
  await press(page);
  await expect.poll(() => copies(page).catch(() => [])).toEqual([`ws-${name}`]);
  await isProjects(page);
  await worksOffline(page, context);
});

test("a copy that was still being made when the browser was closed is made anew", async ({ playwright, browserName }, testInfo) => {
  await swap(worker(`stuck-${testInfo.workerIndex}`, ONE, "await cache.addAll(", 'await cache.add("/"); await new Promise(() => {}); await cache.addAll('));
  // The one test that closes a browser and opens it again over the same profile.
  const start = async () => {
    const context = await playwright[browserName].launchPersistentContext(testInfo.outputPath("profile"), { baseURL: `http://127.0.0.1:${PORT}` });
    // The config's "welcomed already" (playwright.web.config.ts) does not reach a browser started here.
    await context.addInitScript(() => localStorage.setItem("folio.web.welcomed", ""));
    return context;
  };
  let context = await start();
  let page = await context.newPage();
  await page.goto("/");
  await create(page, "Tides", "alpha");
  await expect.poll(() => copies(page)).toHaveLength(1);
  const [half] = await copies(page);
  await context.close();
  await swap(ONE);
  context = await start();
  page = await context.newPage();
  await page.goto("/");
  await isProjects(page);
  await inCharge(page);
  await expect.poll(() => copies(page)).toHaveLength(1);
  expect(await copies(page)).not.toContain(half);
  await context.setOffline(true);
  await page.reload();
  await open(page);
  await expect(editor(page)).toHaveText("alpha");
  await exportPdf(page);
  await context.close();
});

test("a build made to switch the worker off takes it and its copies away for good", async ({ page }, testInfo) => {
  const off = doctored(`off-${testInfo.workerIndex}`, TWO, (dir) => void finish(dir, { SW_KILL: "1" }));
  await first(page);
  expect(await copies(page)).toHaveLength(1);
  await type(page, " beta");
  await mark(page);
  await offered(page, off);
  // It takes over by itself, and still reloads nothing.
  expect(await same(page)).toBe(true);
  await press(page);
  await updated(page, "alpha beta");
  await expect.poll(async () => [await registered(page), await copies(page)]).toEqual([false, []]);
  await page.reload();
  await isProjects(page);
  await page.waitForTimeout(1500);
  expect([await registered(page), await copies(page)]).toEqual([false, []]);
  expect(await page.evaluate(() => navigator.serviceWorker.controller)).toBe(null);
  await expect(page.locator(".notice", { hasText: READY })).toHaveCount(0);
});

// A new version ------------------------------------------------------------------------------------------------------

test("while a new version waits the open page keeps all its files, and Update now goes over to it", async ({ page, context }) => {
  // Never reloaded since the first visit, and nothing exported yet: the PDF part is asked for only now.
  await first(page);
  await offered(page);
  await context.setOffline(true);
  await exportPdf(page);
  await context.setOffline(false);
  await page.reload();
  await expect(notice(page)).toHaveText(READY);
  expect(await version(page)).toBe(1);
  await open(page);
  await add(page, " beta");
  await type(page, " gamma");
  await press(page);
  await updated(page, "alpha beta gamma");
  expect(await copies(page)).toHaveLength(1);
  await context.setOffline(true);
  await page.reload();
  expect(await version(page)).toBe(2);
  await open(page);
  await exportPdf(page);
});

test("an update pressed in the middle of typing keeps every letter typed before the press, once", async ({ page }) => {
  await first(page);
  await page.evaluate(() => addEventListener("click", (e) => {
    if ((e.target as Element).textContent === "Update now")
      sessionStorage.setItem("atPress", document.querySelector(".ProseMirror")!.textContent!);
  }, true));
  await type(page, " ");
  let going = true;
  const typing = (async () => {
    for (let n = 0; going; n++) await page.keyboard.type(`w${n}.`, { delay: 5 }).catch(() => {});
  })();
  await offered(page);
  await press(page);
  await expect.poll(() => version(page).catch(() => 0), { timeout: 30_000 }).toBe(2);
  going = false;
  await typing;
  const words = await page.evaluate(() => sessionStorage.getItem("atPress")!);
  expect(words).toMatch(/^alpha w0\.w1\.w2\./);
  await isProjects(page);
  // In WebKit the letters of the first moment after the press are kept too.
  const kept = await stored(page);
  expect(kept.slice(0, words.length)).toBe(words);
  expect("alpha " + Array.from({ length: 999 }, (_, n) => `w${n}.`).join("")).toContain(kept);
  await updated(page, kept);
});

test("a letter that shows but is not in the document yet when Update now is pressed is kept", async ({ page }) => {
  await first(page);
  await offered(page);
  await type(page, "");
  await page.evaluate(() => {
    document.execCommand("insertText", false, " beta");
    [...document.querySelectorAll("button")].find((b) => b.textContent === "Update now")!.click();
  });
  await updated(page, "alpha beta");
});

test("a save that fails stops the update: the page stays, says why, and can go on", async ({ page }) => {
  await first(page);
  await offered(page);
  await mark(page);
  await breakSaving(page, { store: true, journal: true });
  await type(page, " beta");
  await press(page);
  await expect(notice(page)).toHaveText(/^The update waits: Your writing in “Tides” could not be saved: /);
  await type(page, " gamma");
  await expect(editor(page)).toHaveText("alpha beta gamma");
  expect([await version(page), await same(page)]).toEqual([1, true]);
  await mend(page);
  await press(page);
  await updated(page, "alpha beta gamma");
});

test("a full recovery journal does not make a save look done that is not", async ({ page }) => {
  await first(page);
  await offered(page);
  await mark(page);
  await breakSaving(page, { store: false, journal: true });
  await holdWrites(page);
  await type(page, " beta");
  await press(page);
  await page.waitForTimeout(2000);
  expect(await same(page)).toBe(true);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("folio.recovery")))).toEqual([]);
  await letGo(page);
  await updated(page, "alpha beta");
});

test("a letter that is being composed stops the update until it has landed", async ({ page }) => {
  await first(page);
  await offered(page);
  await mark(page);
  await type(page, "");
  await editor(page).evaluate((el) => el.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true })));
  // Pressed by script: a click would end a real composition first.
  await button(page, "Update now").evaluate((el) => (el as HTMLElement).click());
  await expect(notice(page)).toHaveText("The update waits: Finish the letter you are typing, then try again.");
  expect([await version(page), await same(page)]).toEqual([1, true]);
  await type(page, "");
  await page.keyboard.insertText("é");
  await editor(page).evaluate((el) => el.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true })));
  await press(page);
  await updated(page, "alphaé");
});

test("writing left from before in a tab not opened yet: the update says to open that tab", async ({ page, context }) => {
  await context.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  page.on("dialog", (dialog) => void dialog.accept());
  await first(page);
  const tides = await page.evaluate(() => localStorage.getItem("folio.lastProject")!);
  await button(page, "Projects").click();
  await create(page, "Moss", "green");
  const moss = await page.evaluate(() => localStorage.getItem("folio.lastProject")!);
  expect(moss).not.toBe(tides);
  const tab = (title: string) => page.locator(".project-tab", { hasText: title }).getByRole("button").first();
  await tab("Tides").click();
  await expect(editor(page)).toHaveText("alpha");
  // Words that only the recovery journal holds, and a start with the other project on screen.
  await breakSaving(page, { store: true, journal: false });
  await type(page, " beta");
  await expect.poll(() => page.evaluate(() => JSON.stringify(localStorage))).toContain("alpha beta");
  await page.evaluate((id) => localStorage.setItem("folio.lastProject", id), moss);
  await page.reload();
  await expect(editor(page)).toHaveText("green");
  await offered(page);
  await press(page);
  await expect(notice(page)).toHaveText(
    "The update waits: “Tides” has changes that are not saved yet. Open that project's tab, then try again.");
  expect(await version(page)).toBe(1);
  await tab("Tides").click();
  await expect(editor(page)).toHaveText("alpha beta");
  // Opening it said that its words were recovered, in the place of the offer; the next page load offers again.
  await expect(page.locator(".save-status")).toHaveText("Saved");
  await page.reload();
  await expect(notice(page)).toHaveText(READY);
  await press(page);
  await expect.poll(() => version(page).catch(() => 0), { timeout: 30_000 }).toBe(2);
  await tab("Tides").click();
  await expect(editor(page)).toHaveText("alpha beta");
});

test("a worker that takes over late reloads nothing under the writer", async ({ page }, testInfo) => {
  await first(page);
  await offered(page, worker(`late-${testInfo.workerIndex}`, TWO, TAKES_OVER,
    'event.waitUntil(new Promise((go) => { new BroadcastChannel("let-go").onmessage = go; }).then(() => self.skipWaiting()));'));
  await mark(page);
  await press(page);
  await expect(notice(page)).toHaveText(NOT_STARTED, { timeout: 15_000 });
  await breakSaving(page, { store: true, journal: true });
  await type(page, " beta");
  await button(page, "Dismiss notification").click();
  await page.evaluate(() => new BroadcastChannel("let-go").postMessage(""));
  await expect(notice(page)).toHaveText(READY);
  await type(page, " gamma");
  await page.waitForTimeout(1000);
  await expect(editor(page)).toHaveText("alpha beta gamma");
  expect([await version(page), await same(page)]).toEqual([1, true]);
  await mend(page);
  // The worker is in charge already, so the page is left at once: the app still counts these letters as unsaved,
  // and would ask first.
  page.on("dialog", (dialog) => void dialog.dismiss());
  await press(page);
  await updated(page, "alpha beta gamma");
});

test("a save that never answers gives the page back after a minute, and its late answer reloads nothing", async ({ page }) => {
  await first(page);
  await offered(page);
  await mark(page);
  await page.clock.install();
  await holdWrites(page);
  await type(page, " beta");
  await press(page);
  await expect(page.locator("#root")).toHaveAttribute("inert");
  await page.clock.runFor(61_000);
  await expect(notice(page)).toHaveText(NOT_STARTED);
  await expect(page.locator("#root")).not.toHaveAttribute("inert");
  await type(page, " gamma");
  await letGo(page);
  await page.clock.runFor(5_000);
  await expect(editor(page)).toHaveText("alpha beta gamma");
  expect([await version(page), await same(page)]).toEqual([1, true]);
});

// A page with no app on it --------------------------------------------------------------------------------------------

/** A second tab: the gate page, in the worker's care. */
async function gate(context: BrowserContext) {
  const page = await context.newPage();
  await page.goto("/");
  await isGate(page);
  await inCharge(page);
  return page;
}
const onTwo = (page: Page) => expect.poll(() => version(page).catch(() => 0), { timeout: 30_000 }).toBe(2);

test("once a new version takes over, the gate page loads itself anew, and the tab that updated keeps the app", async ({ page: a, context }) => {
  await first(a);
  const b = await gate(context);
  // The tab that updates is slow to come up again; the other one must not get the writer's lock in the meantime.
  await a.addInitScript(() => {
    if (!sessionStorage.getItem("test.slow")) return;
    const until = Date.now() + 1500;
    while (Date.now() < until);
  });
  await a.evaluate(() => sessionStorage.setItem("test.slow", "1"));
  await offered(a);
  // Both come up from what the browser holds.
  await context.setOffline(true);
  await press(a);
  await updated(a, "alpha");
  await onTwo(b);
  await isGate(b);
  // Once is enough.
  await mark(b);
  await b.waitForTimeout(5000);
  expect(await same(b)).toBe(true);
  await expect(editor(a)).toHaveText("alpha");
  await button(b, "Use it here").click();
  await isProjects(b);
  await open(b);
  await exportPdf(b);
});

/** The copy made next waits, not yet packed, until window.letGo() is called. */
const holdCopy = (page: Page) => page.evaluate(() => {
  const w = window as unknown as { letGo(): void };
  const real = crypto.subtle.digest.bind(crypto.subtle);
  const held = new Promise<void>((go) => (w.letGo = go));
  crypto.subtle.digest = (...args: Parameters<typeof real>) => held.then(() => real(...args));
});

/** Shift and Reload: the page is fetched past the worker, and no worker is in charge of it. */
async function reloadPastTheWorker(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await Promise.all([page.waitForEvent("load"), cdp.send("Page.reload", { ignoreCache: true })]);
  await cdp.detach();
  expect(await page.evaluate(() => navigator.serviceWorker.controller)).toBeNull();
}

test("a gate page reloaded past the worker still goes over to the new version", async ({ page: a, context, browserName }) => {
  test.skip(browserName !== "chromium", "only Chromium lets a test reload past the worker");
  await first(a);
  const b = await gate(context);
  await reloadPastTheWorker(b);
  await isGate(b);
  await offered(a);
  await press(a);
  await updated(a, "alpha");
  await onTwo(b);
  await button(b, "Use it here").click();
  await isProjects(b);
});

test("the app reloaded past the worker is still told of a new version", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "only Chromium lets a test reload past the worker");
  await first(page);
  await reloadPastTheWorker(page);
  await isProjects(page);
  await offered(page);
  await press(page);
  await updated(page, "alpha");
});

test("a copy being made on the gate page is finished first, and the old app never comes up there", async ({ page: a, context }) => {
  await first(a);
  const b = await gate(context);
  await holdCopy(b);
  await button(b, "Save a copy").click();
  await offered(a);
  await press(a);
  await onTwo(a);
  await isProjects(a);
  await b.waitForTimeout(5000);
  expect(await version(b)).toBe(1);

  // The lock comes to it while it still waits: its old app must not come up over the new version's writing.
  await button(b, "Use it here").click();
  await isGate(a);
  await b.waitForTimeout(1000);
  await isGate(b);
  expect(await version(b)).toBe(1);

  const downloaded = b.waitForEvent("download");
  await letGo(b);
  await downloaded;
  await onTwo(b);
  await isProjects(b);
});

test("a tab that shows only the private window page loads itself anew too", async ({ page: a, context }) => {
  await first(a);
  const b = await context.newPage();
  // As Safari answers in a private window (warnings.spec.ts).
  await b.addInitScript(() => Object.defineProperty(navigator, "userAgent", {
    get: () => "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15",
  }));
  await answers(b, { used: 1, persisted: false, quota: 1048576000, file: "UnknownError" });
  await b.goto("/");
  const title = b.getByRole("heading", { name: "This is a private window" });
  await expect(title).toBeVisible();
  await inCharge(b);
  await offered(a);
  await press(a);
  await onTwo(b);
  await expect(title).toBeVisible();
});

test("the first worker of all loads no gate page anew", async ({ page: a, context }, testInfo) => {
  await swap(worker(`first-${testInfo.workerIndex}`, ONE, "await cache.addAll(",
    'await new Promise((go) => { new BroadcastChannel("let-go").onmessage = go; }); await cache.addAll('));
  await a.goto("/");
  await isProjects(a);
  const b = await context.newPage();
  await b.goto("/");
  await isGate(b);
  await mark(b);
  const controlled = () => b.evaluate(() => !!navigator.serviceWorker.controller);
  expect(await controlled()).toBe(false);
  await expect.poll(async () => {
    await a.evaluate(() => new BroadcastChannel("let-go").postMessage(""));
    return controlled();
  }, { timeout: 30_000 }).toBe(true);
  await b.waitForTimeout(5000);
  expect(await same(b)).toBe(true);
});

test("with no network no reload is offered once the worker that switches itself off has taken over", async ({ page, context }, testInfo) => {
  const off = doctored(`gone-${testInfo.workerIndex}`, TWO, (dir) => void finish(dir, { SW_KILL: "1" }));
  await first(page);
  await offered(page, off);
  await expect.poll(() => copies(page)).toEqual([]);
  // An offer would wait behind whatever still shows.
  await expect(page.locator(".notice")).toHaveCount(0, { timeout: 30_000 });
  await context.setOffline(true);
  await page.evaluate(() => void window.dispatchEvent(new Event("vite:preloadError")));
  await page.waitForTimeout(500);
  await expect(page.locator(".notice", { hasText: "Reload" })).toHaveCount(0);
});

test("an old tab with the app on it is not loaded anew by itself, and offers a reload with no network", async ({ page, context }, testInfo) => {
  await first(page);
  // It takes over after the update has been given up: the tab stays on the old version.
  await offered(page, worker(`kept-${testInfo.workerIndex}`, TWO, TAKES_OVER,
    'event.waitUntil(new Promise((go) => { new BroadcastChannel("let-go").onmessage = go; }).then(() => self.skipWaiting()));'));
  await mark(page);
  await press(page);
  await expect(notice(page)).toHaveText(NOT_STARTED, { timeout: 15_000 });
  await button(page, "Dismiss notification").click();
  await page.evaluate(() => new BroadcastChannel("let-go").postMessage(""));
  await expect(notice(page)).toHaveText(READY);
  await button(page, "Dismiss notification").click();
  await context.setOffline(true);
  await page.waitForTimeout(5000);
  expect([await version(page), await same(page)]).toEqual([1, true]);
  // Its PDF part is in no copy now (Chromium may still have it in a cache of its own).
  const gone = /\/assets\/[^/]+\.js$/;
  await context.route(gone, (route) => route.abort());
  await page.locator(".topbar").getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("menuitem", { name: "PDF", exact: true }).click();
  await expect(notice(page)).toHaveText("Reload to get the newest version.", { timeout: 30_000 });
  await context.unroute(gone);
  await press(page);
  await updated(page, "alpha");
});

// The start ----------------------------------------------------------------------------------------------------------

/** Another page of the site, not the app, that holds the writer lock until something is said on "let-go". */
async function holdLock(context: BrowserContext) {
  const page = await context.newPage();
  await page.goto("/robots.txt");
  await page.evaluate(() => new Promise<void>((held) => void navigator.locks.request("folio.writer", () => {
    held();
    return new Promise((resolve) => { new BroadcastChannel("let-go").onmessage = resolve; });
  })));
}

test("a page whose old self still holds the lock for a moment comes up as the app", async ({ page, context }) => {
  // Let go 600 ms after the app's first try, however slow the start is.
  await page.addInitScript(() => {
    const request = LockManager.prototype.request as (...args: unknown[]) => Promise<unknown>;
    const w = window as unknown as { tries: number };
    w.tries = 0;
    (LockManager.prototype as { request: unknown }).request = function (this: LockManager, ...args: unknown[]) {
      if (w.tries++ === 0) setTimeout(() => new BroadcastChannel("let-go").postMessage(""), 600);
      return request.apply(this, args);
    };
  });
  await holdLock(context);
  await page.goto("/");
  await isProjects(page);
  expect(await page.evaluate(() => (window as unknown as { tries: number }).tries)).toBeGreaterThan(1);
});

test("the gate comes up in time when the clock is set back meanwhile", async ({ page, context }) => {
  await holdLock(context);
  await page.addInitScript(() => {
    const now = Date.now;
    let calls = 0;
    Date.now = () => now() - 3_600_000 * calls++;
  });
  await page.goto("/");
  await expect(main(page)).toHaveAttribute("aria-label", GATE, { timeout: 10_000 });
});

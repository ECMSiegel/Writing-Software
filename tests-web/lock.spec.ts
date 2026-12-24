import { readFileSync } from "node:fs";
import { expect, type BrowserContext, type Page, test } from "@playwright/test";
import { openDoor } from "./door";

// O6: the browser version has one writing tab. Every test has a fresh browser profile, which all its tabs share.
// Set PW_BROWSER=webkit for the same cases in WebKit.

const TITLE = "Writing Software is open in another tab";
const NOT_ANSWERING = "The other tab is not answering. Close it, then try again.";

const main = (page: Page) => page.locator("main.library");
const isGate = (page: Page) => expect(main(page)).toHaveAttribute("aria-label", TITLE);
const isProjects = (page: Page) => expect(main(page)).toHaveAttribute("aria-label", "Projects");
const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true }).first();
const row = (page: Page, title: string) => page.locator("[data-key]", { hasText: title }).first();
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const said = (page: Page) => main(page).locator("[role=status]");

/** What the database holds, read without the app's code. */
const stored = (page: Page) => page.evaluate(async () => {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("folio-web");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const stores = ["projects", "entries", "library"];
  const transaction = db.transaction(stores);
  const rows = await Promise.all(stores.map((name) => new Promise((resolve, reject) => {
    const request = transaction.objectStore(name).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  })));
  db.close();
  return JSON.stringify(rows);
});
const journals = (page: Page) => page.evaluate(() =>
  Object.entries(localStorage).filter(([key]) => key.startsWith("folio.recovery")).sort());

/** Types at the end of the section on screen. */
async function type(page: Page, words: string) {
  await editor(page).evaluate((el) => {
    (el as HTMLElement).focus();
    const selection = getSelection()!;
    selection.selectAllChildren(el.querySelector("p:last-child")!);
    selection.collapseToEnd();
  });
  await page.keyboard.type(words);
}
/** Types and waits until it is stored. */
async function add(page: Page, words: string) {
  await type(page, words);
  await expect.poll(() => stored(page)).toContain(words);
  await expect(page.locator(".save-status")).toHaveText("Saved");
}
/** The first tab: a new project, open, with "alpha" saved in it. */
async function first(page: Page) {
  await page.goto("/");
  await button(page, "Start new project").click();
  await button(page, "Blank").click();
  await page.getByLabel("Project title").fill("Tides");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await add(page, "alpha");
}
/** Marks the document this page shows; `same` says whether it still shows that one. */
const mark = (page: Page) => page.evaluate(() => void ((window as unknown as { same: boolean }).same = true));
const same = (page: Page) => page.evaluate(() => (window as unknown as { same?: boolean }).same === true).catch(() => true);
async function second(context: BrowserContext) {
  const page = await context.newPage();
  await page.goto("/");
  await isGate(page);
  return page;
}
/** Presses one of the gate's buttons and waits until the other tab's answer is in, whatever it is. */
async function ask(page: Page, name = "Use it here") {
  await button(page, name).click();
  await expect(page.getByText("Waiting for the other tab…")).toHaveCount(0);
}
async function take(page: Page) {
  await button(page, "Use it here").click();
  await isProjects(page);
}
async function open(page: Page) {
  await row(page, "Tides").click();
  await expect(editor(page)).toBeVisible();
}

/** From now on every write this page makes, to its storage or its database, is listed in window.wrote. */
function recordWrites() {
  const w = window as unknown as { wrote: string[] };
  w.wrote = [];
  const spy = (proto: object, names: string[], say: (self: never, args: unknown[]) => string) => {
    for (const name of names) {
      const real = (proto as Record<string, (...args: unknown[]) => unknown>)[name];
      (proto as Record<string, unknown>)[name] = function (this: never, ...args: unknown[]) {
        w.wrote.push(`${name} ${say(this, args)}`);
        return real.apply(this, args);
      };
    }
  };
  spy(Storage.prototype, ["setItem", "removeItem", "clear"], (_, args) => String(args[0] ?? ""));
  spy(IDBObjectStore.prototype, ["put", "add", "delete", "clear"], (store) => (store as IDBObjectStore).name);
  spy(IDBCursor.prototype, ["update", "delete"], () => "cursor");
}
const wrote = (page: Page) => page.evaluate(() => (window as unknown as { wrote: string[] }).wrote);

/** The database takes no write from now on, and with `journal` the recovery journal takes none either. */
const breakSaving = (page: Page, journal: boolean) => page.evaluate((journal) => {
  const w = window as unknown as { broken: boolean };
  w.broken = true;
  const full = () => new DOMException("The quota has been exceeded.", "QuotaExceededError");
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (...args: Parameters<typeof put>) {
    if (w.broken) throw full();
    return put.apply(this, args);
  };
  const set = Storage.prototype.setItem;
  Storage.prototype.setItem = function (key: string, value: string) {
    if (w.broken && journal && key.startsWith("folio.recovery")) throw full();
    set.call(this, key, value);
  };
}, journal);

test("a second tab shows the gate and no editor, and takes over only when asked", async ({ page, context }) => {
  await first(page);
  const other = await second(context);
  await expect(other.locator(".ProseMirror")).toHaveCount(0);
  await expect(other.getByRole("listitem")).toContainText("Tides");
  await expect(main(other).locator("button")).toHaveText(["Save a copy", "Use it here"]);
  await page.close();
  await other.waitForTimeout(1500);
  await isGate(other);
  await take(other);
  await open(other);
  await expect(editor(other)).toContainText("alpha");
});

test("Use it here moves the project there and back, with every letter", async ({ page: a, context }) => {
  await first(a);
  const b = await second(context);
  await take(b);
  await isGate(a);
  await expect(a.locator(".ProseMirror")).toHaveCount(0);
  await expect(a.locator("#root")).not.toHaveAttribute("inert");
  await button(b, "New folder").click();
  await b.getByRole("textbox", { name: "Folder name" }).fill("From B");
  await b.keyboard.press("Enter");
  await expect(row(b, "From B")).toBeVisible();
  await open(b);
  await expect(editor(b)).toContainText("alpha");
  await add(b, " beta");

  await take(a);
  await isGate(b);
  await expect(row(a, "From B")).toBeVisible();
  await button(a, "New folder").click();
  await a.getByRole("textbox", { name: "Folder name" }).fill("From A");
  await a.keyboard.press("Enter");
  await expect.poll(() => stored(a)).toContain("From A");
  expect(await stored(a)).toContain("From B");
  await open(a);
  await expect(editor(a)).toContainText("alpha beta");
  await add(a, " gamma");
  await expect(a.getByRole("alert")).toHaveCount(0);
});

test("a tab that is composing a letter is not moved until the letter has landed", async ({ page: a, context }) => {
  await first(a);
  await type(a, "");
  await editor(a).evaluate((el) => el.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true })));
  const b = await second(context);
  await ask(b);
  await isGate(b);
  await expect(said(b)).toHaveText("Finish the letter you are typing, then try again.");
  await expect(editor(a)).toBeVisible();
  await a.keyboard.insertText("é");
  await editor(a).evaluate((el) => el.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true })));
  await button(b, "Try again").click();
  await isProjects(b);
  await isGate(a);
  await b.reload();
  await isProjects(b);
  await open(b);
  await expect(editor(b)).toContainText("alphaé");
});

test("a tab that cannot save its writing keeps it, however long the writer goes on", async ({ page: a, context }) => {
  await first(a);
  await breakSaving(a, true);
  await type(a, " beta");
  const b = await second(context);
  // Nothing here deletes a project, so the words that wait cannot lose theirs.
  await expect(main(b).locator("button")).toHaveText(["Save a copy", "Use it here"]);
  await ask(b);
  await isGate(b);
  await expect(said(b)).toContainText("Your writing in “Tides” could not be saved");
  await type(a, " gamma");
  await ask(b, "Try again");
  await isGate(b);
  await expect(said(b)).toContainText("Your writing in “Tides” could not be saved");
  await expect(editor(a)).toContainText("alpha beta gamma");

  await a.evaluate(() => ((window as unknown as { broken: boolean }).broken = false));
  await button(b, "Try again").click();
  await isProjects(b);
  await isGate(a);
  await open(b);
  await expect(editor(b)).toContainText("alpha beta gamma");
});

test("the gate opens no project and writes nothing, and Save a copy hands over what is stored", async ({ page: a, context }) => {
  await context.addInitScript(() => {
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.workspace.interfaceFont", "Futura, sans-serif");
  });
  await first(a);
  // Writing that only the journal holds: a page that opened this project would write over it.
  await breakSaving(a, false);
  await type(a, " beta");
  await expect.poll(async () => JSON.stringify(await journals(a))).toContain("beta");
  const waiting = await journals(a);
  const before = await stored(a);
  // As on a first visit: the font's start-up step has not run, and the gate must not run it.
  await a.evaluate(() => localStorage.removeItem("personal-word.migrated.systemFont"));

  const b = await context.newPage();
  await b.addInitScript(recordWrites);
  await b.goto("/");
  await isGate(b);
  await expect(main(b).getByRole("heading")).toHaveCSS("font-family", "Futura, sans-serif");
  const download = b.waitForEvent("download");
  await button(b, "Save a copy").click();
  const file = await download;
  await expect(said(b)).toHaveText("A copy as last saved in this browser was handed to your browser.");
  await b.waitForTimeout(1000);
  await expect(b.locator(".ProseMirror")).toHaveCount(0);
  expect(await wrote(b)).toEqual([]);
  expect(await journals(b)).toEqual(waiting);
  expect(await stored(b)).toBe(before);

  const c = await context.newPage();
  await openDoor(c);
  const copy = await c.evaluate(async (bytes) =>
    JSON.stringify((await window.door.unpackCarryFile(new Uint8Array(bytes))).project), [...readFileSync((await file.path())!)]);
  expect(copy).toContain("alpha");
  expect(copy).not.toContain("beta");
});

test("a tab that takes a project back reads it anew: it saves over nothing and remakes nothing", async ({ page: a, context }) => {
  await first(a);
  const b = await second(context);
  await take(b);
  await open(b);
  await add(b, " beta");
  await button(a, "Use it here").click();
  await isGate(b);
  // Whatever it comes up on, the tab has read the project anew.
  await expect(row(a, "Tides").or(editor(a))).toBeVisible();
  if (await row(a, "Tides").isVisible()) await open(a);
  await expect(editor(a)).toContainText("alpha beta");
  await add(a, " gamma");
  await expect(a.getByRole("alert")).toHaveCount(0);

  // Deleted for good in the other tab while this one still remembers it.
  await take(b);
  await row(b, "Tides").click({ button: "right" });
  await b.getByRole("menuitem", { name: "Move to Recently deleted", exact: true }).click();
  await b.getByRole("button", { name: /Recently deleted \(1\)/ }).click();
  const dialog = b.getByRole("dialog", { name: "Recently deleted" });
  await dialog.getByRole("button", { name: "Delete now" }).click();
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(dialog.getByText("Nothing is in Recently deleted.")).toBeVisible();
  await b.keyboard.press("Escape");
  await take(a);
  await expect(button(a, "New folder")).toBeEnabled();
  await expect(row(a, "Tides")).toHaveCount(0);
  await a.waitForTimeout(1500);
  expect(await stored(a)).not.toContain("gamma");
  expect(await journals(a)).toEqual([]);
});

// The lock is freed only when the old page ends, so nothing the app left running in it can write after that.
test("the tab that hands over loads itself anew, with its last letters and without asking", async ({ page: a, context }) => {
  await first(a);
  await mark(a);
  const b = await second(context);
  // Typed just before: when they are saved the app still counts them as unsaved, and it would ask before it is left.
  a.on("dialog", (dialog) => void dialog.dismiss());
  await type(a, " beta");
  await take(b);
  await expect.poll(() => same(a)).toBe(false);
  await isGate(a);
  await open(b);
  await expect(editor(b)).toContainText("alpha beta");
});

test("a page brought back by Back loads itself anew, whatever it holds and whatever the writer answers", async ({ page }) => {
  await first(page);
  // Words it could not save: the app would ask before it is left.
  await breakSaving(page, true);
  await type(page, " beta");
  await expect(page.locator(".save-status")).not.toHaveText("Saved");
  page.on("dialog", (dialog) => void dialog.dismiss());
  await mark(page);
  await page.evaluate(() => void window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
  await expect.poll(() => same(page)).toBe(false);
});

// A tab the browser has put to sleep reads no message. Playwright cannot put one to sleep (Chromium ignores a freeze
// of a visible page), so the tab's own thread is kept busy instead; a silent holder is also in handoff.test.ts.
const busy = (page: Page) => page.evaluate(() => void setTimeout(() => {
  const until = Date.now() + 14_000;
  while (Date.now() < until);
}));
async function unanswered(context: BrowserContext, a: Page) {
  await first(a);
  const b = await second(context);
  await busy(a);
  await button(b, "Use it here").click();
  await b.waitForTimeout(11_000);
  await isGate(b);
  await expect(said(b)).toHaveText(NOT_ANSWERING);
  await expect(b.locator(".ProseMirror")).toHaveCount(0);
  return b;
}

test("a tab that does not answer keeps the project, and is not robbed when it wakes", async ({ page: a, context }) => {
  const b = await unanswered(context, a);
  const before = await stored(b);
  expect(before).toContain("alpha");
  await expect(editor(a)).toBeVisible({ timeout: 20_000 });
  await add(a, " beta");
  await isGate(b);
});

test("a request that was given up takes nothing when the silent tab then closes", async ({ page: a, context }) => {
  const b = await unanswered(context, a);
  expect(await b.evaluate(async () => (await navigator.locks.query()).pending!.length)).toBe(0);
  await a.close();
  await b.waitForTimeout(1500);
  await isGate(b);
  await button(b, "Try again").click();
  await isProjects(b);
});

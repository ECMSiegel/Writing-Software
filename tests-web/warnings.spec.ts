import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { openDoor } from "./door";

// O14: the one notice when this browser holds the only copy, the private-window and blocked-storage pages, and the save
// when the page is hidden. Set PW_BROWSER=webkit for WebKit.

const VERSION = (JSON.parse(readFileSync("package.json", "utf8")) as { version: string }).version;
const ONLY_COPY = "This browser holds the only copy of your writing.";
const LOW_SPACE = "This browser is nearly out of room.";
const NOT_PROMISED = "This browser has not promised to keep your writing.";
const FOOTER_NOTE = "Stored in this browser only -- save a copy now and then.";
const PRIVATE_TITLE = "This is a private window";
const BLOCKED_TITLE = "Writing Software cannot use this browser's storage";
/** Safari's own; the web tests run under another name, see playwright.web.config.ts. */
const SAFARI = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15";

const editor = (page: Page) => page.getByRole("textbox", { name: /^Writing editor/ }).first();
const notice = (page: Page) => page.locator(".notice");
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function seedProject(page: Page, title = "Tides", words = "Keep these words.") {
  await openDoor(page);
  await page.evaluate(({ v, title, words }) => {
    localStorage.setItem("personal-word.lastSeenVersion", v);
    const { webHome, newProject } = window.door;
    const project = newProject(title);
    project.entries[0].text = words;
    project.entries[0].content = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: words }] }],
    };
    return webHome.createProject(project, []).then(() => project.id);
  }, { v: VERSION, title, words });
}

/** What the browser says of its storage; `file` is how it answers when asked for its file system. */
const answers = (page: Page, says: { used: number; persisted: boolean; quota?: number; file?: string }) =>
  page.addInitScript(({ used, persisted, quota = 100, file }) => {
    Object.defineProperty(navigator, "storage", {
      configurable: true,
      value: {
        estimate: async () => ({ usage: used, quota }),
        persisted: async () => persisted,
        persist: async () => persisted,
        getDirectory: async () => {
          if (file) throw new DOMException("Refused", file);
        },
      },
    });
  }, says);
const words = (page: Page) => notice(page).locator("> span");
const projects = (page: Page) => page.locator("main.library[aria-label='Projects']");

test("what is wrong is said in one notice, once a session", async ({ page }) => {
  await seedProject(page, "Tides");
  await answers(page, { used: 10, persisted: false });
  await page.goto("/");
  await expect(words(page)).toHaveText(`${ONLY_COPY} “Tides” has changes with no copy. ${NOT_PROMISED}`);
  await expect(page.locator(".storage-note > span")).toHaveText(FOOTER_NOTE);
  await button(page, "Dismiss notification").click();
  await expect(notice(page)).toHaveCount(0);

  // Something new is wrong, but this session has had its notice.
  await answers(page, { used: 90, persisted: false });
  await page.reload();
  await expect(projects(page)).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(notice(page)).toHaveCount(0);
});

test("two projects are counted and not named, and a low space comes before the browser's promise", async ({ page }) => {
  await seedProject(page, "Tides");
  await seedProject(page, "Shore");
  await answers(page, { used: 90, persisted: false });
  await page.goto("/");
  await expect(words(page)).toHaveText(`2 projects have changes with no copy. ${LOW_SPACE} ${NOT_PROMISED}`);
});

test("a visitor with a promise and a fresh copy sees nothing, and one without projects neither", async ({ page }) => {
  await answers(page, { used: 10, persisted: true });
  await page.goto("/");
  await expect(projects(page)).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(notice(page)).toHaveCount(0);

  await seedProject(page, "Tides");
  await page.goto("/");
  await expect(words(page)).toHaveText(`${ONLY_COPY} “Tides” has changes with no copy.`);
  await notice(page).getByRole("button", { name: "Save a copy" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("dialog", { name: "Save a copy" }).getByRole("listitem").getByRole("button").click();
  await download;
  await expect(page.getByRole("dialog").getByRole("status")).toHaveText("A copy was handed to your browser.");
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await expect(projects(page)).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(notice(page)).toHaveCount(0);
});

test("Save a copy dialog lists every project, saves, and keeps failures inside the dialog", async ({ page }) => {
  await seedProject(page, "Tides");
  await page.evaluate(() => {
    const { webHome, newProject } = window.door;
    return webHome.createProject(newProject("Shore"), []);
  });
  await page.goto("/");
  await notice(page).getByRole("button", { name: "Save a copy" }).click();
  const dialog = page.getByRole("dialog", { name: "Save a copy" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("listitem")).toHaveCount(2);

  // Download a copy of Tides.
  const download = page.waitForEvent("download");
  await dialog.getByRole("listitem").filter({ hasText: "Tides" }).getByRole("button", { name: "Save a copy" }).click();
  expect((await download).suggestedFilename()).toBe("Tides.pwproject");
  await expect(dialog.getByRole("status")).toHaveText("A copy was handed to your browser.");

  // Force a failure while reading Shore: said inside DialogResult, not a corner notice.
  await page.evaluate(() => {
    const orig = IDBObjectStore.prototype.getAll;
    IDBObjectStore.prototype.getAll = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore["getAll"]>) {
      if (this.name === "snapshots") throw new DOMException("Read failed.", "InvalidStateError");
      return orig.apply(this, args);
    };
  });
  await dialog.getByRole("listitem").filter({ hasText: "Shore" }).getByRole("button", { name: "Save a copy" }).click();
  await expect(dialog.getByRole("status")).toContainText("A copy could not be made:");
  await expect(notice(page)).toHaveCount(0);
});

test("Save a copy leaves the caret where the writer was typing", async ({ page }) => {
  await seedProject(page, "Tides", "Alpha");
  await page.goto("/");
  await projects(page).getByText("Tides").first().click();
  await editor(page).click();
  await page.keyboard.press("End");
  await notice(page).getByRole("button", { name: "Save a copy" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Save a copy" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.keyboard.type(" Beta");
  await expect(editor(page)).toHaveText("Alpha Beta");
});

test.describe("in Safari", () => {
  test.use({ userAgent: SAFARI });

  // Playwright's WebKit keeps nothing, as a private window of Safari: there the browser's own answers are used.
  test("a private window shows a page of its own, and no app, until Continue here", async ({ page, browserName }) => {
    if (browserName !== "webkit") await answers(page, { used: 1, persisted: false, quota: 1048576000, file: "UnknownError" });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: PRIVATE_TITLE })).toBeVisible();
    // Neither the app nor anything of it behind the page.
    await expect(page.locator("#root > *")).toHaveCount(1);
    await expect(page.locator(".storage-note")).toHaveCount(0);

    await button(page, "Continue here").click();
    await expect(projects(page)).toBeVisible();
    await expect(page.getByRole("heading", { name: PRIVATE_TITLE })).toHaveCount(0);
    // The same session is not asked again.
    await page.reload();
    await expect(projects(page)).toBeVisible();
  });

  for (const [what, says] of [
    ["the file system fails in an ordinary window", { quota: 20e9, file: "UnknownError" }],
    ["the file system is refused for another reason", { quota: 1e9, file: "SecurityError" }],
  ] as const)
    test(`${what}: not called private, and Safari's seven days are told`, async ({ page }) => {
      await seedProject(page, "Tides");
      await answers(page, { used: 1, persisted: false, ...says });
      await page.goto("/");
      await expect(words(page)).toContainText(
        "Safari clears a site's data after seven days without a visit, unless you add it to the Dock or Home Screen.");
    });
});

for (const refused of [["localStorage"], ["indexedDB"], ["locks"], ["BroadcastChannel"],
  ["localStorage", "indexedDB", "locks", "BroadcastChannel", "sessionStorage", "serviceWorker"]])
  for (const how of ["is refused", "refuses to work"])
    test(`${refused.join(", ")} ${how}: the page says so in plain words`, async ({ page }) => {
      await page.addInitScript(({ refused, how }) => {
        const no = () => {
          throw new DOMException("The operation is insecure.", "SecurityError");
        };
        const dead: Record<string, unknown> = {
          localStorage: { getItem: no, setItem: no, removeItem: no, key: no },
          sessionStorage: { getItem: no, setItem: no },
          indexedDB: { open: no },
          locks: { request: () => Promise.reject(new DOMException("Denied", "SecurityError")) },
          BroadcastChannel: no,
        };
        for (const name of refused)
          Object.defineProperty(/^(locks|serviceWorker)$/.test(name) ? navigator : window, name,
            { configurable: true, ...(how === "is refused" ? { get: no } : { value: dead[name] }) });
      }, { refused, how });
      await page.goto("/");
      await expect(page.getByRole("heading", { name: BLOCKED_TITLE })).toBeVisible();
      await expect(button(page, "Reload")).toBeVisible();
      await expect(page.locator(".storage-note")).toHaveCount(0);
    });

test("without session storage the app works", async ({ page }) => {
  await seedProject(page, "Tides");
  await page.addInitScript(() => Object.defineProperty(window, "sessionStorage", {
    get() { throw new DOMException("The operation is insecure.", "SecurityError"); },
  }));
  await page.goto("/");
  await expect(words(page)).toContainText(ONLY_COPY);
  await expect(projects(page)).toBeVisible();
});

/** The words the database holds. */
const stored = (page: Page) => page.evaluate(async () => {
  const db = await new Promise<IDBDatabase>((resolve) => {
    const request = indexedDB.open("folio-web");
    request.onsuccess = () => resolve(request.result);
  });
  const rows = await new Promise<{ data: string }[]>((resolve) => {
    const request = db.transaction("entries").objectStore("entries").getAll();
    request.onsuccess = () => resolve(request.result);
  });
  db.close();
  return rows.map((row) => JSON.parse(row.data).text as string).join("|");
});

test("hiding the page saves, but not while a hand-over holds it", async ({ page }) => {
  await seedProject(page, "Tides", "Alpha");
  await page.addInitScript(() => void Object.assign(window, { __SAVE_GATE_TEST__: true }));
  await page.clock.install();
  await page.goto("/");
  await projects(page).getByText("Tides").first().click();
  await editor(page).click();
  await page.keyboard.press("End");
  // From here on no timer of the app runs, so nothing else can save.
  await page.clock.pauseAt(Date.now() + 3_600_000);
  await page.keyboard.type(" Beta");
  await expect(editor(page)).toHaveText("Alpha Beta");
  await page.clock.runFor(50);
  const hide = (type: string) => page.evaluate(async (type) => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    (type === "pagehide" ? window : document).dispatchEvent(new Event(type));
  }, type);
  const held = page.evaluate(async () => {
    const w = window as unknown as { __saveGate: { holdEdits(): Promise<() => void> }; letGo(): void };
    w.letGo = await w.__saveGate.holdEdits();
  });
  // The hold rests a moment first, for a letter just typed.
  await expect(async () => {
    await page.clock.runFor(50);
    expect(await page.locator("[inert]").count()).toBeGreaterThan(0);
  }).toPass();
  await held;
  await hide("visibilitychange");
  await hide("pagehide");
  await page.waitForTimeout(500);
  expect(await stored(page)).toBe("Alpha");
  await page.evaluate(() => (window as unknown as { letGo(): void }).letGo());
  await hide("visibilitychange");
  await expect.poll(() => stored(page)).toBe("Alpha Beta");

  await editor(page).focus();
  await page.keyboard.type(" Gamma");
  await page.clock.runFor(50);
  await hide("pagehide");
  await expect.poll(() => stored(page)).toContain("Gamma");
});

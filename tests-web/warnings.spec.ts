import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { answers, bring, editor as carried, exported, profile, saved, type } from "./carry-pages";
import { create, createHere } from "../tests/pages-helpers";
import { welcomeWords } from "../web/build/shell";
import { stored } from "./db-pages";
import { openDoor } from "./door";
import { openRestore, pick, tidesWithBackup } from "./restore-pages";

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

const words = (page: Page) => notice(page).locator("> span");
const projects = (page: Page) => page.locator("main.library[aria-label='Projects']");
/** Loaded again in a new session, so that its one notice can be said again. */
const anew = async (page: Page) => {
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await expect(projects(page)).toBeVisible();
};

test("what is wrong is said in one notice, once a session", async ({ page }) => {
  await seedProject(page, "Tides");
  await answers(page, { used: 10, persisted: false });
  await page.goto("/");
  await expect(words(page)).toHaveText(`${ONLY_COPY} “Tides” has changes with no copy. ${NOT_PROMISED}`);
  await expect(page.locator(".storage-note > span")).toHaveText(`${FOOTER_NOTE} Sign in with Google to keep a copy in your Drive`);
  await button(page, "Dismiss notification").click();
  await expect(notice(page)).toHaveCount(0);

  // Something new is wrong, but this session has had its notice.
  await answers(page, { used: 90, persisted: false });
  await page.reload();
  await expect(projects(page)).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(notice(page)).toHaveCount(0);
});

/** The browser answers the question about keeping the writing only when the test says so. */
const answersLate = (page: Page) => page.addInitScript(() => {
  let kept = false;
  const w = window as unknown as { answer?(yes: boolean): void };
  Object.defineProperty(navigator, "storage", {
    configurable: true,
    value: {
      estimate: async () => ({ usage: 10, quota: 100 }),
      persisted: async () => kept,
      persist: () => new Promise<boolean>((done) => (w.answer = (yes) => done((kept = yes)))),
      getDirectory: async () => {},
    },
  });
});
const BARE = `${ONLY_COPY} “Tides” has changes with no copy.`;

for (const [what, yes, says] of [["no", false, `${BARE} ${NOT_PROMISED}`], ["yes", true, BARE]] as const)
  test(`a session that began with no project is told after the first is stored and the browser said ${what}`, async ({ page }) => {
    await answersLate(page);
    await page.goto("/");
    await createHere(page, "Tides");
    await page.waitForFunction(() => !!(window as unknown as { answer?: unknown }).answer);
    // Not before the answer: what it says of the browser's promise would not be known.
    await page.waitForTimeout(500);
    await expect(notice(page)).toHaveCount(0);
    await page.evaluate((yes) => (window as unknown as { answer(yes: boolean): void }).answer(yes), yes);
    await expect(words(page)).toHaveText(says);

    // Once a session.
    await page.reload();
    await expect(projects(page)).toBeVisible();
    await page.waitForTimeout(1000);
    await expect(notice(page)).toHaveCount(0);
  });

// Firefox asks the writer in a small prompt, which can be left open.
test("a session that began with no project is told in the end when the browser never answers", async ({ page }) => {
  await answersLate(page);
  await page.goto("/");
  await createHere(page, "Tides");
  await expect(words(page)).toHaveText(`${BARE} ${NOT_PROMISED}`, { timeout: 15_000 });
});

test.describe("a first visitor", () => {
  // The config's "welcomed already" is taken away.
  test.use({ storageState: { cookies: [], origins: [] } });

  /** Counts how often the browser is asked to keep the storage: in Firefox each ask is a question to the writer. */
  const counted = (page: Page) => page.addInitScript(() => {
    const w = window as unknown as { asks: number };
    w.asks = 0;
    const real = navigator.storage.persist.bind(navigator.storage);
    navigator.storage.persist = () => (w.asks++, real());
  });
  const asks = (page: Page) => page.evaluate(() => (window as unknown as { asks: number }).asks);

  async function welcomed(page: Page) {
    await answers(page, { used: 10, persisted: false });
    await counted(page);
    await page.goto("/");
    const { first } = await welcomeWords(new Uint8Array(readFileSync("web/welcome/welcome.pwproject")));
    await expect(carried(page)).toContainText(first, { timeout: 30_000 });
    // Time for a notice that should not come.
    await page.waitForTimeout(2000);
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      document.dispatchEvent(new Event("visibilitychange"));
      Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    });
    await page.waitForTimeout(500);
    await expect(notice(page)).toHaveCount(0);
    expect(await asks(page)).toBe(0);
  }

  test("with the Welcome project alone is told nothing and asked nothing, until something is typed in it", async ({ page }) => {
    await welcomed(page);
    await type(page, " mine");
    await expect(words(page)).toContainText(`${ONLY_COPY} “Welcome`);
    await expect(words(page)).toContainText(NOT_PROMISED);
    expect(await asks(page)).toBe(1);
    await page.reload();
    await page.waitForTimeout(1000);
    await expect(notice(page)).toHaveCount(0);
  });

  test("who makes a project is then told of it, as in a browser that started empty", async ({ page }) => {
    await welcomed(page);
    await button(page, "Projects").first().click();
    await createHere(page, "Tides");
    await expect(words(page)).toHaveText(`${ONLY_COPY} “Tides” has changes with no copy. ${NOT_PROMISED}`);
    expect(await asks(page)).toBe(1);
  });
});

const AT = "2026-12-01T10:00:00.000Z";
/** A project as a plain .json file holds it. */
const jsonFile = {
  name: "Tides.json", mimeType: "application/json",
  buffer: Buffer.from(JSON.stringify({
    id: "00000000-0000-4000-8000-000000000001", title: "Tides", createdAt: AT, updatedAt: AT, revision: 1,
    order: ["00000000-0000-4000-8000-000000000002"],
    entries: [{
      id: "00000000-0000-4000-8000-000000000002", kind: "section", title: "One", updatedAt: AT, origin: null, text: "Words.",
      content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Words." }] }] },
    }],
  })),
};

// Neither way in saves a second time, and neither leaves writing without a copy: only the browser's promise is told.
for (const way of [".json", ".pwproject"] as const)
  test(`a session that began with no project and brings in a ${way} file is told what is true of it`, async ({ browser, baseURL }) => {
    let file: { name: string; mimeType: string; buffer: Buffer } = jsonFile;
    if (way === ".pwproject") {
      const a = await profile(browser, baseURL);
      await create(a, "Tides");
      await type(a, "Words.");
      file = { name: "Tides.pwproject", mimeType: "application/zip", buffer: await exported(a) };
    }
    const b = await profile(browser, baseURL);
    await answers(b, { used: 10, persisted: false });
    await anew(b);
    await b.locator("#import-project-json").setInputFiles(file);
    await expect(carried(b)).toHaveText("Words.");
    await expect(words(b)).toHaveText(NOT_PROMISED);
  });

test("a session whose only project was in Recently deleted is told once it is taken back", async ({ page }) => {
  await seedProject(page, "Tides");
  await page.evaluate(async () => {
    const { webHome } = window.door;
    await webHome.setAside((await webHome.list()).projects[0].id);
  });
  await answers(page, { used: 10, persisted: true });
  await page.goto("/");
  await button(page, "Recently deleted (1)").click();
  const dialog = page.getByRole("dialog", { name: "Recently deleted" });
  await dialog.getByRole("button", { name: "Restore" }).click();
  await expect(dialog.getByText("Nothing is in Recently deleted.")).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(words(page)).toHaveText(BARE);
});

test("two projects are counted and not named, and a low space comes before the browser's promise", async ({ page }) => {
  await seedProject(page, "Tides");
  await seedProject(page, "Shore");
  await answers(page, { used: 90, persisted: false });
  await page.goto("/");
  await expect(words(page)).toHaveText(`2 projects have changes with no copy. ${LOW_SPACE} ${NOT_PROMISED}`);
});

test("a visitor with a promise and a fresh copy sees nothing", async ({ page }) => {
  await answers(page, { used: 10, persisted: true });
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

test("a project just brought in from its file has no notice until something is changed after it", async ({ browser, baseURL }) => {
  const a = await profile(browser, baseURL);
  await create(a, "Tides");
  await type(a, "Words.");
  const file = await exported(a);

  const b = await profile(browser, baseURL);
  await answers(b, { used: 10, persisted: true });
  await bring(b, file);
  await expect(carried(b)).toHaveText("Words.");
  await anew(b);
  await b.waitForTimeout(1000);
  await expect(notice(b)).toHaveCount(0);

  await projects(b).getByText("Tides").first().click();
  await type(b, " More.");
  await saved(b);
  await anew(b);
  await expect(words(b)).toHaveText(`${ONLY_COPY} “Tides” has changes with no copy.`);
});

test("a project from a .json file or a backup folder has no notice either until it is changed", async ({ page, browser, baseURL }, info) => {
  const { folder } = await tidesWithBackup(page, info.outputPath());
  const json = JSON.parse(readFileSync(`${folder}/project.json`, "utf8"));
  json.entries[0].content.content.pop(); // its picture, which a plain .json does not hold

  const b = await profile(browser, baseURL);
  await answers(b, { used: 10, persisted: true });
  await anew(b);
  await b.locator("#import-project-json").setInputFiles(
    { name: "Tides.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ ...json, title: "File" })) });
  await expect(carried(b)).toContainText("Keep this.");
  await button(b, "Projects").first().click();
  await openRestore(b);
  await pick(b, folder);
  await expect(words(b)).toHaveText('Restored as "Tides (recovered)".', { timeout: 25_000 });
  await anew(b);
  await b.waitForTimeout(1000);
  await expect(notice(b)).toHaveCount(0);

  await projects(b).getByText("File (recovered)").first().click();
  await type(b, " More.");
  await anew(b);
  await expect(words(b)).toHaveText("“File (recovered)” has changes with no copy.");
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
        "Safari may remove this writing seven days after you last use this page; an app you add to the Dock or Home " +
        "Screen starts empty, so save a copy here and open it there.");
    });
});

for (const [refused, how] of [["localStorage", "is refused"], ["indexedDB", "is refused"], ["BroadcastChannel", "is refused"],
  ["serviceWorker", "is refused"], ["locks", "refuses to work"]])
  test(`${refused} ${how}: the page says so in plain words`, async ({ page }) => {
    await page.addInitScript(({ refused, how }) => {
      const no = () => {
        throw new DOMException("The operation is insecure.", "SecurityError");
      };
      const dead: Record<string, unknown> = {
        locks: { request: () => Promise.reject(new DOMException("Denied", "SecurityError")) },
      };
      Object.defineProperty(/^(locks|serviceWorker)$/.test(refused) ? navigator : window, refused,
        { configurable: true, ...(how === "is refused" ? { get: no } : { value: dead[refused] }) });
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

test("with a storage that can be read and takes no write, the page is not blank", async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
  });
  await page.goto("/");
  await expect(projects(page)).toBeVisible();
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

import { readFileSync } from "node:fs";
import { expect, type BrowserContext, type Page, test } from "@playwright/test";
import { closeSettings, openSettings } from "../tests/helpers/settings";
import { insertAction } from "../tests/helpers/toolbarMenus";
import { openDoor } from "./door";

// O7: "Remove everything from this browser", and what the browser version says about a last copy. Every test has a
// fresh browser profile. Set PW_BROWSER=webkit for the same cases in WebKit.

const BLOCKED = "Close the other tab of Writing Software, then try again.";
const AT_WORK = "Something is still being saved, exported or imported. Press Remove everything again when it is done.";
const PRESS_AGAIN = "Save a copy of them, or press Remove everything again to lose them.";
// Projects made before the app first starts would otherwise open it on "What's new", over everything.
const VERSION = (JSON.parse(readFileSync("package.json", "utf8")) as { version: string }).version;
const HANDED = /A copy was handed to your browser on .+\. Your browser does not say whether it was kept\./;

const main = (page: Page) => page.locator("main.library");
const isProjects = (page: Page) => expect(main(page)).toHaveAttribute("aria-label", "Projects");
const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor" }).first();
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const dialog = (page: Page) => page.getByRole("dialog", { name: "Remove everything from this browser" });
const said = (page: Page) => dialog(page).locator("[role=status]");
const line = (page: Page, name: string) => dialog(page).getByRole("listitem").filter({ hasText: name });
const remove = (page: Page) => dialog(page).getByRole("button", { name: "Remove everything", exact: true });

/** Every store of the database with its rows, read without the app's code. */
const database = (page: Page) => page.evaluate(async () => {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("folio-web");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const names = [...db.objectStoreNames];
  const transaction = db.transaction(names);
  const rows = await Promise.all(names.map((name) => new Promise<unknown[]>((resolve, reject) => {
    const request = transaction.objectStore(name).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  })));
  db.close();
  return Object.fromEntries(names.map((name, i) => [name, rows[i]]));
});
const counts = async (page: Page) =>
  Object.fromEntries(Object.entries(await database(page)).map(([name, rows]) => [name, rows.length]));
/** What a stop must leave as it was: everything but the answer to "keep this writing", which arrives on its own. */
const stored = async (page: Page) => {
  const all = await database(page);
  return JSON.stringify({ ...all, meta: all.meta.filter((row) => row !== "granted" && row !== "denied") });
};
const keys = (page: Page) => page.evaluate(() => Object.keys(localStorage).sort());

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
/** Types and waits until it is stored: also the proof that a stop has let typing go on. */
async function add(page: Page, words: string) {
  await type(page, words);
  await expect.poll(() => stored(page)).toContain(words);
  await expect(page.locator(".save-status")).toHaveText("Saved");
}
/** A new project, open, with "alpha" saved in it. */
async function first(page: Page, title = "Tides") {
  await page.goto("/");
  await button(page, "Start new project").click();
  await button(page, "Blank").click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await add(page, "alpha");
}
/** A project that no tab of the app has open, made through the store before the app starts. */
async function made(page: Page, title: string): Promise<{ id: string; entry: string }> {
  await openDoor(page);
  await page.evaluate((v) => localStorage.setItem("personal-word.lastSeenVersion", v), VERSION);
  return page.evaluate(async (title) => {
    const { webHome, newProject } = window.door;
    const project = newProject(title);
    await webHome.createProject(project, []);
    return { id: project.id, entry: project.entries[0].id };
  }, title);
}
async function openRemove(page: Page) {
  await openSettings(page, "Storage");
  await button(page, "Remove everything from this browser...").click();
  await expect(dialog(page)).toBeVisible();
}
async function closeBoth(page: Page) {
  await dialog(page).getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  await closeSettings(page);
}
/** Presses Remove everything and waits until the dialog has said why it stopped. */
async function stops(page: Page): Promise<string> {
  await remove(page).click();
  await expect(remove(page)).toBeEnabled({ timeout: 20_000 });
  return (await said(page).textContent())!;
}
/** Presses it and waits for the page to have loaded anew. */
async function removes(page: Page) {
  const loaded = page.waitForEvent("load", { timeout: 20_000 });
  await remove(page).click();
  await loaded;
  await isProjects(page);
}
async function gone(page: Page) {
  expect(Object.values(await counts(page)).every((n) => n === 0)).toBe(true);
  expect((await keys(page)).filter((k) => k.startsWith("folio.recovery") || k.startsWith("folio.web.lastCopy."))).toEqual([]);
  await expect(main(page).locator("[data-key]")).toHaveCount(0);
}
async function download(page: Page, press: () => Promise<void>) {
  const waiting = page.waitForEvent("download");
  await press();
  const file = await waiting;
  return { name: file.suggestedFilename(), bytes: readFileSync((await file.path())!) };
}
async function secondTab(context: BrowserContext) {
  const page = await context.newPage();
  await page.goto("/");
  await expect(main(page)).toHaveAttribute("aria-label", "Writing Software is open in another tab");
  return page;
}

test("a save that failed with no journal stops it: nothing is removed, and typing goes on", async ({ page }) => {
  await first(page);
  await page.evaluate(() => {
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
      if (w.broken && key.startsWith("folio.recovery")) throw full();
      set.call(this, key, value);
    };
  });
  await type(page, " beta");
  await expect(page.locator(".save-status.error")).toBeVisible();
  const before = await stored(page);
  await openRemove(page);
  expect(await stops(page)).toContain("Your writing in “Tides” could not be saved");
  expect(await stored(page)).toBe(before);
  await closeBoth(page);
  await expect(editor(page)).toContainText("alpha beta");
  await page.evaluate(() => ((window as unknown as { broken: boolean }).broken = false));
  await add(page, " gamma");
  expect(await stored(page)).toContain("alpha beta gamma");
});

for (const kind of ["a journal of a project that is not open", "sections with no header"] as const) {
  test(`${kind} stops it once, is named, and goes into the saved file`, async ({ page }) => {
    const other = await made(page, "Shore");
    await page.evaluate(({ id, entry, headerless }) => {
      const text = JSON.stringify({ id: entry, kind: "section", title: "One", text: "never saved words" });
      if (headerless) localStorage.setItem(`folio.recovery-entry.${id}.${entry}`, text);
      else localStorage.setItem("folio.recovery." + id, `{"id":"${id}","title":"Shore","entries":[${text}]}`);
    }, { ...other, headerless: kind === "sections with no header" });
    await first(page);
    const before = await stored(page);
    await openRemove(page);
    await expect(line(page, "Shore")).toContainText("Has changes that were never saved.");
    expect(await stops(page)).toBe(`“Shore” has changes that were never saved. ${PRESS_AGAIN}`);
    expect(await stored(page)).toBe(before);
    expect((await keys(page)).some((k) => k.startsWith("folio.recovery"))).toBe(true);
    const file = await download(page, () =>
      line(page, "Recovery copies and writing never saved").getByRole("button", { name: "Save a copy" }).click());
    expect(file.name).toBe("Writing Software recovery copies.json");
    expect(file.bytes.toString("utf8")).toContain("never saved words");
    await expect(said(page)).toHaveText("A copy was handed to your browser.");
    await removes(page);
    await gone(page);
  });
}

test("a tab not opened yet, with writing left from before, stops it and says what to do", async ({ page }) => {
  const other = await made(page, "Shore");
  await first(page);
  await page.evaluate(({ id, entry }) => {
    const tides = JSON.parse(localStorage.getItem("personal-word.tabs")!);
    localStorage.setItem("personal-word.tabs", JSON.stringify([...tides, { id, title: "Shore" }]));
    localStorage.setItem("personal-word.restoreTabs", "true");
    const text = JSON.stringify({ id: entry, kind: "section", title: "One", text: "never saved words" });
    localStorage.setItem("folio.recovery." + id, `{"id":"${id}","title":"Shore","entries":[${text}]}`);
  }, other);
  await page.reload();
  await expect(editor(page)).toContainText("alpha");
  const before = await stored(page);
  await openRemove(page);
  const said = await stops(page);
  expect(said).toContain("Shore");
  expect(said).toContain("Open that project's tab, then try again.");
  expect(await stored(page)).toBe(before);
});

test("a letter still being composed stops it", async ({ page }) => {
  await first(page);
  await openRemove(page);
  const before = await stored(page);
  await page.evaluate(() => void document.body.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true })));
  expect(await stops(page)).toBe("Finish the letter you are typing, then try again.");
  expect(await stored(page)).toBe(before);
  await expect(page.locator("#root")).not.toHaveAttribute("inert");
  await page.evaluate(() => void document.body.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true })));
  await closeBoth(page);
  await add(page, " beta");
});

test("a database another tab keeps busy: after ten seconds nothing is removed and typing works", async ({ page, context }) => {
  await first(page);
  const busy = await context.newPage();
  await openDoor(busy);
  await openRemove(page);
  await expect(line(page, "Tides")).toBeVisible();
  const before = await counts(page);
  await busy.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open("folio-web");
      request.onsuccess = () => resolve(request.result);
    });
    const store = db.transaction(["projects"], "readwrite").objectStore("projects");
    const w = window as unknown as { done?: boolean };
    const spin = () => {
      if (!w.done) store.count().onsuccess = spin;
    };
    spin();
  });
  const pressed = Date.now();
  expect(await stops(page)).toBe(BLOCKED);
  expect(Date.now() - pressed).toBeGreaterThan(9_000);
  await expect(page.locator("#root")).not.toHaveAttribute("inert");
  await busy.evaluate(() => ((window as unknown as { done: boolean }).done = true));
  // The clear that waited was called off with its transaction: it does not run now that the way is free.
  await page.waitForTimeout(1500);
  expect(await counts(page)).toEqual(before);
  await closeBoth(page);
  await add(page, " beta");
});

test("a clear that fails removes nothing at all, and another tab can still take over", async ({ page, context }) => {
  await first(page);
  const other = await secondTab(context);
  await openRemove(page);
  await expect(line(page, "Tides")).toBeVisible();
  const before = await stored(page);
  await page.evaluate(() => {
    const clear = IDBObjectStore.prototype.clear;
    IDBObjectStore.prototype.clear = function () {
      // Some stores are already being cleared by then.
      if (this.name === "snapshots") throw new DOMException("The store refused.", "UnknownError");
      return clear.call(this);
    };
  });
  expect(await stops(page)).toBe("Nothing was removed: The store refused.");
  expect(await stored(page)).toBe(before);
  await closeBoth(page);
  await add(page, " beta");
  await button(other, "Use it here").click();
  await isProjects(other);
});

test("after the removal the browser holds nothing, and the other tab loads anew", async ({ page, context }) => {
  const aside = await made(page, "Old draft");
  await page.evaluate(async (id) => {
    await window.door.webHome.setAside(id);
    await window.door.webHome.keepRecoveryCopy({
      format: "personal-word-recovery-copy", version: 1, of: "journal", projectId: id,
      keptAt: new Date().toISOString(), key: "folio.recovery." + id, header: "kept words", entries: {},
    });
    localStorage.setItem("unrelated.key", "stays");
    localStorage.setItem("personal-word.templates", JSON.stringify([
      {
        id: "kept", name: "My kept template", description: "", custom: true, settings: {},
        sections: [{ title: "One", content: { type: "doc", content: [{ type: "paragraph" }] } }],
      },
    ]));
    const fonts = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open("personal-word.fonts", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("fonts", { keyPath: "meta.id" });
      request.onsuccess = () => resolve(request.result);
    });
    await new Promise((resolve) => {
      const t = fonts.transaction("fonts", "readwrite");
      const meta = { id: "kept-regular", family: "Kept Face", style: "regular", fileName: "kept.ttf", format: "ttf" };
      t.objectStore("fonts").put({ meta, bytes: new Uint8Array([1, 2, 3]) });
      t.oncomplete = resolve;
    });
    fonts.close();
    await (await caches.open("ws-test")).put("/kept", new Response("x"));
  }, aside.id);
  await first(page);
  const other = await secondTab(context);
  await other.evaluate(() => void ((window as unknown as { same: boolean }).same = true));
  await openRemove(page);
  await expect(line(page, "Old draft")).toContainText("In Recently deleted.");
  await expect(line(page, "Tides")).toContainText("No copy has been saved.");
  expect((await counts(page)).setAsideJournals).toBe(1);
  const draft = await download(page, () => line(page, "Old draft").getByRole("button", { name: "Save a copy" }).click());
  expect(draft.name).toContain("Old draft");
  await expect(line(page, "Old draft")).toContainText(HANDED);
  const file = await download(page, () =>
    line(page, "Recovery copies and writing never saved").getByRole("button", { name: "Save a copy" }).click());
  expect(file.bytes.toString("utf8")).toContain("kept words");
  await removes(page);
  await gone(page);
  expect(await page.evaluate(() => localStorage.getItem("unrelated.key"))).toBe("stays");
  // Nothing left names a project or holds a template: the app has only written its own fresh settings.
  const left = await page.evaluate(() => JSON.stringify(Object.entries(localStorage)));
  for (const word of ["Tides", "Old draft", "My kept template", "kept words", aside.id]) expect(left).not.toContain(word);
  // The page that loads anew may keep its own files again for use with no network.
  expect(await page.evaluate(() => caches.keys())).not.toContain("ws-test");
  expect(await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open("personal-word.fonts");
      request.onsuccess = () => resolve(request.result);
    });
    return new Promise((resolve) => {
      const request = db.transaction("fonts").objectStore("fonts").count();
      request.onsuccess = () => resolve(request.result);
    });
  })).toBe(0);
  // The other tab loads anew a moment later, and finds nothing; this one keeps the writing.
  await expect.poll(() => other.evaluate(() => (window as unknown as { same?: boolean }).same === true).catch(() => true),
    { timeout: 15_000 }).toBe(false);
  await expect(main(other)).toHaveAttribute("aria-label", "Writing Software is open in another tab");
  await expect(other.getByRole("listitem")).toHaveCount(0);
  await isProjects(page);
});

test("a handed copy is never called safe, and a later change is said, also one typed while it was packed", async ({ page }) => {
  await first(page);
  await openRemove(page);
  const copy = () => line(page, "Tides").getByRole("button", { name: "Save a copy" }).click();
  await download(page, copy);
  await expect(said(page)).toHaveText("A copy was handed to your browser.");
  await expect(line(page, "Tides")).toContainText(HANDED);
  await expect(line(page, "Tides")).not.toContainText("changed the project since");
  expect((await dialog(page).textContent())!).not.toMatch(/safe|backed up|protected/i);
  await closeBoth(page);
  await add(page, " beta");
  await openRemove(page);
  await expect(line(page, "Tides")).toContainText("You have changed the project since.");

  // Now one whose packing is held while the writer goes on.
  await page.evaluate(() => {
    const w = window as unknown as { letGo(): void };
    const digest = crypto.subtle.digest.bind(crypto.subtle);
    const held = new Promise<void>((resolve) => (w.letGo = resolve));
    let holding = true;
    crypto.subtle.digest = async (...args: Parameters<typeof digest>) => {
      if (holding) {
        holding = false;
        await held;
      }
      return digest(...args);
    };
  });
  const waiting = page.waitForEvent("download");
  await copy();
  await expect(said(page)).toHaveText("Making a copy…");
  // Removing now would load the page anew and take the copy with it.
  await remove(page).click();
  await expect(said(page)).toHaveText(AT_WORK);
  expect((await counts(page)).projects).toBe(1);
  await closeBoth(page);
  await add(page, " gamma");
  await page.evaluate(() => (window as unknown as { letGo(): void }).letGo());
  await waiting;
  await openRemove(page);
  await expect(line(page, "Tides")).toContainText(HANDED);
  await expect(line(page, "Tides")).toContainText("You have changed the project since.");
});

/** Until letGo(), a complete project waits at its first digest, and any other file where its bytes are read. */
const holdPacking = (page: Page) => page.evaluate(() => {
  const w = window as unknown as { letGo(): void };
  const digest = crypto.subtle.digest.bind(crypto.subtle);
  const held = new Promise<void>((resolve) => (w.letGo = resolve));
  crypto.subtle.digest = async (...args: Parameters<typeof digest>) => (await held, digest(...args));
  const bytes = Blob.prototype.arrayBuffer;
  Blob.prototype.arrayBuffer = async function () {
    await held;
    return bytes.call(this);
  };
});
const letGo = (page: Page) => page.evaluate(() => (window as unknown as { letGo(): void }).letGo());

for (const [what, item] of [["a complete project", "Complete project (.pwproject)"], ["a Word file", /word/i]] as const) {
  test(`${what} still being made from the Export menu stops it, and the file arrives`, async ({ page }) => {
    await first(page);
    await holdPacking(page);
    await page.locator(".topbar").getByRole("button", { name: "Export", exact: true }).click();
    const arrives = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: item }).first().click();
    await openRemove(page);
    await expect(line(page, "Tides")).toBeVisible();
    const before = await stored(page);
    expect(await stops(page)).toBe(AT_WORK);
    expect(await stored(page)).toBe(before);
    await letGo(page);
    await (await arrives).path();
    await removes(page);
    await gone(page);
  });
}

test("a project still being brought in stops it, and is named once it is there", async ({ page }) => {
  const { id } = await made(page, "Shore");
  const file = await page.evaluate(async (id) => JSON.stringify(await window.door.webHome.loadRaw(id)), id);
  await page.goto("/");
  await isProjects(page);
  await page.evaluate(() => {
    const text = File.prototype.text;
    const held = new Promise<void>((resolve) => ((window as unknown as { letGo(): void }).letGo = resolve));
    File.prototype.text = async function () {
      await held;
      return text.call(this);
    };
  });
  await page.locator("#import-project-json").setInputFiles({ name: "p.json", mimeType: "application/json", buffer: Buffer.from(file) });
  await openRemove(page);
  await expect(line(page, "Shore")).toBeVisible();
  expect(await stops(page)).toBe(AT_WORK);
  expect((await counts(page)).projects).toBe(1);
  await letGo(page);
  await expect.poll(async () => (await counts(page)).projects).toBe(2);
  // It opens under Settings, which is drawn anew without the dialog.
  await expect(editor(page)).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
  await closeSettings(page);
  await openRemove(page);
  await expect(line(page, "Shore (recovered)")).toBeVisible();
  await removes(page);
  await gone(page);
});

test("a complete project still being opened stops it", async ({ page }) => {
  await first(page);
  await openRemove(page);
  const file = await download(page, () => line(page, "Tides").getByRole("button", { name: "Save a copy" }).click());
  await closeBoth(page);
  await page.goto("/");
  await isProjects(page);
  await holdPacking(page);
  await page.locator("#import-project-json").setInputFiles({ name: "Tides.pwproject", mimeType: "application/zip", buffer: file.bytes });
  await openRemove(page);
  await expect(line(page, "Tides")).toBeVisible();
  expect(await stops(page)).toBe(AT_WORK);
  expect((await counts(page)).projects).toBe(1);
  await letGo(page);
  await expect(page.getByText("You already have this.")).toBeVisible();
});

test("a picture still being stored stops it, and none of its bytes stay behind", async ({ page }) => {
  await first(page);
  await holdPacking(page);
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 2;
    canvas.getContext("2d")!.fillRect(0, 0, 1, 1);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  const chooser = page.waitForEvent("filechooser");
  await insertAction(page, "Insert image");
  await (await chooser).setFiles({ name: "dot.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  const alt = page.getByRole("textbox", { name: "Image alternative text" });
  await alt.fill("A dot");
  await alt.press("Enter");
  await openRemove(page);
  await expect(line(page, "Tides")).toBeVisible();
  expect(await stops(page)).toBe(AT_WORK);
  await letGo(page);
  await expect.poll(async () => (await counts(page)).assets).toBe(1);
  await removes(page);
  await gone(page);
});

test("a copy that another tab is making is finished before that tab loads anew", async ({ page, context }) => {
  await first(page);
  const other = await secondTab(context);
  await holdPacking(other);
  const arrives = other.waitForEvent("download");
  await other.getByRole("button", { name: "Save a copy" }).click();
  await expect(other.getByRole("status")).toHaveText("Making a copy…");
  await openRemove(page);
  await removes(page);
  await other.waitForTimeout(5000);
  await letGo(other);
  await (await arrives).path();
  await expect(other.getByRole("listitem")).toHaveCount(0);
});

test("a stop gives the pressed button the focus back; a double click or a held key is no second press", async ({ page, browserName }) => {
  const { id, entry } = await made(page, "Shore");
  await page.evaluate(({ id, entry }) => {
    const text = JSON.stringify({ id: entry, kind: "section", title: "One", text: "never saved words" });
    localStorage.setItem("folio.recovery." + id, `{"id":"${id}","title":"Shore","entries":[${text}]}`);
  }, { id, entry });
  await page.goto("/");
  await isProjects(page);
  await openRemove(page);
  await expect(line(page, "Shore")).toBeVisible();
  await remove(page).focus();
  await page.keyboard.down("Enter");
  await expect(said(page)).toContainText(PRESS_AGAIN);
  await expect(remove(page)).toBeFocused();
  // Held down: the browser sends the key again and again.
  for (let i = 0; i < 5; i++) await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await page.waitForTimeout(500);
  expect((await counts(page)).projects).toBe(1);
  await page.keyboard.press(browserName === "webkit" ? "Alt+Tab" : "Tab");
  await expect(dialog(page).getByRole("button", { name: "Close", exact: true })).toBeFocused();
  // The second click of a double click, however quick the stop was.
  await remove(page).dispatchEvent("click", { detail: 2 });
  await page.waitForTimeout(500);
  expect((await counts(page)).projects).toBe(1);
  await removes(page);
  await gone(page);
});

test("words that could be kept nowhere count as a change since the last copy", async ({ page }) => {
  await first(page);
  await openRemove(page);
  await download(page, () => line(page, "Tides").getByRole("button", { name: "Save a copy" }).click());
  await expect(said(page)).toHaveText("A copy was handed to your browser.");
  await closeBoth(page);
  await page.evaluate(() => {
    const full = () => new DOMException("The quota has been exceeded.", "QuotaExceededError");
    IDBObjectStore.prototype.put = () => { throw full(); };
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.startsWith("folio.recovery")) throw full();
      set.call(this, key, value);
    };
  });
  await type(page, " beta");
  await expect(page.locator(".save-status.error")).toBeVisible();
  await openRemove(page);
  await expect(line(page, "Tides")).toContainText("You have changed the project since.");
});

test("a rename that could not be saved: no copy without it, and another project of the new name is copied", async ({ page }) => {
  await made(page, "New");
  await first(page, "Old");
  await openRemove(page);
  await download(page, () => line(page, "Old").getByRole("button", { name: "Save a copy" }).click());
  await expect(line(page, "Old")).not.toContainText("You have changed the project since.");
  await closeBoth(page);
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => { throw new DOMException("The quota has been exceeded.", "QuotaExceededError"); };
  });
  await type(page, " beta");
  await page.locator(".project-switch").click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("New");
  await page.keyboard.press("Enter");
  await expect(page.locator(".project-switch")).toHaveText("New");
  await expect(page.locator(".save-status.error")).toBeVisible();
  await openRemove(page);
  await expect(line(page, "Old")).toContainText("You have changed the project since.");
  await line(page, "Old").getByRole("button", { name: "Save a copy" }).click();
  await expect(said(page)).toContainText("Your latest changes are not saved yet, so the copy would miss them: Your writing in “New” could not be saved");
  const healthy = await download(page, () => line(page, "New").getByRole("button", { name: "Save a copy" }).click());
  expect(healthy.name).toBe("New.pwproject");
  await expect(said(page)).toHaveText("A copy was handed to your browser.");
});

test("a comment still being typed does not hold up the removal the writer asked for", async ({ page }) => {
  await first(page);
  await editor(page).evaluate((el) => getSelection()!.selectAllChildren(el.querySelector("p")!));
  await button(page, "Comment on selection").click();
  await page.getByRole("textbox", { name: "Comment", exact: true }).fill("half a remark");
  // Playwright answers a question nobody listens to by itself.
  const asked: string[] = [];
  page.on("dialog", (dialog) => {
    asked.push(dialog.type());
    void dialog.accept();
  });
  await openRemove(page);
  await removes(page);
  await gone(page);
  expect(asked).toEqual([]);
});

test("the Saved popover says what became of the last copy, and nothing more", async ({ page }) => {
  await first(page);
  const popover = page.getByRole("dialog", { name: "Storage health" });
  // The long "Last copy" line arrives after the popover has opened: it must still end up inside the window.
  const inside = () => expect.poll(async () => {
    const box = (await popover.boundingBox())!;
    return box.x >= 0 && box.x + box.width <= page.viewportSize()!.width;
  }).toBe(true);
  const rows = () => popover.locator(".row").evaluateAll((all) => all.map((row) =>
    [...row.children].map((c) => c.textContent).join(" | ") || row.textContent));
  await page.locator(".save-status").click();
  await expect.poll(rows).toEqual([
    expect.stringMatching(/^Last saved \| /), "Storage check | Passed", "Last copy | No copy has been saved.",
    "Last backup | Off", "Show in Finder",
  ]);
  await inside();
  await page.keyboard.press("Escape");
  await openRemove(page);
  await download(page, () => line(page, "Tides").getByRole("button", { name: "Save a copy" }).click());
  await closeBoth(page);
  await page.locator(".save-status").click();
  await expect(popover).toContainText(/Last copyA copy was handed to your browser on [^.]+\.Last backup/);
  await page.keyboard.press("Escape");
  await add(page, " beta");
  await page.locator(".save-status").click();
  await expect(popover).toContainText("You have changed the project since.");
  await inside();
  expect((await popover.textContent())!).not.toMatch(/safe|backed up|protected|Readable copy|Safety copy/i);
});

test("with the Saved popover open, keys do not replace the selected words", async ({ page }) => {
  await first(page);
  const select = () => editor(page).evaluate((el) => {
    (el as HTMLElement).focus();
    getSelection()!.selectAllChildren(el.querySelector("p:last-child")!);
  });
  const popover = page.getByRole("dialog", { name: "Storage health" });
  for (const how of ["pointer", "on the popover itself"] as const) {
    await select();
    await page.locator(".save-status").click();
    await expect(popover).toContainText("Passed");
    // The mark keeps the focus, so its keys go to the guard for the whole page (components/keepKeyFromText.ts).
    await expect(page.locator(".save-status")).toBeFocused();
    if (how === "on the popover itself") await popover.locator(".row").first().click();
    for (const key of ["q", "Backspace", "Enter"]) await page.keyboard.press(key);
    await expect(editor(page)).toHaveText("alpha");
    await page.keyboard.press("Escape");
    await expect(popover).toHaveCount(0);
  }
});

test("the browser is asked once to keep the writing, and its answer is stored", async ({ page }) => {
  await page.addInitScript(() => {
    StorageManager.prototype.persist = async () => {
      localStorage.setItem("test.asked", String(Number(localStorage.getItem("test.asked") ?? 0) + 1));
      return true;
    };
  });
  const asked = () => page.evaluate(() => localStorage.getItem("test.asked"));
  await first(page);
  await add(page, " beta");
  await add(page, " gamma");
  await expect.poll(async () => (await database(page)).meta).toEqual(["granted"]);
  expect(await asked()).toBe("1");
  await page.reload();
  await isProjects(page);
  await page.locator("[data-key]", { hasText: "Tides" }).first().click();
  await add(page, " delta");
  expect(await asked()).toBe("1");
});

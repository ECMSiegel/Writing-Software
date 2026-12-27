import { type Browser, expect, type Page, test } from "@playwright/test";
import { create } from "../tests/pages-helpers";
import { keepBusy, letBusyGo } from "./busy";
import { openDoor } from "./door";
import {
  addPdf, bring, closeTab, dialog, editor, exported, losePdf, notice, offered, profile, projects, saved, snapshot, type,
} from "./carry-pages";

// O9: a complete file made in one browser profile, opened in another and brought back, all through the page.
// Set PW_BROWSER=webkit for the same cases in WebKit.

async function openVersion(page: Page, name: RegExp) {
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await page.locator(".versions").getByRole("button", { name }).first().click();
  await expect(page.locator(".version-pages")).toBeVisible();
}

/** Every row the browser holds of the web version, by store. */
const stores = (page: Page) =>
  page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((done) => {
      const request = indexedDB.open("folio-web");
      request.onsuccess = () => done(request.result);
    });
    const names = ["projects", "entries", "blobs", "history", "snapshots", "assets"];
    const out: Record<string, string[]> = {};
    for (const name of names) {
      const rows: unknown[] = await new Promise((done) => {
        const request = db.transaction(name).objectStore(name).getAll();
        request.onsuccess = () => done(request.result);
      });
      out[name] = rows.map((row) => JSON.stringify(row, (_k, v) => (v instanceof Uint8Array ? Array.from(v) : v))).sort();
    }
    db.close();
    return out;
  });

test("a project goes to a second browser and back, with History joined to the writing", async ({ browser, baseURL }) => {
  const a = await profile(browser, baseURL);
  await create(a, "Tides");
  await type(a, "Words.");
  await snapshot(a, "First draft");
  await type(a, " More.");
  const first = await exported(a);

  const b = await profile(browser, baseURL);
  await bring(b, first);
  await expect(editor(b)).toHaveText("Words. More.");
  await type(b, " There.");
  await snapshot(b, "From there");
  await type(b, " Again.");
  const second = await exported(b);

  // Open in a tab here: told to close it, and offered Keep both only.
  await bring(a, second);
  await expect(dialog(a)).toContainText("“Tides” is open in a tab. Close the tab and open this file again to replace it.");
  expect(await offered(a)).toEqual(["Cancel", "Keep both"]);
  await dialog(a).getByRole("button", { name: "Cancel" }).click();

  await closeTab(a);
  await bring(a, second);
  await expect(dialog(a)).toContainText("This file holds newer writing than what is here.");
  expect(await offered(a)).toEqual(["Cancel", "Replace", "Keep both"]);
  await dialog(a).getByRole("button", { name: "Replace" }).click();
  await expect(editor(a)).toHaveText("Words. More. There. Again.");
  await expect(notice(a)).toContainText("Replaced Tides with the newer copy. What was here is kept in History as “Before replacing with a carried copy”.");

  // A version that came with the file restores here, and is of this section.
  await openVersion(a, /From there/);
  await expect(a.locator(".version-pages")).not.toContainText("This section was removed.");
  await a.getByRole("button", { name: "Restore this version" }).click();
  await expect(editor(a)).toHaveText("Words. More. There.");
  await saved(a);

  // Compare and Restore this section, on the version made before the trip: the same section, not a second one.
  await a.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await expect(a.locator(".versions")).toContainText("Before replacing with a carried copy");
  await a.locator(".versions").getByRole("button", { name: /First draft/ }).first().click();
  await expect(a.locator(".version-pages")).not.toContainText("This section was removed.");
  await a.locator(".revision-comparison").getByRole("button", { name: "Restore this section" }).click();
  await expect(editor(a)).toHaveText("Words.");
  await expect(a.locator('.sidebar-groups [data-group="manuscript"] .entry-row')).toHaveCount(1);
  await saved(a);

  // Back again the other way: A's writing goes to B, which has not moved, so B may replace.
  const third = await exported(a);
  await closeTab(b);
  await bring(b, third);
  expect(await offered(b)).toEqual(["Cancel", "Replace", "Keep both"]);
  await dialog(b).getByRole("button", { name: "Replace" }).click();
  await expect(editor(b)).toHaveText("Words.");

  // Typed in both: Keep both only, and the copy's versions are its own.
  await type(b, " Theirs.");
  const fourth = await exported(b);
  await type(a, " Mine.");
  await closeTab(a);
  await bring(a, fourth);
  expect(await offered(a)).toEqual(["Cancel", "Keep both"]);
  await expect(dialog(a)).toContainText("This file and what is here differ.");
  await dialog(a).getByRole("button", { name: "Keep both" }).click();
  await expect(editor(a)).toHaveText("Words. Theirs.");
  await expect(a.getByRole("button", { name: "Tides copy", exact: true }).first()).toBeVisible();
  // The same file once more: the copy just made is it.
  await saved(a);
  await bring(a, fourth);
  await expect(dialog(a)).toContainText("You already have this.");
  await dialog(a).getByRole("button", { name: "Cancel" }).click();
  // The one here is untouched.
  await a.locator("[data-key]", { hasText: /^Tides(?! copy)/ }).first().click();
  await expect(editor(a)).toHaveText("Words. Mine.");

  // Replace after Keep both: the copy's writing goes back to B, which has not moved since it made the file.
  await projects(a);
  await a.locator("[data-key]", { hasText: "Tides copy" }).first().click();
  await type(a, " Copy.");
  const fifth = await exported(a);
  await closeTab(b);
  await bring(b, fifth);
  expect(await offered(b)).toEqual(["Cancel", "Replace", "Keep both"]);
  await dialog(b).getByRole("button", { name: "Replace" }).click();
  await expect(editor(b)).toHaveText("Words. Theirs. Copy.");
  // And after Replace too, though History now holds the safety copy beside what the file holds.
  await saved(b);
  await closeTab(b, "Tides copy");
  await bring(b, fifth);
  await expect(dialog(b)).toContainText("You already have this.");
  expect(await offered(b)).toEqual(["Cancel"]);
  await dialog(b).getByRole("button", { name: "Cancel" }).click();
  await b.locator("[data-key]", { hasText: "Tides copy" }).first().click();
  await expect(editor(b)).toHaveText("Words. Theirs. Copy.");
  await b.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await b.locator(".versions").getByRole("button", { name: /First draft/ }).first().click();
  await expect(b.locator(".version-pages")).not.toContainText("This section was removed.");
  await b.locator(".revision-comparison").getByRole("button", { name: "Restore this section" }).click();
  await expect(editor(b)).toHaveText("Words.");
  await expect(b.locator('.sidebar-groups [data-group="manuscript"] .entry-row')).toHaveCount(1);

  // Last, because a whole version brings its title back with it: the copy's own version restores there.
  await openVersion(a, /First draft/);
  await a.getByRole("button", { name: "Restore this version" }).click();
  await expect(editor(a)).toHaveText("Words.");
  await saved(a);
});

test("a file with nothing typed in it is what is here, also with a fragment whose section is gone", async ({ browser, baseURL }) => {
  const a = await profile(browser, baseURL);
  await create(a, "Tides");
  await type(a, "Opening.");
  await a.locator('.sidebar-group[data-group="manuscript"] .group-heading').hover();
  await a.getByRole("button", { name: "New section", exact: true }).click();
  await a.getByLabel("Title", { exact: true }).fill("Second");
  await a.getByRole("button", { name: "Save", exact: true }).click();
  await editor(a).fill("A line to cut.");
  await saved(a);
  await editor(a).press("ControlOrMeta+a");
  await a.getByRole("button", { name: "Move to Fragments", exact: true }).click();
  await saved(a);
  await snapshot(a, "With the second section");
  await a.getByRole("button", { name: "Delete section", exact: true }).click();
  await saved(a);
  const first = await exported(a);

  const b = await profile(browser, baseURL);
  await bring(b, first);
  await expect(editor(b)).toBeVisible();
  const second = await exported(b);

  await bring(a, second);
  await expect(dialog(a)).toContainText("You already have this.");
  expect(await offered(a)).toEqual(["Cancel"]);
});

test("a PDF the project lost is named, in an empty browser and after Replace", async ({ browser, baseURL }) => {
  const a = await profile(browser, baseURL);
  await create(a, "Tides");
  await type(a, "Words.");
  await addPdf(a);
  await losePdf(a);
  const first = await exported(a);

  const b = await profile(browser, baseURL);
  await bring(b, first);
  await expect(notice(b)).toContainText("The project itself lacked: paper.pdf.");
  await expect(editor(b)).toBeVisible();
  await type(b, " There.");
  const second = await exported(b);

  await closeTab(a);
  await bring(a, second);
  await expect(dialog(a).locator(".choice-row")).toContainText("paper.pdf");
  await expect(dialog(a).locator(".choice-row")).toContainText("not in the file");
  await dialog(a).getByRole("button", { name: "Replace" }).click();
  await expect(notice(a)).toContainText("The project itself lacked: paper.pdf.");
  await expect(editor(a)).toHaveText("Words. There.");
});

/** "Tides" as it is after a trip to another browser, where a word was typed. */
async function fromThere(browser: Browser, baseURL: string | undefined, file: Buffer): Promise<Buffer> {
  const b = await profile(browser, baseURL);
  await bring(b, file);
  await expect(editor(b)).toBeVisible();
  await type(b, " There.");
  return exported(b);
}

test("Replace is not offered while the project is open in a tab, also when the list of tabs could not be stored", async ({ browser, baseURL }) => {
  const a = await profile(browser, baseURL);
  await create(a, "Tides");
  await type(a, "Words.");
  const second = await fromThere(browser, baseURL, await exported(a));
  await closeTab(a);
  await a.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === "personal-word.tabs") throw new DOMException("full", "QuotaExceededError");
      set.call(this, key, value);
    };
  });
  await a.locator("[data-key]", { hasText: "Tides" }).first().click();
  await expect(editor(a)).toBeVisible();
  expect(await a.evaluate(() => localStorage.getItem("personal-word.tabs"))).toBe("[]");
  await bring(a, second);
  await expect(dialog(a)).toContainText("“Tides” is open in a tab.");
  expect(await offered(a)).toEqual(["Cancel", "Keep both"]);
});

for (const [button, title] of [["Keep both", "Tides copy"], ["Replace", "Tides"]]) test(`a tab that asks for the writing gets it only once ${button} is done`, async ({ browser, baseURL }) => {
  const a = await profile(browser, baseURL);
  await create(a, "Tides");
  await type(a, "Words.");
  const second = await fromThere(browser, baseURL, await exported(a));
  await closeTab(a);
  await bring(a, second);
  await expect(dialog(a)).toContainText("This file holds newer writing");
  const other = await a.context().newPage();
  await other.goto("/");
  await expect(other.getByRole("listitem")).toHaveCount(1);
  const busy = await a.context().newPage();
  await openDoor(busy);
  await keepBusy(busy);
  await dialog(a).getByRole("button", { name: button }).click();
  await other.getByRole("button", { name: "Use it here", exact: true }).click();
  await other.waitForTimeout(1500);
  await letBusyGo(busy);
  await expect(other.locator("main.library")).toHaveAttribute("aria-label", "Projects");
  await other.locator("[data-key]", { hasText: title }).first().click();
  await expect(editor(other)).toHaveText("Words. There.");
});

/** The last write of the import's transaction, the one over all six stores, fails as on a full disk. */
const fillTheDisk = (page: Page) =>
  page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore["put"]>) {
      if (this.name === "snapshots" && this.transaction.objectStoreNames.length === 6)
        throw new DOMException("full", "QuotaExceededError");
      return put.apply(this, args);
    };
  });

test("the keyboard stays in the dialog when a Replace stops, and goes back when it is put away", async ({ browser, baseURL }) => {
  const a = await profile(browser, baseURL);
  await create(a, "Tides");
  await type(a, "Words.");
  const first = await exported(a);
  const second = await fromThere(browser, baseURL, first);
  await closeTab(a);
  // Asked for with the keyboard, and put away with it.
  const start = a.getByRole("button", { name: "Start new project" });
  await start.click();
  const chooser = a.waitForEvent("filechooser");
  await a.locator("#create-panel").getByRole("button", { name: /^Recover from/ }).press("Enter");
  await (await chooser).setFiles({ name: "Tides.pwproject", mimeType: "application/zip", buffer: second });
  await expect(dialog(a)).toBeVisible();
  await a.keyboard.press("Escape");
  await expect(dialog(a)).toHaveCount(0);
  await expect(start).toBeFocused();

  await bring(a, second);
  const replace = dialog(a).getByRole("button", { name: "Replace" });
  await expect(replace).toBeVisible();
  // Words no save has seen, left while the question was on screen.
  await a.evaluate(() => {
    const id = Object.keys(localStorage).find((k) => k.startsWith("folio.carry.sync."))!.slice("folio.carry.sync.".length);
    localStorage.setItem(`folio.recovery-entry.${id}.x`, "{}");
  });
  await replace.focus();
  await a.keyboard.press("Enter");
  await expect(dialog(a).locator(".dialog-result")).toContainText("replaced");
  await expect(replace).toBeFocused();
});

test("a write that fails at the last step leaves every store as it was", async ({ browser, baseURL }) => {
  const a = await profile(browser, baseURL);
  await create(a, "Tides");
  await type(a, "Words.");
  await snapshot(a, "First draft");
  const first = await exported(a);

  const b = await profile(browser, baseURL);
  await fillTheDisk(b);
  await bring(b, first);
  await expect(notice(b)).toContainText("Nothing was imported. This browser has no room left to save.");
  for (const [name, rows] of Object.entries(await stores(b))) expect(rows, name).toEqual([]);
  await b.reload();
  await bring(b, first);
  await expect(editor(b)).toBeVisible();
  await type(b, " There.");
  await snapshot(b, "From there");
  const second = await exported(b);

  await closeTab(a);
  const before = await stores(a);
  await fillTheDisk(a);
  await bring(a, second);
  await dialog(a).getByRole("button", { name: "Replace" }).click();
  await expect(dialog(a).locator(".dialog-result")).toContainText("Nothing was replaced. This browser has no room left to save.");
  await a.reload();
  const after = await stores(a);
  // The safety copy is the one thing more: it and the note on each entry that its text is kept for it.
  for (const name of ["entries", "history", "assets"]) expect(after[name], name).toEqual(before[name]);
  expect(after.snapshots.filter((row) => !row.includes("Before replacing with a carried copy"))).toEqual(before.snapshots);
  const bare = (rows: string[]) => rows.map((row) => row.replace(/"archived":(true|false)/g, ""));
  expect(bare(after.projects)).toEqual(bare(before.projects));
});

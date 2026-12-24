import { rmSync } from "node:fs";
import path from "node:path";
import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { openDoor } from "./door";
import { choose, dialog, openRestore, pick, row, tidesWithBackup } from "./restore-pages";

// O16: restoring from a backup folder and deleting for good, in the browser's own database.
// Set PW_BROWSER=webkit for the same cases in WebKit.

const OWN = ["projects", "entries", "blobs", "history", "snapshots", "assets"];
const NO_ROOM = "This browser has no room left to save. Save a copy of your project, then free some space.";

type Rows = Record<string, any[]>;

/** Every row of every store of a project's own, read without the app's code; a file shows as its length. */
const dump = (page: Page): Promise<Rows> =>
  page.evaluate(async (stores) => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open("folio-web");
      request.onsuccess = () => resolve(request.result);
    });
    const t = db.transaction(stores);
    const rows: any[][] = await Promise.all(stores.map((store) => new Promise<any[]>((resolve) => {
      const request = t.objectStore(store).getAll();
      request.onsuccess = () => resolve(request.result);
    })));
    db.close();
    for (const row of rows.flat()) if (row.bytes) row.bytes = row.bytes.length;
    return Object.fromEntries(stores.map((store, i) => [store, rows[i]]));
  }, OWN);

const of = (rows: Rows, id: string): Rows =>
  Object.fromEntries(OWN.map((s) => [s, rows[s].filter((r) => (s === "projects" ? r.id : r.projectId) === id)]));

const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor" }).first();
const notice = (page: Page) => page.locator(".notice");
const said = (page: Page) => dialog(page).getByRole("status");

test("a backup folder chosen in the picker comes back as a new project, with its picture, page and PDFs", async ({ page }, info) => {
  const backup = await tidesWithBackup(page, info.outputPath());
  const before = await dump(page);
  await openRestore(page);
  await pick(page, backup.folder);
  await expect(notice(page)).toContainText('Restored as "Tides (recovered)".', { timeout: 25_000 });
  await expect(dialog(page)).toHaveCount(0);
  await expect(editor(page)).toContainText("Keep this.");
  await expect(editor(page).locator("img")).toHaveJSProperty("naturalWidth", 1);

  const after = await dump(page);
  const restored = after.projects.find((p) => p.title === "Tides (recovered)").id;
  expect(restored).not.toBe(backup.id);
  expect(of(after, restored).assets.map((a) => a.id).sort()).toEqual([backup.picture, backup.page, ...backup.pdfs].sort());
  // What was here, the project the backup was made from, is as it was.
  expect(of(after, backup.id)).toEqual(of(before, backup.id));
  await openDoor(page);
  const pdfs = await page.evaluate(
    async ({ id, pdfs }) => Promise.all(pdfs.map(async (pdf) => (await window.door.storage.readPdf(id, pdf)).bytes.length)),
    { id: restored, pdfs: backup.pdfs });
  expect(pdfs.every((length) => length > 20)).toBe(true);
});

test("a folder missing a picture is refused in the dialog's own line, and nothing is created", async ({ page }, info) => {
  const backup = await tidesWithBackup(page, info.outputPath());
  rmSync(path.join(backup.folder, "attachments", `${backup.picture}.png`));
  const before = await dump(page);
  await openRestore(page);
  await pick(page, backup.folder);
  await expect(said(page)).toHaveText("This backup is missing 1 picture, so it cannot be restored. Nothing was created.");
  await expect(said(page)).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
  await expect(choose(page)).toBeEnabled();
  expect(await dump(page)).toEqual(before);
  // The X closes it, and the next opening starts without the sentence.
  await dialog(page).getByRole("button", { name: "Close" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await openRestore(page);
  await expect(said(page)).toHaveText("");
});

test("a store that fills up half way is left as it was, and the next try works", async ({ page }, info) => {
  // Full at the first PDF, after the pictures have been written inside the same save.
  await page.addInitScript(() => {
    const w = window as unknown as { full: boolean };
    w.full = false;
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore["put"]>) {
      if (w.full && args[0]?.meta?.mime === "application/pdf") throw new DOMException("full", "QuotaExceededError");
      return put.apply(this, args);
    };
  });
  const backup = await tidesWithBackup(page, info.outputPath());
  const before = await dump(page);
  await openRestore(page);
  await page.evaluate(() => ((window as unknown as { full: boolean }).full = true));
  await pick(page, backup.folder);
  await expect(said(page)).toHaveText(NO_ROOM);
  expect(await dump(page)).toEqual(before);
  await page.evaluate(() => ((window as unknown as { full: boolean }).full = false));
  await pick(page, backup.folder);
  await expect(dialog(page)).toHaveCount(0);
  await expect(editor(page)).toContainText("Keep this.");
});

test("a failure with no sentence of ours is not shown in the browser's words, and nothing is left", async ({ page }, info) => {
  await page.addInitScript(() => {
    const w = window as unknown as { broken: boolean };
    w.broken = false;
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore["put"]>) {
      if (w.broken && args[0]?.meta?.mime === "application/pdf") throw new DOMException("internal detail", "DataError");
      return put.apply(this, args);
    };
  });
  const backup = await tidesWithBackup(page, info.outputPath());
  const before = await dump(page);
  await openRestore(page);
  await page.evaluate(() => ((window as unknown as { broken: boolean }).broken = true));
  await pick(page, backup.folder);
  await expect(said(page)).toHaveText("That did not work.");
  expect(await dump(page)).toEqual(before);
});

// A restore is work: the tab that runs it does not hand the project to another tab, and reload, under it.
const BUSY = "Something is still being stored, exported or imported. Try again when it is done.";
async function otherAsks(context: BrowserContext) {
  const other = await context.newPage();
  await other.goto("/");
  await other.getByRole("button", { name: "Use it here", exact: true }).click();
  return other;
}

test("another tab asking while it reads is told it is busy, and the restore finishes", async ({ page, context }, info) => {
  await page.addInitScript(() => {
    const w = window as unknown as { read?: () => void };
    const read = File.prototype.arrayBuffer;
    const gate = new Promise<void>((resolve) => (w.read = resolve));
    File.prototype.arrayBuffer = async function () {
      await gate;
      return read.call(this);
    };
  });
  const backup = await tidesWithBackup(page, info.outputPath());
  await openRestore(page);
  await pick(page, backup.folder);
  await expect(said(page)).toHaveText("Restoring…");
  const other = await otherAsks(context);
  await expect(other.getByText(BUSY)).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => (window as unknown as { read(): void }).read());
  await expect(notice(page)).toContainText('Restored as "Tides (recovered)".', { timeout: 25_000 });
});

test("a folder choice counts from the press, and no longer once it is cancelled", async ({ page, context }, info) => {
  await tidesWithBackup(page, info.outputPath());
  await openRestore(page);
  const chooser = page.waitForEvent("filechooser");
  await choose(page).click();
  await chooser;
  const other = await otherAsks(context);
  await expect(other.getByText(BUSY)).toBeVisible({ timeout: 20_000 });
  // What a browser says when the chooser is closed with nothing chosen.
  await page.locator('input[type="file"][aria-label="Backup folder"]').dispatchEvent("cancel");
  await other.getByRole("button", { name: "Use it here", exact: true }).click();
  await expect(other.locator("main.library")).toHaveAttribute("aria-label", "Projects");
});

test("while it reads, the dialog says so and its buttons rest", async ({ page }, info) => {
  await page.addInitScript(() => {
    const w = window as unknown as { read?: () => void };
    const read = File.prototype.arrayBuffer;
    const gate = new Promise<void>((resolve) => (w.read = resolve));
    File.prototype.arrayBuffer = async function () {
      await gate;
      return read.call(this);
    };
  });
  const backup = await tidesWithBackup(page, info.outputPath());
  await openRestore(page);
  await pick(page, backup.folder);
  await expect(said(page)).toHaveText("Restoring…");
  await expect(choose(page)).toBeDisabled();
  await expect(dialog(page).getByRole("button", { name: "Close" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeVisible();
  await page.evaluate(() => (window as unknown as { read: () => void }).read());
  await expect(dialog(page)).toHaveCount(0);
  await expect(notice(page)).toContainText('Restored as "Tides (recovered)".', { timeout: 25_000 });
});

test("deleting a restored project for good leaves no row of it, and every row of the other", async ({ page }, info) => {
  const backup = await tidesWithBackup(page, info.outputPath());
  await openRestore(page);
  await pick(page, backup.folder);
  await expect(dialog(page)).toHaveCount(0);
  await expect(editor(page)).toContainText("Keep this.");
  await page.getByRole("button", { name: "Snapshot", exact: true }).click();
  await page.getByLabel("Snapshot name").fill("Kept");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Snapshot name")).toHaveCount(0);
  await editor(page).click();
  await page.keyboard.type("More. ");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Projects", exact: true }).first().click();
  const before = await dump(page);
  const gone = before.projects.find((p) => p.title === "Tides (recovered)").id;
  for (const store of OWN) expect(of(before, gone)[store].length, store).toBeGreaterThan(0);
  await row(page, "Tides (recovered)").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Move to Recently deleted", exact: true }).click();
  await page.getByRole("button", { name: "Recently deleted (1)" }).click();
  const deleted = page.getByRole("dialog", { name: "Recently deleted" });
  await deleted.getByRole("button", { name: "Delete now" }).click();
  await deleted.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(deleted.getByText("Nothing is in Recently deleted.")).toBeVisible();
  const after = await dump(page);
  for (const store of OWN) expect(of(after, gone)[store], store).toEqual([]);
  expect(of(after, backup.id)).toEqual(of(before, backup.id));

  // A live project is not erased.
  await openDoor(page);
  const refused = await page.evaluate(
    (id) => window.door.webHome.purgeAside(id).then(() => "erased", (e: Error) => e.message), backup.id);
  expect(refused).toBe("This project is no longer in Recently deleted, so it was not erased.");
  expect(of(await dump(page), backup.id)).toEqual(of(before, backup.id));
});

import { readFileSync } from "node:fs";
import { expect, type Locator, type Page, test } from "@playwright/test";
import JSZip from "jszip";
import { openDoor } from "./door";

// Review round 2: what a writer can still do when this browser has no room left. The room is made to run out by
// refusing every write of writing; only the project's own row, which a move to Recently deleted marks, is still taken.
// Chromium's own limit is used too, in the last case. Set PW_BROWSER=webkit for WebKit.

const NO_ROOM =
  "This browser has no room left to save. Free some space on this computer, then try again. " +
  "Until then, export an open project's manuscript as Word or PDF, and copy its unsaved fragments, research notes and comments somewhere safe.";

const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor" }).first();
const alert = (page: Page) => page.getByRole("alert").locator("span").first();
const row = (page: Page, title: string) => page.locator("[data-key]", { hasText: title }).first();
const saved = (page: Page) => expect(page.locator(".save-status")).toHaveText("Saved");

/** Full while `test.full` is set in localStorage, which lasts over a reload. */
const canFill = (page: Page) =>
  page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore["put"]>) {
      if (localStorage.getItem("test.full") && ["entries", "blobs", "history", "snapshots", "assets"].includes(this.name))
        throw new DOMException("full", "QuotaExceededError");
      return put.apply(this, args);
    };
  });
const full = (page: Page, on: boolean) =>
  page.evaluate((v) => (v ? localStorage.setItem("test.full", "1") : localStorage.removeItem("test.full")), on);

async function create(page: Page, title: string, words: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await editor(page).click();
  await page.keyboard.type(words);
  await saved(page);
}
const toProjects = (page: Page) => page.getByRole("button", { name: "Projects", exact: true }).first().click();

/** The stored rows of projects and the text of every stored section. */
const stored = (page: Page) =>
  page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((done) => {
      const request = indexedDB.open("folio-web");
      request.onsuccess = () => done(request.result);
    });
    const all = (name: string) => new Promise<any[]>((done) => {
      const request = db.transaction(name).objectStore(name).getAll();
      request.onsuccess = () => done(request.result);
    });
    const projects = (await all("projects")).map((p) => ({ title: p.title as string, aside: !!p.asideAt }));
    const text = (await all("entries")).map((e) => e.data as string).join("");
    db.close();
    return { projects: projects.sort((a, b) => a.title.localeCompare(b.title)), text };
  });

async function exportAs(page: Page, item: RegExp): Promise<Buffer> {
  await page.locator(".topbar").getByRole("button", { name: "Export", exact: true }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: item }).click();
  return readFileSync((await (await download).path())!);
}

test("with no room, the sentence names ways that work: Word, PDF and Markdown, and trying again", async ({ page }) => {
  await canFill(page);
  await page.goto("/");
  await create(page, "Writing", "Before. ");
  await full(page, true);
  await page.keyboard.type("marigold");
  await expect(alert(page)).toContainText(NO_ROOM);
  expect((await stored(page)).text).not.toContain("marigold");
  // Why the sentence does not send anyone to Recently deleted: the list of projects is not left for while words wait.
  await toProjects(page);
  await page.waitForTimeout(500);
  await expect(editor(page)).toContainText("marigold");

  const word = await JSZip.loadAsync(await exportAs(page, /^Word/));
  expect(await word.file("word/document.xml")!.async("string")).toContain("marigold");
  expect((await exportAs(page, /^Markdown \(\.md\)|^Markdown$/)).toString()).toContain("marigold");
  expect((await exportAs(page, /^PDF(?! preview)/)).subarray(0, 5).toString()).toBe("%PDF-");

  await full(page, false);
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await saved(page);
  await expect.poll(async () => (await stored(page)).text).toContain("marigold");
});

test("with no room, a comment, a fragment and a research note can be selected to copy, and the Word file has none of them", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await canFill(page);
  await page.goto("/");
  await create(page, "Writing", "Cut words.");
  await page.keyboard.press("ControlOrMeta+a");
  await page.getByRole("button", { name: "Move to Fragments", exact: true }).click();
  await editor(page).click();
  await page.keyboard.type("Before. ");
  await saved(page);
  await full(page, true);
  await page.keyboard.type("marigold");
  await expect(alert(page)).toContainText(NO_ROOM);
  // What a copy would take; the clipboard itself is left alone.
  const selected = (box: Locator) => box.evaluate((el) => {
    if (el instanceof HTMLTextAreaElement) {
      el.select();
      return el.value.slice(el.selectionStart, el.selectionEnd);
    }
    if (getComputedStyle(el).webkitUserSelect === "none") return "";
    getSelection()!.selectAllChildren(el);
    return getSelection()!.toString();
  });

  await page.keyboard.press("ControlOrMeta+a");
  await page.getByRole("button", { name: "Comment on selection", exact: true }).click();
  await page.keyboard.type("commentword");
  await page.keyboard.press("Enter");
  expect(await selected(page.locator(".comment-text"))).toBe("commentword");

  await page.locator('.sidebar-group[data-group="fragments"] .entry-row').first().click();
  const fragment = page.getByRole("textbox", { name: /^Writing editor/ }).filter({ hasText: "Cut words." });
  await fragment.click();
  await page.keyboard.type("fragmentword");
  expect(await selected(fragment)).toContain("fragmentword");

  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.getByRole("navigation", { name: "Research sections" }).getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Add note" }).click();
  await page.getByPlaceholder("Write a note").fill("noteword");
  expect(await selected(page.getByPlaceholder("Write a note"))).toBe("noteword");

  const word = await JSZip.loadAsync(await exportAs(page, /^Word/));
  const all = (await Promise.all(Object.values(word.files).map((f) => f.async("string")))).join("");
  expect(all).toContain("marigold");
  expect(all).not.toMatch(/(comment|fragment|note)word/);
});

test("with no room, another project still goes to Recently deleted; the one with unsaved words does not", async ({ page }) => {
  page.on("dialog", (dialog) => void dialog.accept()); // the browser's own question before a reload
  await canFill(page);
  await page.goto("/");
  await create(page, "Old", "Old words.");
  await toProjects(page);
  await create(page, "Writing", "Before. ");
  await full(page, true);
  await page.keyboard.type("marigold");
  await expect(alert(page)).toContainText(NO_ROOM);

  // Loaded anew, the words are in the recovery journal and the list of projects can be reached.
  await page.reload();
  await expect(row(page, "Writing")).toBeVisible();

  await row(page, "Writing").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Move to Recently deleted", exact: true }).click();
  await expect(page.locator("body")).toContainText(NO_ROOM);
  await expect(row(page, "Writing")).toBeVisible();

  await row(page, "Old").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Move to Recently deleted", exact: true }).click();
  await expect(row(page, "Old")).toHaveCount(0);
  expect((await stored(page)).projects).toEqual([{ title: "Old", aside: true }, { title: "Writing", aside: false }]);

  await page.getByRole("button", { name: /Recently deleted \(1\)/ }).click();
  const dialog = page.getByRole("dialog", { name: "Recently deleted" });
  await dialog.getByRole("button", { name: "Delete now" }).click();
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(dialog.getByText("Nothing is in Recently deleted.")).toBeVisible();
  await page.keyboard.press("Escape");

  await full(page, false);
  await row(page, "Writing").click();
  await expect(editor(page)).toContainText("Before. marigold");
  await saved(page);
  await expect.poll(async () => (await stored(page)).text).toContain("marigold");
});

test("Chromium's own limit: a full browser still takes the move, and Delete now makes room for the save", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "only Chromium lets a test set the limit");
  await openDoor(page);
  const cdp = await page.context().newCDPSession(page);
  // Set before the first write, because Chromium remembers the room it found.
  await cdp.send("Storage.overrideQuotaForOrigin", { origin: new URL(page.url()).origin, quotaSize: 4_000_000 });
  const answer = await page.evaluate(async () => {
    const { webHome, newProject, createPendingPdf } = window.door;
    const said = (work: Promise<unknown>) => work.then(() => "ok", (e: Error) => e.message);
    const bytes = new Uint8Array(1_500_000);
    for (let at = 0; at < bytes.length; at += 65_536) crypto.getRandomValues(bytes.subarray(at, at + 65_536));
    bytes.set(new TextEncoder().encode("%PDF-1.4\n"));
    const pdf = await createPendingPdf(bytes);
    const old = newProject("Old");
    await webHome.createProject(old, []);
    await webHome.stageAssets(old.id, [pdf]);
    const writing = newProject("Writing");
    await webHome.createProject(writing, []);
    const { entries, ...header } = writing;
    let revision = 1;
    const save = (letters: number) => {
      const filler = Array.from({ length: Math.ceil(letters / 36) }, () => crypto.randomUUID()).join("");
      return webHome.save({
        header: { ...header, revision: revision + 1, settings: { filler }, entryIds: entries.map((e) => e.id) },
        entries, baseRevision: revision,
      }).then(() => (revision++, "ok"), (e: Error) => e.message);
    };
    // Fill until a save of the size the last one needs is refused.
    let big = "ok";
    for (let letters = 100_000; big === "ok" && letters < 4_000_000; letters += 100_000) big = await save(letters);
    const moved = await said(webHome.setAside(old.id));
    const erased = await said(webHome.purgeAside(old.id));
    return { big, moved, erased, after: await save(1_200_000) };
  });
  expect(answer).toEqual({ big: NO_ROOM, moved: "ok", erased: "ok", after: "ok" });
});

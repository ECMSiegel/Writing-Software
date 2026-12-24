import { readFile } from "node:fs/promises";
import { test, expect, type Page } from "@playwright/test";

// OW-6 (T1050): a saved project whose table does not fit its grid, opened beside a recovery journal. The journal is
// compared with the STORED revision by today's rules (newer wins; same revision with other writing asks; older or the
// same writing goes), nothing is written before that, and only then the copy that won (or that the writer kept) is
// repaired, after the stored original is kept as "Before repairing a table". Healthy projects take today's path.
// Browser preview storage only (the journal is localStorage in both builds; the saved copy here is localStorage too).

const TODAY = "Table is not valid: spans, widths or rows are out of range.";
const REPAIRED = "Repaired a table in “Opening” -- the earlier version is kept in Snapshots & history as “Before repairing a table”.";
const RECOVERED = "Recovered pending edits from the local journal.";
// E4: every choice keeps both copies first and says where (the preview has no file to show).
const KEPT_JOURNAL = "A copy of the recovery journal is kept in this browser's storage.";
const KEPT_SAVED = "A copy of the earlier saved copy is kept in this browser's storage.";

const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const cell = (text: string) => ({ type: "tableCell", attrs: {}, content: [text ? para(text) : { type: "paragraph" }] });
const row = (...cells: unknown[]) => ({ type: "tableRow", content: cells });
const RAGGED = { type: "table", content: [row(cell("North"), cell("South")), row(cell("East"))] };
const COMPLETE = { type: "table", content: [row(cell("North"), cell("South")), row(cell("East"), cell(""))] };

type Entry = { id: string; title: string; kind: string; content: { content: { type: string; content: { content: unknown[] }[] }[] } };
type Stored = { id: string; revision: number; title: string; entries: Entry[]; order: string[] };
type Kept = { name: string; project: Stored };

async function create(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

/** The saved copy: its section holds "Saved words." and `table`, at `revision`; reopened at launch unless `library`. */
async function seedStored(page: Page, revision: number, table: unknown = RAGGED, library = false): Promise<Stored> {
  return page.evaluate(
    ({ revision, blocks, library }) => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
      const p = JSON.parse(localStorage.getItem(key)!);
      const section = p.entries.find((e: { kind: string }) => e.kind === "section");
      section.content = { type: "doc", content: blocks };
      section.text = "Saved words.\nNorth South\nEast";
      p.revision = revision;
      localStorage.setItem(key, JSON.stringify(p));
      localStorage.setItem("personal-word.restoreTabs", library ? "false" : "true");
      if (library) localStorage.removeItem("folio.lastProject");
      else localStorage.setItem("folio.lastProject", p.id);
      return p;
    },
    { revision, blocks: [para("Saved words."), table], library },
  );
}

/** A recovery journal at `revision` whose section holds "Unsaved words." and `table`: per section, or the old whole-project kind. */
async function seedJournal(page: Page, p: Stored, revision: number, table: unknown, whole = false, title?: string) {
  await page.evaluate(
    ({ p, revision, blocks, whole, title }) => {
      const section = p.entries.find((e) => e.kind === "section")!;
      const changed = { ...section, title: title ?? section.title, content: { type: "doc", content: blocks }, text: "Unsaved words.\nNorth South\nEast" };
      if (whole) {
        const entries = p.entries.map((e) => (e.id === section.id ? changed : e));
        localStorage.setItem("folio.recovery." + p.id, JSON.stringify({ ...p, revision, entries }));
        return;
      }
      const { entries, ...rest } = p;
      localStorage.setItem("folio.recovery." + p.id, JSON.stringify({ ...rest, revision, entryIds: entries.map((e) => e.id), journaled: [section.id] }));
      localStorage.setItem(`folio.recovery-entry.${p.id}.${section.id}`, JSON.stringify(changed));
    },
    { p, revision, blocks: [para("Unsaved words."), table], whole, title },
  );
}

/** Every key this project keeps in the preview (saved copy, journal, snapshots, history), raw. */
const raw = (page: Page, id: string) =>
  page.evaluate(
    (id) =>
      Object.fromEntries(
        Object.keys(localStorage)
          .filter((k) => k.includes(id))
          .sort()
          .map((k) => [k, localStorage.getItem(k)]),
      ),
    id,
  ) as Promise<Record<string, string>>;
const journalKeys = async (page: Page, id: string) => Object.keys(await raw(page, id)).filter((k) => k.startsWith("folio.recovery"));
const stored = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    return JSON.parse(localStorage.getItem(key)!);
  }) as Promise<Stored>;
const snapshots = (page: Page, id: string) =>
  page.evaluate((id) => JSON.parse(localStorage.getItem("folio.preview.snapshots." + id) ?? "[]"), id) as Promise<Kept[]>;
const history = (page: Page, id: string) =>
  page.evaluate((id) => JSON.parse(localStorage.getItem("folio.preview.history." + id) ?? "[]"), id) as Promise<Stored[]>;
const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
const rowsOf = (p: Stored) =>
  p.entries.find((e) => e.kind === "section")!.content.content.find((b) => b.type === "table")!.content.map((r) => r.content.length);
const text = (p: Stored) => JSON.stringify(p.entries.find((e) => e.kind === "section")!.content);

/** After a repair: saved at `revision`, every row complete, the stored original kept untouched, the journal gone. */
async function expectRepaired(page: Page, original: Stored, revision: number) {
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect(page.locator(".error-banner")).toHaveCount(0);
  const after = await stored(page);
  expect(after.revision).toBe(revision);
  expect(rowsOf(after)).toEqual([2, 2]);
  const kept = await snapshots(page, original.id);
  expect(kept.map((s) => s.name)).toEqual(["Before repairing a table"]);
  expect(kept[0].project).toEqual(original);
  expect(await journalKeys(page, original.id)).toEqual([]);
  return after;
}

const dialog = (page: Page) => page.getByRole("dialog");

test("a journal older than the stored revision: the stored copy is repaired as before and the journal goes", async ({ page }) => {
  await create(page, "Journal older");
  const original = await seedStored(page, 5);
  await seedJournal(page, original, 4, COMPLETE);
  await page.reload();
  await expect(page.locator(".notice")).toHaveText(REPAIRED);
  await expect(dialog(page)).toHaveCount(0);
  await expect(editor(page)).toContainText("Saved words.");
  const after = await expectRepaired(page, original, 6);
  expect(text(after)).not.toContain("Unsaved words.");
});

test("a journal at the stored revision with other writing asks first, writes nothing until the writer chooses, and Keep disk copy repairs the saved copy", async ({ page }) => {
  await create(page, "Journal same");
  const original = await seedStored(page, 5);
  await seedJournal(page, original, 5, RAGGED);
  const before = await raw(page, original.id);
  await page.reload();
  await expect(dialog(page)).toContainText("Two copies of this project disagree.");
  await expect(dialog(page)).toContainText("both at revision 5");
  expect(await raw(page, original.id)).toEqual(before);

  // The writer closes the app at the choice: the next opening offers the same thing, and still nothing was written.
  await page.reload();
  await expect(dialog(page)).toContainText("both at revision 5");
  expect(await raw(page, original.id)).toEqual(before);

  // Export journal first gives the journal as it was: its words and its own (ragged) table.
  const downloading = page.waitForEvent("download");
  await dialog(page).getByRole("button", { name: "Export journal first" }).click();
  const exported = JSON.parse(await readFile((await (await downloading).path())!, "utf8")) as Stored;
  expect(text(exported)).toContain("Unsaved words.");
  expect(rowsOf(exported)).toEqual([2, 1]);
  expect(exported.revision).toBe(5);
  expect(await raw(page, original.id)).toEqual(before);

  await dialog(page).getByRole("button", { name: "Keep disk copy" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator(".notice")).toHaveText(`${REPAIRED} ${KEPT_JOURNAL}`);
  await expect(editor(page)).toContainText("Saved words.");
  await expect(editor(page)).not.toContainText("Unsaved words.");
  await expectRepaired(page, original, 6);
});

test("Keep journal copy when the journal holds the damaged table: its words open repaired and saved, one notice", async ({ page }) => {
  await create(page, "Journal keep ragged");
  const original = await seedStored(page, 5);
  await seedJournal(page, original, 5, RAGGED);
  await page.reload();
  await dialog(page).getByRole("button", { name: "Keep journal copy" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(editor(page)).toContainText("Unsaved words.");
  await expect(page.locator(".notice")).toHaveCount(1);
  await expect(page.locator(".notice")).toHaveText(`${RECOVERED} ${REPAIRED} ${KEPT_SAVED}`);
  const after = await expectRepaired(page, original, 7);
  expect(text(after)).toContain("Unsaved words.");
  await page.reload();
  await expect(editor(page)).toContainText("Unsaved words.");
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator(".notice")).toHaveCount(0);
});

test("Keep journal copy when only the saved copy holds the damaged table: today's path, the original in Recovery history", async ({ page }) => {
  await create(page, "Journal keep complete");
  const original = await seedStored(page, 5);
  await seedJournal(page, original, 5, COMPLETE);
  await page.reload();
  await dialog(page).getByRole("button", { name: "Keep journal copy" }).click();
  await expect(editor(page)).toContainText("Unsaved words.");
  await expect(page.locator(".notice")).toHaveText(`${RECOVERED} ${KEPT_SAVED}`);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  const after = await stored(page);
  expect(after.revision).toBe(6);
  expect(rowsOf(after)).toEqual([2, 2]);
  expect(text(after)).toContain("Unsaved words.");
  expect((await history(page, original.id))[0]).toEqual(original);
  expect(await journalKeys(page, original.id)).toEqual([]);
});

test("a journal one newer than the stored revision wins with no choice, as for any project", async ({ page }) => {
  await create(page, "Journal newer");
  const original = await seedStored(page, 5);
  await seedJournal(page, original, 6, COMPLETE);
  await page.reload();
  await expect(editor(page)).toContainText("Unsaved words.");
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator(".notice")).toHaveText(RECOVERED);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  const after = await stored(page);
  expect(after.revision).toBe(6);
  expect(text(after)).toContain("Unsaved words.");
  expect((await history(page, original.id))[0]).toEqual(original);
  expect(await journalKeys(page, original.id)).toEqual([]);
});

for (const whole of [false, true]) {
  test(`a newer ${whole ? "whole-project" : "per-section"} journal that still holds the damaged table opens repaired`, async ({ page }) => {
    await create(page, "Journal ragged " + whole);
    const original = await seedStored(page, 1);
    await seedJournal(page, original, 2, RAGGED, whole);
    await page.reload();
    await expect(dialog(page)).toHaveCount(0);
    await expect(editor(page)).toContainText("Unsaved words.");
    await expect(page.locator(".notice")).toHaveText(`${RECOVERED} ${REPAIRED}`);
    const after = await expectRepaired(page, original, 3);
    expect(text(after)).toContain("Unsaved words.");
  });
}

test("opened from the Projects page, a same-revision journal asks the same question", async ({ page }) => {
  await create(page, "Journal library");
  const original = await seedStored(page, 5, RAGGED, true);
  await seedJournal(page, original, 5, COMPLETE);
  const before = await raw(page, original.id);
  await page.reload();
  await page.locator(".project-row").filter({ hasText: "Journal library" }).locator("button").first().click();
  await expect(dialog(page)).toContainText("both at revision 5");
  expect(await raw(page, original.id)).toEqual(before);
});

for (const fault of ["snapshot", "save"] as const) {
  test(`when the ${fault} fails, the project is refused as today and the journal and saved copy are left as they were`, async ({ page }) => {
    await create(page, "Journal fails " + fault);
    const original = await seedStored(page, 1);
    await seedJournal(page, original, 2, RAGGED);
    const before = await raw(page, original.id);
    await page.addInitScript((part) => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key: string, value: string) {
        if (key.startsWith("folio.preview." + part)) throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
        return set.call(this, key, value);
      };
    }, fault === "snapshot" ? "snapshots." : "project.");
    await page.reload();
    await expect(page.locator(".error-banner")).toContainText(TODAY);
    const now = await raw(page, original.id);
    for (const key of Object.keys(before)) expect(now[key], key).toBe(before[key]);
    // A failed save leaves the kept original behind, to be used again next time; a failed snapshot leaves nothing.
    const kept = await snapshots(page, original.id);
    if (fault === "snapshot") expect(kept).toEqual([]);
    else expect(kept.map((s) => s.project)).toEqual([original]);
  });
}

test("a healthy project takes today's path with each kind of journal", async ({ page }) => {
  await create(page, "Healthy journals");
  // Per section, newer: opens with the journal's words.
  let original = await seedStored(page, 5, COMPLETE);
  await seedJournal(page, original, 6, COMPLETE);
  await page.reload();
  await expect(editor(page)).toContainText("Unsaved words.");
  await expect(page.locator(".notice")).toHaveText(RECOVERED);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  expect((await stored(page)).revision).toBe(6);
  expect(await snapshots(page, original.id)).toEqual([]);
  // Whole-project, same revision, other writing: the choice.
  original = await seedStored(page, 6, COMPLETE);
  await seedJournal(page, original, 6, COMPLETE, true);
  await page.reload();
  await expect(dialog(page)).toContainText("both at revision 6");
  // Per section, its entry holding a damaged table: today's damaged-journal choice, the journal kept.
  await page.reload();
  original = await seedStored(page, 6, COMPLETE);
  await page.evaluate((id) => localStorage.removeItem("folio.recovery." + id), original.id);
  await seedJournal(page, original, 7, RAGGED);
  const before = await raw(page, original.id);
  await page.reload();
  await expect(dialog(page)).toContainText("The recovery journal for this project is damaged.");
  expect(await raw(page, original.id)).toEqual(before);
});

test("a newer journal whose damaged table sits beside another fault is kept as a damaged journal: Export gives it as it was, Set aside and open repairs the saved copy", async ({ page }) => {
  await create(page, "Journal two faults");
  const original = await seedStored(page, 1);
  // The old whole-project kind, its section holding the ragged table and a blank title (a fault no repair touches).
  await seedJournal(page, original, 2, RAGGED, true, " ");
  const before = await raw(page, original.id);
  await page.reload();
  await expect(dialog(page)).toContainText("The recovery journal for this project is damaged.");
  expect(await raw(page, original.id)).toEqual(before);
  const downloading = page.waitForEvent("download");
  await dialog(page).getByRole("button", { name: "Export journal", exact: true }).click();
  const exported = JSON.parse(await readFile((await (await downloading).path())!, "utf8"));
  expect(exported.header).toBe(before["folio.recovery." + original.id]);
  expect(exported.entries).toEqual({});
  expect(await raw(page, original.id)).toEqual(before);
  await dialog(page).getByRole("button", { name: "Set aside and open" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator(".notice")).toHaveText(`${REPAIRED} ${KEPT_JOURNAL}`);
  await expect(editor(page)).toContainText("Saved words.");
  await expectRepaired(page, original, 2);
});

for (const [fault, key, said] of [
  ["keeping a copy", "folio.preview.recovery-aside.", "The quota has been exceeded. Nothing was opened."],
  ["the save", "folio.preview.project.", `${TODAY} Nothing was opened.`],
] as const) {
  test(`when Keep journal copy fails at ${fault}, the choice stays up, says so, and the journal and saved copy are as they were`, async ({ page }) => {
    await create(page, "Journal keep fails " + fault);
    const original = await seedStored(page, 5);
    await seedJournal(page, original, 5, RAGGED);
    const before = await raw(page, original.id);
    await page.addInitScript((part) => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key: string, value: string) {
        if (key.startsWith(part)) throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
        return set.call(this, key, value);
      };
    }, key);
    await page.reload();
    await dialog(page).getByRole("button", { name: "Keep journal copy" }).click();
    await expect(dialog(page).locator(".dialog-result")).toHaveText(said);
    await expect(dialog(page)).toContainText("both at revision 5");
    await expect(page.locator(".error-banner")).toHaveCount(0);
    const now = await raw(page, original.id);
    for (const key of Object.keys(before)) expect(now[key], key).toBe(before[key]);
    // A save that fails leaves the kept original behind, to be used again; a copy that cannot be kept stops before it.
    const kept = await snapshots(page, original.id);
    expect(kept.map((s) => s.project)).toEqual(fault === "the save" ? [original] : []);
  });
}

// OW-7 (T1052): opening cleans an unsafe font value in the copy it shows; the kept original must still be exactly
// what was stored (on the Mac a differing read-back refuses the project on every opening).
test("an unsafe font value beside the damaged table: the kept original is exactly the stored copy", async ({ page }) => {
  await create(page, "Journal font");
  await seedStored(page, 5);
  const original = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    const section = p.entries.find((e: { kind: string }) => e.kind === "section");
    section.content.content[0].content[0].marks = [{ type: "textFormat", attrs: { fontFamily: "a;b", fontSize: null } }];
    localStorage.setItem(key, JSON.stringify(p));
    // A journal one newer that changed no section: the winner is made of the saved copy's own sections.
    const { entries, ...rest } = p;
    localStorage.setItem("folio.recovery." + p.id, JSON.stringify({ ...rest, revision: 6, entryIds: entries.map((e: { id: string }) => e.id), journaled: [] }));
    return p;
  });
  await page.reload();
  await expect(editor(page)).toContainText("Saved words.");
  await expect(page.locator(".notice")).toHaveText(`${RECOVERED} ${REPAIRED}`);
  const after = await expectRepaired(page, original, 7);
  expect(JSON.stringify(after)).not.toContain("a;b");
});

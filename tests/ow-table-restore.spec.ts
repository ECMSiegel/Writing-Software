import { test, expect, type Page } from "@playwright/test";

// OW-5 (T1048): restoring a kept version whose only fault is a table's shape (the "Before repairing a table"
// snapshot OW-2 keeps, or the same revision in Recovery history) repairs the table again before it is shown or
// saved, and says so with OW-2's notice. Healthy restores and any other fault behave as before. Browser preview
// storage only.

const REPAIRED = /Repaired a table in “(.+)” -- the earlier version is kept in Snapshots & history as “(.+)”\./;
const RESTORED = "Version restored. Your previous writing is kept in a safety snapshot.";

const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const cell = (text: string) => ({ type: "tableCell", attrs: {}, content: [para(text)] });
const row = (...cells: unknown[]) => ({ type: "tableRow", content: cells });
const RAGGED = { type: "table", content: [row(cell("North"), cell("South")), row(cell("East"))] };

type Entry = { id: string; title: string; kind: string; content: { content: { type: string; content: { content: unknown[] }[] }[] } };
type Stored = { id: string; revision: number; title: string; entries: Entry[]; order: string[] };

async function create(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

/** Writes `blocks` into the first section of the saved copy (plus an optional extra entry); the caller reloads. */
async function seed(page: Page, blocks: unknown[], extra?: unknown) {
  await page.evaluate(
    ({ blocks, extra }) => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
      const p = JSON.parse(localStorage.getItem(key)!);
      const section = p.entries.find((e: { kind: string }) => e.kind === "section");
      section.content = { type: "doc", content: blocks };
      section.text = "Before the table.\nNorth South\nEast\nAfter the table.";
      if (extra) {
        p.entries.push(extra);
        p.order.push((extra as { id: string }).id);
      }
      localStorage.setItem(key, JSON.stringify(p));
      localStorage.setItem("personal-word.restoreTabs", "true");
      localStorage.setItem("folio.lastProject", p.id);
    },
    { blocks, extra },
  );
}

const stored = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    return JSON.parse(localStorage.getItem(key)!);
  }) as Promise<Stored>;
const snapshots = (page: Page, id: string) =>
  page.evaluate((id) => JSON.parse(localStorage.getItem("folio.preview.snapshots." + id) ?? "[]"), id) as Promise<
    { name: string; project: Stored }[]
  >;
const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
const rowsOf = (p: Stored) =>
  p.entries.find((e) => e.kind === "section")!.content.content.find((b) => b.type === "table")!.content.map((r) => r.content.length);
const sectionOf = (p: Stored) => p.entries.find((e) => e.kind === "section")!;

/** A Blank project whose section holds a ragged table, opened once (OW-2 repairs it and keeps the original). */
async function repairedOnOpen(page: Page, title: string, blocks: unknown[] = [para("Before the table."), RAGGED, para("After the table.")]) {
  await create(page, title);
  await seed(page, blocks);
  const original = await stored(page);
  await page.reload();
  await expect(page.locator(".notice")).toHaveText(REPAIRED);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  // Out of the way, so the notice a restore shows is the only one.
  await page.getByRole("button", { name: "Dismiss notification" }).click();
  await expect(page.locator(".notice")).toHaveCount(0);
  return { original, repaired: await stored(page) };
}

async function openVersion(page: Page, tab: "Snapshots" | "Recovery history", name: RegExp) {
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  if (tab === "Recovery history") await page.locator(".version-tabs").getByRole("button", { name: tab, exact: true }).click();
  await page.locator(".versions").getByRole("button", { name }).first().click();
  await expect(page.locator(".version-pages")).toBeVisible();
}

/** After a restore whose table was repaired: no error and no class name anywhere, saved, the table complete. */
async function expectRepairedAndSaved(page: Page) {
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect(page.locator(".error-banner")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("RangeError");
  for (const word of ["North", "South", "East"]) await expect(editor(page)).toContainText(word);
  expect(rowsOf(await stored(page))).toEqual([2, 2]);
}

test("restoring the kept original repairs its table again, says so, and keeps the safety snapshot", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  const { original, repaired } = await repairedOnOpen(page, "Restore kept");
  await openVersion(page, "Snapshots", /Before repairing a table/);
  await page.getByRole("button", { name: "Restore this version" }).click();

  const notice = page.locator(".notice");
  await expect(notice).toContainText(RESTORED);
  await expect(notice).toContainText(REPAIRED);
  await expect(notice).toContainText(`“${sectionOf(original).title}”`);
  await expectRepairedAndSaved(page);
  for (const [width, height] of [[2560, 1415], [1240, 840], [862, 682], [850, 600]]) {
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: testInfo.outputPath(`ow5-restored-notice-${width}.png`) });
  }
  await page.setViewportSize({ width: 2560, height: 1415 });

  // The safety snapshot holds exactly what was there before the restore; the kept original is untouched.
  const kept = await snapshots(page, original.id);
  expect(kept.map((s) => s.name)).toEqual(["Before restoring Before repairing a table", "Before repairing a table"]);
  expect(kept[0].project).toEqual(repaired);
  expect(kept[1].project).toEqual(original);

  // Undo: no restore keeps an Undo step (before or after this card), so Undo never brings the ragged table back.
  // (In WebKit a click in a table writes its measured column widths, and Undo takes back only that.)
  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expectRepairedAndSaved(page);

  // The way back is the safety snapshot: restoring it brings back exactly what was there, with today's notice only.
  await openVersion(page, "Snapshots", /Before restoring Before repairing a table/);
  await page.getByRole("button", { name: "Restore this version" }).click();
  // It waits for the notice ahead of it to leave (M2).
  await expect(notice).toHaveText(RESTORED, { timeout: 15_000 });
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  const back = await stored(page);
  expect(back.entries.map((e) => e.content)).toEqual(repaired.entries.map((e) => e.content));

  // Opening again repairs nothing and keeps no new "Before repairing a table".
  await page.reload();
  await expect(editor(page)).toContainText("East");
  await expect(page.locator(".notice")).toHaveCount(0);
  expect((await snapshots(page, original.id)).filter((s) => s.name === "Before repairing a table")).toHaveLength(1);
});

test("restoring the same revision from Recovery history repairs it too", async ({ page }) => {
  const { original } = await repairedOnOpen(page, "Restore history");
  await openVersion(page, "Recovery history", /Automatic recovery/);
  await page.getByRole("button", { name: "Restore this version" }).click();
  await expect(page.locator(".notice")).toContainText(RESTORED);
  await expect(page.locator(".notice")).toContainText(REPAIRED);
  await expectRepairedAndSaved(page);
  expect((await snapshots(page, original.id))[0].name).toBe("Before restoring Automatic recovery");
});

test("restoring only the section repairs its table", async ({ page }) => {
  const { original } = await repairedOnOpen(page, "Restore section");
  // The section must differ from the kept one for the restore to mean anything: type a word first.
  await editor(page).getByText("After the table.").click();
  await page.keyboard.press("End");
  await page.keyboard.type(" Typed later.");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await openVersion(page, "Snapshots", /Before repairing a table/);
  await page.locator(".revision-comparison").getByRole("button", { name: "Restore this section" }).click();
  await expect(page.locator(".notice")).toContainText(REPAIRED);
  await expectRepairedAndSaved(page);
  await expect(editor(page)).not.toContainText("Typed later.");
  expect((await snapshots(page, original.id))[0].name).toBe("Before restoring passage");
});

test("restoring the table paragraph from the snapshot repairs it", async ({ page }) => {
  await repairedOnOpen(page, "Restore paragraph");
  await openVersion(page, "Snapshots", /Before repairing a table/);
  const restore = page.locator(".revision-comparison").getByRole("button", { name: "Restore paragraph from snapshot" });
  await expect(restore).toHaveCount(1);
  await restore.click();
  await expect(page.locator(".notice")).toContainText(REPAIRED);
  await expectRepairedAndSaved(page);
});

test("a kept version with a table fault and another fault is restored as before, with no repair notice", async ({ page }) => {
  const { original } = await repairedOnOpen(page, "Restore other fault");
  // A snapshot holding the ragged table beside a picture whose alt text is not text.
  await page.evaluate((id) => {
    const key = "folio.preview.snapshots." + id;
    const list = JSON.parse(localStorage.getItem(key) ?? "[]");
    const project = structuredClone(list.at(-1).project);
    const picture = {
      id: "0f8fad5b-d9cb-469f-a165-70867728950e", kind: "section", title: "Pictures", text: "",
      updatedAt: new Date().toISOString(), origin: null,
      content: { type: "doc", content: [{ type: "image", attrs: { assetId: "a".repeat(64), alt: 5 } }] },
    };
    project.entries.push(picture);
    project.order.push(picture.id);
    list.unshift({ id: crypto.randomUUID(), name: "Two faults", createdAt: new Date().toISOString(), project });
    localStorage.setItem(key, JSON.stringify(list));
  }, original.id);
  const before = await stored(page);
  await openVersion(page, "Snapshots", /Two faults/);
  await page.getByRole("button", { name: "Restore this version" }).click();
  await expect(page.locator(".error-banner")).toBeVisible();
  await expect(page.locator(".notice")).toHaveCount(0);
  expect((await stored(page)).revision).toBe(before.revision);
});

test("when the kept snapshot never reads back the same, opening again adds no further snapshot", async ({ page }) => {
  await create(page, "Read-back differs");
  await seed(page, [RAGGED]);
  const before = await stored(page);
  // Every snapshot is written with a changed title, so the read-back never matches the original.
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.includes("snapshots.")) {
        const list = JSON.parse(value);
        for (const s of list) s.project.title = "Not the same";
        value = JSON.stringify(list);
      }
      return original.call(this, key, value);
    };
  });
  for (let i = 0; i < 3; i++) {
    await page.reload();
    await expect(page.locator(".error-banner")).toContainText("Table is not valid");
  }
  expect(await stored(page)).toEqual(before);
  expect(await snapshots(page, before.id)).toHaveLength(1);
});

// A recovery journal newer than the stored revision wins: no text lost. OW-6 (T1050): its section already holds a
// complete table, so nothing is repaired; today's notice, and the stored original goes to Recovery history.
// (Every other journal row is in tests/ow-table-journal.spec.ts.)
test("a recovery journal newer than the stored revision opens with its unsaved words and its own complete table", async ({ page }) => {
  await create(page, "Journal newer");
  await seed(page, [RAGGED]);
  const original = await stored(page);
  await page.evaluate((p) => {
    const section = p.entries.find((e) => e.kind === "section")!;
    const cell = (t: string) => ({ type: "tableCell", attrs: {}, content: [t ? { type: "paragraph", content: [{ type: "text", text: t }] } : { type: "paragraph" }] });
    const content = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Unsaved words." }] },
        { type: "table", content: [{ type: "tableRow", content: [cell("North"), cell("South")] }, { type: "tableRow", content: [cell("East"), cell("")] }] },
      ],
    };
    const { entries, ...rest } = p as unknown as Record<string, unknown> & { entries: { id: string }[] };
    localStorage.setItem("folio.recovery." + p.id, JSON.stringify({ ...rest, revision: p.revision + 2, entryIds: entries.map((e) => e.id), journaled: [section.id] }));
    localStorage.setItem(`folio.recovery-entry.${p.id}.${section.id}`, JSON.stringify({ ...section, content, text: "Unsaved words.\nNorth South\nEast" }));
  }, original);
  await page.reload();
  await expect(editor(page)).toContainText("Unsaved words.");
  await expect(page.locator(".notice")).toHaveText("Recovered pending edits from the local journal.");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  const after = await stored(page);
  expect(after.revision).toBe(original.revision + 2);
  expect(JSON.stringify(sectionOf(after).content)).toContain("Unsaved words.");
  expect(rowsOf(after)).toEqual([2, 2]);
  expect(await page.evaluate((id) => JSON.parse(localStorage.getItem("folio.preview.history." + id)!)[0], original.id)).toEqual(original);
});

import { test, expect } from "@playwright/test";
import { create } from "./pages-helpers";
import { editor, seed, snapshots, stored } from "./helpers/tableRepair";

// OW-2 (T1045, owner 2026-12-16): a saved project whose table does not fit its grid opens with the table repaired,
// after the untouched original is kept as a snapshot, and one plain notice says so. Every other fault, and a
// snapshot that cannot be kept, refuses as before and changes nothing. Browser preview storage only.

const TODAY = "Table is not valid: spans, widths or rows are out of range.";
const NOTICE = /^Repaired a table in “(.+)” -- the earlier version is kept in Snapshots & history as “Before repairing a table”\.$/;

const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const cell = (text: string, attrs: Record<string, unknown> = {}) => ({ type: "tableCell", attrs, content: [para(text)] });
const row = (...cells: unknown[]) => ({ type: "tableRow", content: cells });
const RAGGED = { type: "table", content: [row(cell("North"), cell("South")), row(cell("East"))] };

test("a ragged table opens repaired after a snapshot, with one notice, and the original can be looked at", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await create(page, "Table repair");
  const blocks = [para("Before the table."), RAGGED, para("After the table.")];
  await seed(page, blocks);
  const before = await stored(page);
  await page.reload();

  await expect(editor(page)).toBeVisible();
  for (const word of ["North", "South", "East", "After the table."]) await expect(editor(page)).toContainText(word);
  const section = before.entries.find((e) => e.kind === "section")!.title;
  const notice = page.locator(".notice");
  await expect(notice).toHaveText(NOTICE);
  await expect(notice).toContainText(`“${section}”`);
  await expect(page.locator(".error-banner")).toHaveCount(0);

  // Saved as the next revision, every row now two cells, and the original kept untouched.
  const after = await stored(page);
  expect(after.revision).toBe(before.revision + 1);
  const table = (after.entries.find((e) => e.kind === "section")!.content as { content: { type: string; content: { content: unknown[] }[] }[] }).content.find((b) => b.type === "table")!;
  expect(table.content.map((r) => r.content.length)).toEqual([2, 2]);
  const kept = await snapshots(page, before.id);
  expect(kept.map((s) => s.name)).toEqual(["Before repairing a table"]);
  expect(kept[0].project).toEqual(before);

  // The writer can open the kept version from History.
  await page.setViewportSize({ width: 2560, height: 1415 });
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await page.locator(".versions").getByRole("button", { name: /Before repairing a table/ }).first().click();
  // The kept version's page draws the original table (the compare above it lists the changed table too).
  await expect(page.locator(".version-pages .paged-sheet").getByRole("cell", { name: "East", exact: true }).first()).toBeVisible();
  await expect(page.locator(".error-banner")).toHaveCount(0);
});

test("a bad table beside another fault refuses as today and changes nothing", async ({ page }) => {
  await create(page, "Table and picture");
  const picture = {
    id: "0f8fad5b-d9cb-469f-a165-70867728950e",
    kind: "section",
    title: "Pictures",
    text: "",
    updatedAt: new Date().toISOString(),
    origin: null,
    content: { type: "doc", content: [{ type: "image", attrs: { assetId: "a".repeat(64), alt: 5 } }] },
  };
  await seed(page, [RAGGED], picture);
  const before = await stored(page);
  await page.reload();
  await expect(page.locator(".error-banner")).toContainText(TODAY);
  expect(await stored(page)).toEqual(before);
  expect(await snapshots(page, before.id)).toHaveLength(0);
});

test("when the original cannot be kept the project is refused as today and left untouched", async ({ page }) => {
  await create(page, "Table no room");
  await seed(page, [RAGGED]);
  const before = await stored(page);
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.includes("snapshots.")) throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      return original.call(this, key, value);
    };
  });
  await page.reload();
  await expect(page.locator(".error-banner")).toContainText(TODAY);
  expect(await stored(page)).toEqual(before);
  expect(await snapshots(page, before.id)).toHaveLength(0);
});

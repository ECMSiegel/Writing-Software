import { test, expect } from "@playwright/test";
import { dense, para, setPageView, settle } from "./pages-helpers";
import {
  boundariesOf,
  clipboardOf,
  docJson,
  pageStartsOk,
  savedEntry,
  selectRange,
  spacerCount,
  splitDocSetup,
} from "./rp-helpers";

// Part RP, cards RP-1 and RP-2: the page planner moves to its own files and the
// document is walked through a registry of collectors, and nothing may change
// on screen. This spec records where today's page breaks fall (a snapshot made
// on the untouched tree) and runs the SAME-DOC checks for a plain paragraph
// split. The list, quote, code block and table sit near the top of page 1 and
// are short, so they never reach a page end: later cards that make those
// blocks split cannot change this spec's result.

const text = (value: string) => [{ type: "text", text: value }];
const item = (value: string) => ({ type: "listItem", content: [para(value)] });
const cell = (value: string) => ({ type: "tableCell", content: [para(value)] });
const row = (...values: string[]) => ({ type: "tableRow", content: values.map(cell) });

function blocks() {
  return [
    para("Opening line of the test document."),
    { type: "bulletList", content: [item("First item"), item("Second item"), item("Third item")] },
    { type: "blockquote", content: [para("A quoted line."), para("A second quoted line.")] },
    { type: "codeBlock", content: text("line one\nline two\nline three\nline four") },
    { type: "table", content: [row("a1", "b1", "c1"), row("a2", "b2", "c2"), row("a3", "b3", "c3")] },
    ...dense(110),
  ];
}

test("page breaks of a twelve-page document with a list, quote, code block and table stay where they are", async ({ page }) => {
  await splitDocSetup(page, blocks());
  const spacers = await boundariesOf(page);
  expect(spacers.length).toBeGreaterThanOrEqual(9);
  expect(spacers.every((b) => Number.isFinite(b.pos))).toBe(true);
  expect(JSON.stringify(spacers, null, 1)).toMatchSnapshot("rp-units-boundaries.json");
  expect((await pageStartsOk(page, 1)).ok).toBe(true);
});

test("a plain paragraph split changes nothing in the document (SAME-DOC a to e)", async ({ page }) => {
  test.setTimeout(120_000);
  await splitDocSetup(page, blocks());
  const spacers = await boundariesOf(page);
  expect(spacers.length).toBeGreaterThan(2);
  const target = spacers[2];
  const countBefore = await spacerCount(page);
  const original = await docJson(page);

  // (a) the document in page view equals the document in continuous view.
  await setPageView(page, false);
  expect(await docJson(page)).toEqual(original);
  await expect.poll(() => spacerCount(page)).toBe(0);

  // (b) one typing script leaves the saved entry equal with page view off and on. The entry is
  // read while "x" is typed (a real change, so a save always happens), then Backspace removes it.
  const typingScript = async () => {
    await selectRange(page, 3);
    await page.keyboard.type("x");
    await settle(page);
    const saved = await savedEntry(page);
    await page.keyboard.press("Backspace");
    await settle(page);
    return saved;
  };
  const savedOff = await typingScript();
  await setPageView(page, true);
  await settle(page);
  const savedOn = await typingScript();
  expect(JSON.stringify(savedOn)).toContain("Opxening");
  expect(savedOn).toEqual(savedOff);
  expect(await docJson(page)).toEqual(original);
  expect(await spacerCount(page)).toBe(countBefore);

  // (c) a selection spanning the break copies no spacer, and its text matches page view off.
  const from = target.pos - 25;
  const to = target.pos + 25;
  const select = (a: number, b: number) => selectRange(page, a, b);
  await select(from, to);
  const clipOn = await clipboardOf(page);
  expect(clipOn.html).not.toContain("page-spacer");
  expect(clipOn.text.length).toBeGreaterThan(10);
  await setPageView(page, false);
  await select(from, to);
  const clipOff = await clipboardOf(page);
  expect(clipOn.text).toBe(clipOff.text);
  await setPageView(page, true);
  await settle(page);

  // (d) Cut across the break, then undo; Delete across the break, then undo.
  await select(from, to);
  await page.keyboard.press("ControlOrMeta+x");
  await settle(page);
  expect(await docJson(page)).not.toEqual(original);
  await page.keyboard.press("ControlOrMeta+z");
  await settle(page);
  expect(await docJson(page)).toEqual(original);
  await select(from, to);
  await page.keyboard.press("Delete");
  await settle(page);
  expect(await docJson(page)).not.toEqual(original);
  await page.keyboard.press("ControlOrMeta+z");
  await settle(page);
  expect(await docJson(page)).toEqual(original);

  // (e) typing a character just above the break, then undo: the break is drawn once, not twice.
  await select(target.pos - 6, target.pos - 6);
  const before = await spacerCount(page);
  await page.keyboard.type("q");
  await settle(page);
  await page.keyboard.press("ControlOrMeta+z");
  await settle(page);
  expect(await docJson(page)).toEqual(original);
  expect(await spacerCount(page)).toBe(before);
  expect(before).toBe(countBefore);
});

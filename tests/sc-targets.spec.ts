import { expect, test, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";
import { seedSections, watchWrites, writeKind, writeMark, writesSince } from "./helpers/sectionScroll";

// SC-24: in the scrolling view the caret's section and the viewed section are different things. Settings keeps the
// caret's section (and writes nothing); the title's Rename and trash act on the section the title names.

function blocks(i: number) {
  const count = i === 5 ? 28 : 2 + (i % 4);
  return Array.from({ length: count }, (_, j) => ({
    type: "paragraph",
    content: [{ type: "text", text: `Section ${i + 1}, paragraph ${j + 1}. ` + "The quiet river runs past the old town. ".repeat(5) }],
  }));
}
const original = (i: number) => blocks(i).map((b) => b.content[0].text).join("\n");
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

type Stored = { revision: number; entries: { id: string; title: string; text: string }[] };
const stored = (page: Page): Promise<Stored> => page.evaluate(() => {
  const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
  const p = JSON.parse(localStorage.getItem(key)!);
  return { revision: p.revision, entries: p.entries.map((e: Stored["entries"][number]) => ({ id: e.id, title: e.title, text: e.text })) };
});

/** Where the document's selection is: the editor holding its anchor and the anchor's place. */
const caret = (page: Page) => page.evaluate(() => {
  const s = window.getSelection();
  const node = s?.rangeCount ? s.anchorNode : null;
  const el = node instanceof Element ? node : node?.parentElement;
  return {
    editor: el?.closest(".ProseMirror")?.getAttribute("aria-label") ?? null,
    text: node?.textContent?.slice(0, 40) ?? null,
    offset: s?.anchorOffset ?? -1,
    focused: (document.activeElement as HTMLElement | null)?.getAttribute("aria-label") ?? null,
  };
});

/** Settings as the Mac menu bar opens it (Settings..., Command-comma): a click that leaves focus in the writing.
 *  The page itself does not take that chord (useGlobalKeys leaves fixed chords to the native menu). */
async function settingsFromMenu(page: Page) {
  await page.getByRole("button", { name: "Settings", exact: true }).first().evaluate((el) => (el as HTMLButtonElement).click());
  await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
}

const scrollTop = (page: Page) => page.locator(".writer-scroll").evaluate((el) => el.scrollTop);

async function waitForSave(page: Page) {
  await expect(page.locator(".save-status.saved")).toBeVisible({ timeout: 30000 });
  await expect.poll(() => page.evaluate(() => {
    const writes = (window as unknown as { __writes: { at: number }[] }).__writes;
    return !writes.length || performance.now() - writes[writes.length - 1].at >= 750;
  }), { timeout: 30000, intervals: [100] }).toBe(true);
}

async function scrollToSix(page: Page) {
  const scroller = page.locator(".writer-scroll");
  const box = await scroller.boundingBox();
  if (!box) throw new Error("No writing scroller");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect.poll(async () => {
    const target = await scroller.evaluate((el) => {
      const seven = el.querySelector<HTMLElement>('.section-slot[data-entry$="000000000007"]')!;
      return (seven.getBoundingClientRect().top - el.getBoundingClientRect().top) / el.clientHeight;
    });
    if (target > 1 / 3 && target < 1 / 2) return true;
    const delta = await scroller.evaluate((el) => {
      const seven = el.querySelector<HTMLElement>('.section-slot[data-entry$="000000000007"]')!;
      return seven.getBoundingClientRect().top - el.getBoundingClientRect().top - el.clientHeight * 0.43;
    });
    await page.mouse.wheel(0, delta);
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    return false;
  }, { timeout: 15000, intervals: [100, 200, 400] }).toBe(true);
  await expect(page.locator(".breadcrumb-title")).toHaveText("Section 6");
}

async function besidePdf(page: Page) {
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Source");
  await page.getByLabel("Authors", { exact: true }).fill("Ada Example");
  await page.getByLabel("Year", { exact: true }).fill("2026");
  const source = page.locator(".source-item").filter({ hasText: "Source" });
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({
    name: "source.pdf", mimeType: "application/pdf", buffer: Buffer.from(await textPdf([["Source PDF"]])),
  });
  await source.locator("details.source-more").evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  await source.getByRole("button", { name: "Open beside" }).click();
  await expect(page.getByRole("region", { name: "PDF: source.pdf" })).toBeVisible();
}

/** A fresh 12-section project, the caret in Section 2 and the view on Section 6; returns a write mark. */
async function atTwoSix(page: Page, layout: "pages" | "continuous", pdf: boolean) {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await watchWrites(page);
  await seedSections(page, { count: 12, scroll: true, blocks });
  if (layout === "continuous") {
    await page.getByRole("button", { name: /Page view/ }).click();
    await expect(page.locator(".is-continuous").first()).toBeVisible();
  }
  if (pdf) await besidePdf(page);
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Section 2$/ }).click();
  await page.getByRole("textbox", { name: "Writing editor, Section 2" }).locator("p").first().click({ position: { x: 60, y: 5 } });
  await expect.poll(async () => (await caret(page)).editor).toBe("Writing editor, Section 2");
  await waitForSave(page);
  const mark = await writeMark(page);
  await scrollToSix(page);
  if (pdf) await expect(page.locator('.split-pane[data-side="left"] .split-pane-title')).toHaveText("Section 6");
  expect(await writesSince(page, mark)).toEqual([]);
  return mark;
}

/** Every entry but `changed` is stored exactly as seeded. */
function othersUntouched(s: Stored, changed: number[]) {
  for (let n = 1; n <= 12; n++) {
    if (changed.includes(n)) continue;
    const e = s.entries.find((x) => x.id === id(n));
    expect(e, `Section ${n} is still there`).toBeTruthy();
    expect(e!.title).toBe(`Section ${n}`);
    expect(e!.text).toBe(original(n - 1));
  }
}

for (const layout of ["pages", "continuous"] as const) for (const pdf of [false, true]) {
  const where = `${layout} view${pdf ? ", beside a PDF" : ""}`;

  test(`Settings keeps the caret's section and the view, and writes nothing (${where})`, async ({ page }) => {
    test.setTimeout(180_000);
    const mark = await atTwoSix(page, layout, pdf);
    const before = await caret(page);
    expect(before).toMatchObject({ editor: "Writing editor, Section 2", focused: "Writing editor, Section 2", text: expect.stringMatching(/^Section 2, paragraph 1\./) });
    expect(before.offset).toBeGreaterThan(0);
    const top = await scrollTop(page);
    await settingsFromMenu(page);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);
    // Before any letter: the caret's selection is back where it was, the view has not moved, nothing was written.
    for (const wait of [0, 400]) {
      await page.waitForTimeout(wait);
      expect(await caret(page)).toEqual(before);
      expect(Math.abs((await scrollTop(page)) - top), "closing Settings moved the view").toBeLessThanOrEqual(2);
      await expect(page.locator(".breadcrumb-title")).toHaveText("Section 6");
    }
    expect(await writesSince(page, mark)).toEqual([]);
    await page.keyboard.type("x");
    await expect(page.locator(".breadcrumb-title")).toHaveText("Section 2");
    await expect(page.getByRole("textbox", { name: "Writing editor, Section 2" })).toContainText("x");
    await expect.poll(async () => (await stored(page)).entries[1].text !== original(1), { timeout: 30000 }).toBe(true);
    await waitForSave(page);
    const after = await stored(page);
    othersUntouched(after, [2]);
    expect(after.entries[1].title).toBe("Section 2");
    // The letter went in at the caret's place (its text node starts the section's first paragraph).
    const flat = (s: string) => s.replace(/\s+/g, " ").trim();
    expect(flat(after.entries[1].text)).toBe(flat(original(1).slice(0, before.offset) + "x" + original(1).slice(before.offset)));
  });

  test(`Rename on the title renames the viewed section only (${where})`, async ({ page }) => {
    test.setTimeout(180_000);
    await atTwoSix(page, layout, pdf);
    await page.getByRole("button", { name: "Rename section" }).click();
    const dialog = page.getByRole("dialog", { name: "Rename section" });
    await expect(dialog.getByLabel("Title", { exact: true })).toHaveValue("Section 6");
    await dialog.getByLabel("Title", { exact: true }).fill("Six");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator(".breadcrumb-title")).toHaveText("Six");
    await expect.poll(async () => (await stored(page)).entries[5].title, { timeout: 30000 }).toBe("Six");
    await waitForSave(page);
    const after = await stored(page);
    othersUntouched(after, [6]);
    expect(after.entries[5].text).toBe(original(5));
  });

  test(`the trash on the title deletes the viewed section only and names it (${where})`, async ({ page }) => {
    test.setTimeout(180_000);
    await atTwoSix(page, layout, pdf);
    await page.getByRole("button", { name: "Delete section", exact: true }).click();
    await expect(page.locator(".notice")).toContainText("Deleted “Section 6”");
    await expect.poll(async () => (await stored(page)).entries.length, { timeout: 30000 }).toBe(11);
    await waitForSave(page);
    const after = await stored(page);
    expect(after.entries.some((e) => e.id === id(6))).toBe(false);
    othersUntouched(after, [6]);
    const snapshots = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("folio.preview.snapshots.")).map((k) => localStorage.getItem(k)).join(""));
    expect(snapshots).toContain("Before deleting “Section 6”");
    expect(snapshots).not.toContain("Before deleting “Section 2”");
  });
}

test("Settings puts back a caret that is in the second of two live editors", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 2560, height: 1415 });
  await watchWrites(page);
  await seedSections(page, { count: 12, scroll: true });
  const two = page.getByRole("textbox", { name: "Writing editor, Section 2" });
  await two.click();
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  const live = await page.evaluate(() => Array.from(document.querySelectorAll(".ProseMirror"))
    .filter((el) => el.getAttribute("contenteditable") === "true").map((el) => el.getAttribute("aria-label")));
  expect(live.length).toBeGreaterThanOrEqual(2);
  expect(live[0]).toBe("Writing editor, Section 1");
  const before = await caret(page);
  expect(before).toMatchObject({ editor: "Writing editor, Section 2", focused: "Writing editor, Section 2" });
  expect(before.offset).toBeGreaterThan(0);
  await waitForSave(page);
  const mark = await writeMark(page);
  // From the sidebar's Settings button: focus comes back to the button, the selection to the writing.
  await page.getByRole("button", { name: "Settings", exact: true }).first().click();
  await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
  await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);
  expect(await caret(page)).toMatchObject({ editor: before.editor, text: before.text, offset: before.offset });
  // From the menu bar: focus and selection both come back, and typing lands at the caret.
  await two.click();
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await settingsFromMenu(page);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);
  expect(await caret(page)).toEqual(before);
  expect((await writesSince(page, mark)).filter((w) => writeKind(w.key) !== "ui")).toEqual([]);
  await page.keyboard.type("Q");
  await expect(two).toContainText("Section 2 body tex" + "Q" + "t.");
});

for (const command of ["rename", "trash"] as const) {
  test(`after a click names a short section, the title's ${command} acts on it`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 2560, height: 1415 });
    await watchWrites(page);
    await seedSections(page, { count: 12, scroll: true, blocks });
    await page.getByRole("button", { name: /Page view/ }).click();
    await expect(page.locator(".is-continuous").first()).toBeVisible();
    await page.getByRole("textbox", { name: "Writing editor, Section 2" }).locator("p").first().click({ position: { x: 60, y: 5 } });
    await waitForSave(page);
    // Section 5 is short: brought to the top, the top-third line lies in a later section.
    await page.locator(".sidebar .entry-main").filter({ hasText: /^Section 5$/ }).click();
    const scroller = page.locator(".writer-scroll");
    await expect.poll(() => scroller.evaluate((el) => {
      const five = el.querySelector<HTMLElement>('.section-slot[data-entry$="000000000005"]')!;
      return Math.abs(five.getBoundingClientRect().top - el.getBoundingClientRect().top) < 2;
    }), { timeout: 15000 }).toBe(true);
    await page.waitForTimeout(500);
    const rule = await scroller.evaluate((el) => {
      const slots = Array.from(el.querySelectorAll<HTMLElement>(".section-scroll > .section-slot"));
      const base = el.getBoundingClientRect().top;
      let index = 0;
      slots.forEach((s, k) => { if (s.getBoundingClientRect().top - base <= el.clientHeight / 3) index = k; });
      return index + 1;
    });
    expect(rule).not.toBe(5);
    await expect(page.locator(".breadcrumb-title")).toHaveText("Section 5");
    if (command === "rename") {
      await page.getByRole("button", { name: "Rename section" }).click();
      const dialog = page.getByRole("dialog", { name: "Rename section" });
      await expect(dialog.getByLabel("Title", { exact: true })).toHaveValue("Section 5");
      await dialog.getByLabel("Title", { exact: true }).fill("Five");
      await dialog.getByRole("button", { name: "Save", exact: true }).click();
      await expect.poll(async () => (await stored(page)).entries[4].title, { timeout: 30000 }).toBe("Five");
      await waitForSave(page);
      othersUntouched(await stored(page), [5]);
    } else {
      await page.getByRole("button", { name: "Delete section", exact: true }).click();
      await expect(page.locator(".notice")).toContainText("Deleted “Section 5”");
      await expect.poll(async () => (await stored(page)).entries.length, { timeout: 30000 }).toBe(11);
      await waitForSave(page);
      const after = await stored(page);
      expect(after.entries.some((e) => e.id === id(5))).toBe(false);
      othersUntouched(after, [5]);
    }
  });
}

test("Rename does nothing when its section was deleted while the dialog was open", async ({ page }) => {
  test.setTimeout(180_000);
  await atTwoSix(page, "pages", false);
  await page.getByRole("button", { name: "Rename section" }).click();
  const dialog = page.getByRole("dialog", { name: "Rename section" });
  await expect(dialog.getByLabel("Title", { exact: true })).toHaveValue("Section 6");
  // The dialog's backdrop stops a real click: the trash is pressed from the page, as a menu command could.
  await page.locator(".topbar .delete-entry").evaluate((el) => (el as HTMLButtonElement).click());
  await expect.poll(async () => (await stored(page)).entries.length, { timeout: 30000 }).toBe(11);
  await waitForSave(page);
  const deleted = await stored(page);
  const mark = await writeMark(page);
  await dialog.getByLabel("Title", { exact: true }).fill("Six");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  // The notice waited for the dialog to close (M2).
  await expect(page.locator(".notice")).toContainText("Deleted “Section 6”");
  await page.waitForTimeout(1500);
  expect((await writesSince(page, mark)).filter((w) => writeKind(w.key) === "project")).toEqual([]);
  const after = await stored(page);
  expect(after).toEqual(deleted);
  expect(after.entries.some((e) => e.title === "Six")).toBe(false);
});

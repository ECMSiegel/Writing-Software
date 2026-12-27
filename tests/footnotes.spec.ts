import { test, expect, type Page } from "@playwright/test";
import { create, setPageView } from "./pages-helpers";

// These specs were written for continuous view; new projects now open paged, so state the view.

async function openResearch(page: Page) {
  await page
    .locator(".group-title")
    .filter({ hasText: /^Research$/ })
    .click();
}

async function insertTextOnlyFootnote(page: Page) {
  await openResearch(page);
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Insert footnote at cursor" }).click();
}

// The saved project, read from the browser store (src/storage.ts keeps
// projects under "folio.preview.project.<id>"). Returns the footnote records,
// so a test can prove a record really left storage, not just the screen.
async function storedFootnotes(
  page: Page,
): Promise<{ text: string; sourced: boolean }[]> {
  return page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) =>
      name.startsWith("folio.preview.project."),
    );
    if (!key) return [];
    const project = JSON.parse(localStorage.getItem(key)!);
    return (project.research?.footnotes ?? []).map((note: any) => ({
      text: note.text,
      sourced: Boolean(note.sourceId),
    }));
  });
}

async function storedMarker(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) =>
      name.startsWith("folio.preview.project."),
    );
    return key ? localStorage.getItem(key)!.includes("footnoteReference") : false;
  });
}

test("Backspace in an empty text-only footnote removes marker, row and record", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem("personal-word.restoreTabs", "true"),
  );
  await create(page, "Empty footnote backspace");
  await setPageView(page, false);
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Evidence here.");
  await insertTextOnlyFootnote(page);

  const textarea = page.getByLabel("Footnote 1 text");
  await expect(textarea).toBeFocused();
  await expect(textarea).toHaveValue("");
  await expect(editor.locator("[data-footnote-id]")).toHaveCount(1);
  // The Escape that drops an input method's suggestion is not the box's own.
  await textarea.evaluate((el) => { el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", isComposing: true, bubbles: true, cancelable: true })); });
  await expect(textarea).toBeFocused();

  // The record reaches storage before the deletion, so removing it is provable.
  await expect
    .poll(async () => (await storedFootnotes(page)).length, { timeout: 15000 })
    .toBe(1);

  await page.keyboard.press("Backspace");

  await expect(editor.locator("[data-footnote-id]")).toHaveCount(0);
  await expect(page.locator(".footnote-row")).toHaveCount(0);

  // The saved record left with the marker. This is the storage-level check:
  // the research panel row below only proves the same thing while it is open.
  await expect
    .poll(async () => (await storedFootnotes(page)).length, { timeout: 15000 })
    .toBe(0);
  await expect(page.locator(".footnote-item")).toHaveCount(0);

  // The caret sits in the editor where the marker was.
  await expect(editor).toBeFocused();
  await page.keyboard.type("!");
  await expect(editor).toContainText("Evidence here.!");

  // The reload does not bring an orphan record back.
  await page.reload();
  await expect(
    page.getByRole("textbox", { name: "Writing editor" }),
  ).toContainText("Evidence here.!");
  expect(await storedFootnotes(page)).toEqual([]);
});

test("Cmd-Z after Backspace restores the empty text-only footnote record and marker", async ({ page }) => {
  await create(page, "Undo empty footnote");
  await setPageView(page, false);
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Evidence here.");
  await insertTextOnlyFootnote(page);
  await expect(editor.locator("[data-footnote-id]")).toHaveCount(1);
  await expect.poll(async () => (await storedFootnotes(page)).length).toBe(1);
  await expect.poll(async () => storedMarker(page)).toBe(true);
  await page.keyboard.press("Backspace");
  await expect(editor.locator("[data-footnote-id]")).toHaveCount(0);
  await expect.poll(async () => (await storedFootnotes(page)).length).toBe(0);
  await expect(page.locator(".notice")).toHaveText("Deleted footnote.Undo");

  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await storedFootnotes(page)).length).toBe(1);
  await expect.poll(async () => storedMarker(page)).toBe(true);
  await expect(editor.locator("[data-footnote-id]")).toHaveCount(1);
  expect(await storedFootnotes(page)).toEqual([{ text: "", sourced: false }]);
});

test("Backspace in an empty citation footnote keeps its marker", async ({
  page,
}) => {
  await create(page, "Cited footnote backspace");
  await setPageView(page, false);
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Evidence here.");
  await openResearch(page);
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Interior Chinatown");
  await page.getByLabel("Authors", { exact: true }).fill("Charles Yu");
  await page.getByRole("button", { name: "Cite here", exact: true }).click();
  await expect(editor.locator("[data-footnote-id]")).toHaveCount(1);

  // Whether a new note opens its editor by itself depends on effect ordering
  // (U4 changed it), so open it when needed and take focus ourselves rather
  // than relying on that race.
  const textarea = page.getByLabel("Footnote 1 text");
  const body = page.locator(".footnote-row .footnote-body").first();
  await expect
    .poll(async () => (await textarea.count()) || (await body.count()))
    .toBeTruthy();
  if (!(await textarea.count())) await body.click();
  await textarea.focus();
  await expect(textarea).toBeFocused();
  await expect(textarea).toHaveValue("");

  await page.keyboard.press("Backspace");

  await expect(editor.locator("[data-footnote-id]")).toHaveCount(1);
  await expect(page.locator(".footnote-row")).toHaveCount(1);

  // A cited note's record stays in storage: only source-less notes are removed.
  await expect
    .poll(async () => (await storedFootnotes(page)).length, { timeout: 15000 })
    .toBe(1);
  expect((await storedFootnotes(page))[0].sourced).toBe(true);
});

test("Backspace in a text-only footnote with text deletes one character", async ({
  page,
}) => {
  await create(page, "Typed footnote backspace");
  await setPageView(page, false);
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Evidence here.");
  await insertTextOnlyFootnote(page);

  const textarea = page.getByLabel("Footnote 1 text");
  await expect(textarea).toBeFocused();
  await page.keyboard.type("ab");
  await expect(textarea).toHaveValue("ab");

  await page.keyboard.press("Backspace");

  await expect(textarea).toHaveValue("a");
  await expect(editor.locator("[data-footnote-id]")).toHaveCount(1);
});

test("a slow frame after inserting a footnote does not pull typing back to the document", async ({
  page,
}) => {
  await create(page, "Slow frame footnote");
  await setPageView(page, false);
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Evidence here.");
  await openResearch(page);
  // Hold every animation frame back, as a busy machine does.
  await page.evaluate(() => {
    const frame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => window.setTimeout(() => frame(callback), 300) as unknown as number;
  });
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Insert footnote at cursor" }).click();

  const textarea = page.getByLabel("Footnote 1 text");
  await expect(textarea).toBeFocused();
  await page.keyboard.type("abc", { delay: 200 });
  await expect(textarea).toHaveValue("abc");
  await expect(editor).toHaveText(/^Evidence here\.\s*1?$/);
});

test("Cite here scrolls back to a caret that was out of view", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1400 });
  await create(page, "Footnote caret scroll");
  await setPageView(page, false);
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.evaluate((el: any) => {
    const words = "Plenty of words to fill the page with enough lines. ".repeat(6);
    el.editor.commands.setContent(
      Array.from({ length: 60 }, () => ({ type: "paragraph", content: [{ type: "text", text: words }] })),
    );
    el.editor.commands.focus("end");
  });
  await openResearch(page);
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Interior Chinatown");
  const scroller = page.locator(".writer-scroll").first();
  await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(500);
  await scroller.evaluate((el) => { el.scrollTop = 0; });
  await page.getByRole("button", { name: "Cite here", exact: true }).click();
  await expect(editor.locator("[data-footnote-id]")).toHaveCount(1);
  // The marker sits at the old caret, at the end of the text.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const marker = document.querySelector("[data-footnote-id]")!.getBoundingClientRect();
        const box = document.querySelector(".writer-scroll")!.getBoundingClientRect();
        return marker.top >= box.top && marker.bottom <= box.bottom;
      }),
    )
    .toBe(true);
});

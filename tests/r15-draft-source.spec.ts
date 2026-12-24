import { expect, test, type Locator, type Page } from "@playwright/test";
import { create, setPageView } from "./pages-helpers";
import { textPdf } from "../src/research/pdf/testPdfs";

// L2: "Enter manually" opens an empty form. The source is stored only when something is typed.

const heading = (page: Page) => page.locator('.group-title[data-row-id="research"]');
const sidebarRows = (page: Page) => page.locator('.sidebar [data-group="research"] .entry-main');
const panel = (page: Page) => page.locator(".research-panel");
const rows = (page: Page) => page.locator(".source-item");
const card = (page: Page) => page.locator(".citation-card");
const enter = (scope: Page | Locator) => scope.getByRole("button", { name: "Enter manually", exact: true });
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });

/** What is on disk. The browser preview writes a quarter second after a change, so wait past that before reading. */
async function stored(page: Page, title: string) {
  await page.waitForTimeout(600);
  return page.evaluate((t) => {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith("folio.preview.project.")) continue;
      const p = JSON.parse(localStorage.getItem(key)!);
      if (p.title === t)
        return {
          revision: p.revision as number,
          sources: (p.research?.sources ?? []) as { id: string; kind: string; title: string; authors: string[]; publisher?: string; pdf?: { name: string } }[],
          footnotes: (p.research?.footnotes ?? []) as { sourceId?: string }[],
          notes: (p.research?.notes ?? []) as { kind: string; text: string; sourceId?: string }[],
        };
    }
    throw new Error("no stored project " + t);
  }, title);
}

async function openPanel(page: Page) {
  await heading(page).click();
  await expect(panel(page)).toBeVisible();
}

async function start(page: Page, title: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await create(page, title);
  await openPanel(page);
}

const caret = (input: Locator) => input.evaluate((el) => (el as HTMLInputElement).selectionStart);

async function secondProject(page: Page, title: string) {
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}
const goToProject = (page: Page, title: string) => page.locator(".project-tab").filter({ hasText: title }).locator("button").first().click();

test("panel: Enter manually twice makes one open draft, and neither it nor a choice from a list is written", async ({ page }) => {
  await start(page, "Draft blank");
  const before = await stored(page, "Draft blank");

  await enter(page).click();
  await enter(page).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(field(page, "Title")).toBeVisible();
  await expect(sidebarRows(page)).toHaveCount(0);
  expect((await stored(page, "Draft blank")).revision).toBe(before.revision);
  expect((await stored(page, "Draft blank")).sources).toEqual([]);

  // Putting the caret in a field, adding an empty name row and picking from a list are not typing.
  await field(page, "Title").click();
  await page.getByRole("button", { name: "Add editor", exact: true }).click();
  await expect(field(page, "Editor 1 organisation or literal name")).toBeVisible();
  await page.getByRole("button", { name: "Source type", exact: true }).click();
  await page.getByRole("option", { name: "Thesis or dissertation", exact: true }).click();
  await page.getByRole("button", { name: "Type of work", exact: true }).click();
  await page.getByRole("option", { name: "Master's thesis", exact: true }).click();
  await expect(page.getByRole("button", { name: "Type of work", exact: true })).toContainText("Master's thesis");

  await expect(sidebarRows(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();
  const after = await stored(page, "Draft blank");
  expect(after.sources).toEqual([]);
  expect(after.revision).toBe(before.revision);
});

test("panel: the first character makes exactly one source in one change, and the field keeps focus and caret", async ({ page }) => {
  await start(page, "Draft type");
  const before = await stored(page, "Draft type");
  await enter(page).click();
  await page.getByRole("button", { name: "Source type", exact: true }).click();
  await page.getByRole("option", { name: "Journal article", exact: true }).click();
  const title = field(page, "Title");
  await title.click();
  const node = await title.elementHandle();
  expect((await stored(page, "Draft type")).sources, "the caret in the box writes nothing").toEqual([]);

  await page.keyboard.type("S");
  await expect(title).toBeFocused();
  expect(await caret(title)).toBe(1);
  const one = await stored(page, "Draft type");
  expect(one.sources.map((s) => [s.title, s.kind])).toEqual([["S", "journal"]]);
  expect(one.revision).toBe(before.revision + 1);
  await expect(rows(page)).toHaveCount(1);
  await expect(sidebarRows(page)).toHaveText(["Bibliography", "S"]);

  await page.keyboard.type("alt Marsh");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.type("X");
  await expect(title).toHaveValue("Salt MarsXh");
  expect(await node!.evaluate((el) => el === document.activeElement), "the very same field, not a new one").toBe(true);
  const all = await stored(page, "Draft type");
  expect(all.sources).toHaveLength(1);
  expect(all.sources[0].title).toBe("Salt MarsXh");
});

test("panel: every way of leaving a blank draft leaves nothing behind", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await start(page, "Draft leave");
  await enter(page).click();
  await field(page, "Title").fill("Kept source");
  await rows(page).locator(".source-toggle").click();
  const before = await stored(page, "Draft leave");
  const nothingLeft = async (how: string) => {
    const now = await stored(page, "Draft leave");
    expect(now.sources.map((s) => s.title), how).toEqual(["Kept source"]);
    expect(now.revision, how).toBe(before.revision);
  };
  const draft = async () => {
    await enter(page).click();
    await expect(rows(page)).toHaveCount(2);
  };

  await draft();
  await rows(page).nth(1).locator(".source-toggle").click();
  await expect(rows(page)).toHaveCount(1);
  await expect(enter(page), "its own arrow, clicked").toBeFocused();
  await nothingLeft("its own arrow, clicked");

  await draft();
  await rows(page).nth(1).locator(".source-toggle").focus();
  await page.keyboard.press("Enter");
  await expect(rows(page)).toHaveCount(1);
  await expect(enter(page), "its own arrow, from the keyboard").toBeFocused();
  await nothingLeft("its own arrow, from the keyboard");

  await draft();
  await rows(page).nth(1).getByRole("button", { name: "Delete source", exact: true }).click();
  await expect(rows(page)).toHaveCount(1);
  await nothingLeft("Delete source");

  await draft();
  await page.getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Sources", exact: true }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(enter(page), "another tab").not.toBeFocused();
  await nothingLeft("another tab");

  await draft();
  await rows(page).first().locator(".source-toggle").click();
  await expect(rows(page)).toHaveCount(1);
  await expect(enter(page), "another source opened from the list").not.toBeFocused();
  await nothingLeft("another source opened from the list");

  await draft();
  await sidebarRows(page).filter({ hasText: "Kept source" }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(enter(page), "another source opened from the sidebar").not.toBeFocused();
  await nothingLeft("another source opened from the sidebar");

  await draft();
  await page.getByRole("button", { name: "Close research", exact: true }).click();
  await expect(panel(page)).toHaveCount(0);
  await openPanel(page);
  await expect(rows(page)).toHaveCount(1);
  await nothingLeft("the panel closed");

  await draft();
  await secondProject(page, "Draft elsewhere");
  await openPanel(page);
  await expect(rows(page)).toHaveCount(0);
  expect((await stored(page, "Draft elsewhere")).sources).toEqual([]);
  await goToProject(page, "Draft leave");
  await openPanel(page);
  await expect(rows(page)).toHaveCount(1);
  await nothingLeft("another project");

  await draft();
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();
  await nothingLeft("a reload");
});

test("panel: a blank draft does not follow to another project by its tab", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await start(page, "Tab one");
  // Project two is left with its own Research open, so the panel stays up across the switch.
  await secondProject(page, "Tab two");
  await openPanel(page);
  await goToProject(page, "Tab one");
  await expect(panel(page)).toBeVisible();
  await enter(page).click();
  await expect(rows(page)).toHaveCount(1);
  await goToProject(page, "Tab two");
  await expect(panel(page)).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
  expect((await stored(page, "Tab one")).sources).toEqual([]);
  expect((await stored(page, "Tab two")).sources).toEqual([]);
});

test("panel: what was typed stays when the panel is closed at once", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await start(page, "Draft at once");
  await enter(page).click();
  await field(page, "Title").click();
  await page.keyboard.type("Q");
  await page.getByRole("button", { name: "Close research", exact: true }).click();
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();
  expect((await stored(page, "Draft at once")).sources.map((s) => s.title)).toEqual(["Q"]);
});

test("panel: a paste into another field, and a lone space, each make one source", async ({ page }) => {
  await start(page, "Draft paste");
  const lookup = field(page, "DOI, ISBN, or web address");
  await lookup.fill("Harbour Press");
  await lookup.selectText();
  await page.keyboard.press("ControlOrMeta+c");
  await lookup.fill("");

  await enter(page).click();
  const publisher = field(page, "Publisher");
  await publisher.click();
  await page.keyboard.press("ControlOrMeta+v");
  await expect(publisher).toHaveValue("Harbour Press");
  await expect(publisher).toBeFocused();
  expect(await caret(publisher)).toBe("Harbour Press".length);
  expect((await stored(page, "Draft paste")).sources.map((s) => [s.title, s.publisher])).toEqual([["", "Harbour Press"]]);

  // A space is text: the draft becomes a source, listed as "Untitled source".
  await enter(page).click();
  const title = rows(page).nth(1).getByLabel("Title", { exact: true });
  await title.click();
  await page.keyboard.type(" ");
  await expect(title).toBeFocused();
  expect((await stored(page, "Draft paste")).sources.map((s) => s.title)).toEqual(["", " "]);
});

test("panel: an input-method composition makes one source and goes on in the same field", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "a composition can only be driven through Chromium");
  await start(page, "Draft compose");
  await enter(page).click();
  const title = field(page, "Title");
  await title.click();
  await title.evaluate((el) => {
    const seen: string[] = [];
    (window as any).seen = seen;
    for (const type of ["compositionstart", "compositionend", "blur"]) el.addEventListener(type, () => seen.push(type));
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.imeSetComposition", { text: "k", selectionStart: 1, selectionEnd: 1 });
  await cdp.send("Input.imeSetComposition", { text: "か", selectionStart: 1, selectionEnd: 1 });
  await cdp.send("Input.imeSetComposition", { text: "かな", selectionStart: 2, selectionEnd: 2 });
  expect(await page.evaluate(() => (window as any).seen), "still composing").toEqual(["compositionstart"]);
  await cdp.send("Input.insertText", { text: "仮名" });
  await expect(title).toHaveValue("仮名");
  await expect(title).toBeFocused();
  expect(await caret(title)).toBe(2);
  expect((await stored(page, "Draft compose")).sources.map((s) => s.title)).toEqual(["仮名"]);
});

test("panel: Cite here, Add quote and a dropped PDF each store a blank draft once", async ({ page }) => {
  await start(page, "Draft actions");
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await editor.pressSequentially("Evidence here.");

  await enter(page).click();
  await rows(page).first().getByRole("button", { name: "Cite here", exact: true }).click();
  await expect(editor.locator("[data-footnote-id]")).toHaveCount(1);
  let now = await stored(page, "Draft actions");
  expect(now.sources).toHaveLength(1);
  expect(now.footnotes.map((f) => f.sourceId)).toEqual([now.sources[0].id]);

  await enter(page).click();
  const addQuote = rows(page).nth(1).getByRole("button", { name: "Add quote", exact: true });
  const dialog = page.getByRole("dialog", { name: "Capture quote" });
  await addQuote.click();
  await expect(dialog.getByRole("button", { name: "Source", exact: true })).toContainText("Untitled source");
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(rows(page)).toHaveCount(2);
  now = await stored(page, "Draft actions");
  expect([now.sources.length, now.notes.length], "Cancel stores nothing").toEqual([1, 0]);

  await addQuote.click();
  await dialog.getByLabel("Quotation", { exact: true }).fill("Quoted words");
  await dialog.getByRole("button", { name: "Save to source", exact: true }).click();
  now = await stored(page, "Draft actions");
  expect(now.sources, "Save stores the source once").toHaveLength(2);
  expect(now.notes.map((n) => [n.kind, n.text, n.sourceId])).toEqual([["quote", "Quoted words", now.sources[1].id]]);
  expect(now.footnotes, "what was stored before is still there").toHaveLength(1);
  await expect(rows(page)).toHaveCount(2);

  await enter(page).click();
  await page.locator("details.source-more").evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  const slot = page.locator(".source-pdf-field .drop-target");
  const bytes = Array.from(await textPdf([["A page"]]));
  const dropped = await page.evaluateHandle((list) => {
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array(list)], "dropped.pdf", { type: "application/pdf" }));
    return data;
  }, bytes);
  await slot.dispatchEvent("dragenter", { dataTransfer: dropped });
  await slot.dispatchEvent("drop", { dataTransfer: dropped });
  await expect.poll(async () => (await stored(page, "Draft actions")).sources.map((s) => s.pdf?.name ?? "")).toEqual(["", "", "dropped.pdf"]);
  await expect(rows(page)).toHaveCount(3);

  // Save and insert: the source, the quote and its place in the text.
  await enter(page).click();
  await rows(page).nth(3).getByRole("button", { name: "Add quote", exact: true }).click();
  await dialog.getByLabel("Quotation", { exact: true }).fill("Inserted words");
  await dialog.getByRole("button", { name: "Save and insert", exact: true }).click();
  await expect(editor).toContainText("Inserted words");
  now = await stored(page, "Draft actions");
  expect(now.sources).toHaveLength(4);
  expect(now.notes.map((n) => [n.text, n.sourceId])).toEqual([["Quoted words", now.sources[1].id], ["Inserted words", now.sources[3].id]]);
  expect(now.footnotes.map((f) => f.sourceId)).toEqual([now.sources[0].id, now.sources[3].id]);
});

/** Drops a PDF on the open source the way the Mac app does: a path, which is read before it is attached.
    The browser preview only ever gets File objects, so the read command is stood in for, and answered by the test. */
async function dropPath(page: Page) {
  await page.locator("details.source-more").evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  await page.locator(".source-pdf-field .drop-target").evaluate((slot) => {
    (window as any).__TAURI_INTERNALS__ = {
      invoke: (command: string) => command === "read_dropped_pdf"
        ? new Promise((resolve, reject) => { (window as any).read = { resolve, reject }; })
        : Promise.reject(new Error("not stood in for: " + command)),
    };
    const drop = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(drop, "dataTransfer", { value: { types: ["Files"], files: ["/papers/dropped.pdf"] } });
    slot.dispatchEvent(drop);
  });
  await page.waitForFunction(() => !!(window as any).read);
}

async function finishRead(page: Page) {
  const bytes = Array.from(await textPdf([["A page"]]));
  await page.evaluate((list) => (window as any).read.resolve(new Uint8Array(list)), bytes);
}

const attached = async (page: Page, title: string) => (await stored(page, title)).sources.map((s) => [s.title, s.pdf?.name ?? ""]);

test("panel: a PDF still being read is attached though the Notes tab was opened meanwhile", async ({ page }) => {
  await start(page, "Slow tab");
  await enter(page).click();
  await dropPath(page);
  expect(await attached(page, "Slow tab"), "stored at the drop, before the read").toEqual([["", ""]]);
  await page.getByRole("button", { name: "Notes", exact: true }).click();
  await finishRead(page);
  await expect.poll(() => attached(page, "Slow tab")).toEqual([["", "dropped.pdf"]]);
});

test("panel: a PDF read after the panel closed leaves what was typed since", async ({ page }) => {
  await start(page, "Slow close");
  await enter(page).click();
  await dropPath(page);
  await page.getByRole("button", { name: "Close research", exact: true }).click();
  await openPanel(page);
  await enter(page).click();
  await rows(page).last().getByLabel("Title", { exact: true }).fill("Typed meanwhile");
  await finishRead(page);
  await expect.poll(() => attached(page, "Slow close")).toEqual([["", "dropped.pdf"], ["Typed meanwhile", ""]]);
});

test("panel: a dropped PDF that cannot be read leaves the source and says why", async ({ page }) => {
  await start(page, "Slow fail");
  await enter(page).click();
  await dropPath(page);
  await page.evaluate(() => (window as any).read.reject("That PDF could not be read."));
  await expect(panel(page).getByText("That PDF could not be read.")).toBeVisible();
  await expect(rows(page)).toHaveCount(1);
  expect(await attached(page, "Slow fail")).toEqual([["", ""]]);
});

async function startCard(page: Page, title: string) {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await page.addInitScript(() => {
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ floating: true }));
  });
  await create(page, title);
  await setPageView(page, true);
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await editor.pressSequentially("Evidence here.");
  await heading(page).click();
  await expect(card(page)).toBeVisible();
}

async function cardDraft(page: Page) {
  await enter(card(page)).click();
  await expect(card(page)).toHaveAttribute("data-stage", "preview");
}

test("card: a blank draft is not written, and Escape, Close, Start over and the full panel drop it", async ({ page }) => {
  await startCard(page, "Card blank");
  const before = await stored(page, "Card blank");
  const nothingLeft = async (how: string) => {
    const now = await stored(page, "Card blank");
    expect(now.sources, how).toEqual([]);
    expect(now.revision, how).toBe(before.revision);
    await expect(sidebarRows(page)).toHaveCount(0);
  };

  await cardDraft(page);
  await nothingLeft("Enter manually");
  await page.getByRole("button", { name: "Source type", exact: true }).click();
  await page.getByRole("option", { name: "Journal article", exact: true }).click();
  await nothingLeft("a type picked");
  await page.keyboard.press("Escape");
  await expect(card(page)).toHaveCount(0);
  await nothingLeft("Escape");

  await heading(page).click();
  await cardDraft(page);
  await card(page).getByRole("button", { name: "Close citation card", exact: true }).click();
  await expect(card(page)).toHaveCount(0);
  await nothingLeft("Close");

  await heading(page).click();
  await cardDraft(page);
  await card(page).getByRole("button", { name: "Start over", exact: true }).click();
  await nothingLeft("Start over");

  await cardDraft(page);
  await card(page).getByRole("button", { name: "Open full research panel", exact: true }).click();
  await expect(panel(page)).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
  await nothingLeft("the full panel");
});

test("card: a blank draft does not follow to another project", async ({ page }) => {
  await startCard(page, "Card one");
  // Project two is left with its own Research open, so coming back to it shows the card again.
  await secondProject(page, "Card two");
  await heading(page).click();
  await expect(card(page)).toBeVisible();
  await goToProject(page, "Card one");
  await heading(page).click();
  await cardDraft(page);
  await goToProject(page, "Card two");
  await expect(card(page)).toHaveAttribute("data-stage", "new");
  expect((await stored(page, "Card one")).sources).toEqual([]);
  expect((await stored(page, "Card two")).sources).toEqual([]);
});

test("card: the first character makes one source and keeps the field, and Cite here on a blank draft makes both", async ({ page }) => {
  await startCard(page, "Card type");
  await cardDraft(page);
  const before = await stored(page, "Card type");
  const title = card(page).getByLabel("Title", { exact: true });
  await title.click();
  const node = await title.elementHandle();
  await page.keyboard.type("C");
  await expect(title).toBeFocused();
  expect(await caret(title)).toBe(1);
  const one = await stored(page, "Card type");
  expect(one.sources.map((s) => s.title)).toEqual(["C"]);
  expect(one.revision).toBe(before.revision + 1);
  await page.keyboard.type("oast");
  expect(await node!.evaluate((el) => el === document.activeElement), "the very same field").toBe(true);
  await page.keyboard.press("Escape");
  await expect(card(page)).toHaveCount(0);
  expect((await stored(page, "Card type")).sources.map((s) => s.title)).toEqual(["Coast"]);

  // Typed and closed at once.
  await heading(page).click();
  await cardDraft(page);
  await card(page).getByLabel("Title", { exact: true }).click();
  await page.keyboard.type("Q");
  await page.keyboard.press("Escape");
  expect((await stored(page, "Card type")).sources.map((s) => s.title)).toEqual(["Coast", "Q"]);

  await heading(page).click();
  await cardDraft(page);
  await card(page).getByRole("button", { name: "Cite here", exact: true }).click();
  await expect(card(page)).toHaveAttribute("data-stage", "cited");
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true }).locator("[data-footnote-id]")).toHaveCount(1);
  const cited = await stored(page, "Card type");
  expect(cited.sources.map((s) => s.title)).toEqual(["Coast", "Q", ""]);
  expect(cited.footnotes.map((f) => f.sourceId)).toEqual([cited.sources[2].id]);
});

import { expect, test, type Page } from "@playwright/test";
import { create, para, setPageView } from "./pages-helpers";
import { textPdf } from "../src/research/pdf/testPdfs";
import { showTuckedSidebar } from "./helpers/settings";

// L4: "Citations and notes" is the last block of the Research panel on every tab, with "Citation rules" after it, and
// Insert footnote writes the mark and its record as one step of Undo.

const TAB = process.env.PW_BROWSER === "webkit" ? "Alt+Tab" : "Tab";
const INSERT = "Insert footnote at cursor";

const panelOf = (page: Page) => page.locator(".research-panel");
const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
const tab = (page: Page, name: string) => panelOf(page).getByRole("navigation", { name: "Research sections" }).getByRole("button", { name, exact: true });
const insert = (page: Page) => page.getByRole("button", { name: INSERT });
const block = (page: Page) => panelOf(page).locator('[data-fold="citations"]');
const blockHead = (page: Page) => panelOf(page).getByRole("button", { name: "Citations and notes", exact: true });
const rulesHead = (page: Page) => panelOf(page).getByRole("button", { name: "Citation rules", exact: true });

async function openResearch(page: Page) {
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(panelOf(page)).toBeVisible();
}

async function start(page: Page, title: string) {
  await create(page, title);
  await setPageView(page, false);
}

/** The open project as saved: its footnote records, the marks in its writing, and the rest. */
const stored = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    const marks: string[] = [];
    let words = "";
    const walk = (node: any) => {
      if (node?.type === "footnoteReference") marks.push(node.attrs.id);
      if (node?.type === "text") words += node.text;
      node?.content?.forEach(walk);
    };
    project.entries.forEach((entry: any) => walk(entry.content));
    const snapshots = JSON.parse(localStorage.getItem("folio.preview.snapshots." + project.id) ?? "[]");
    return {
      records: (project.research?.footnotes ?? []) as { id: string }[],
      style: project.research?.citationStyle as string | undefined,
      settings: project.documentSettings ?? {},
      content: project.entries[0].content,
      snapshots: snapshots.map((s: any) => s.name) as string[],
      marks,
      words,
    };
  });

for (const where of ["Sources", "Notes"] as const) {
  const whose = where === "Sources" ? "the block's button on Sources" : "the Notes tab's own button";
  test(`Insert footnote from ${whose}: one mark and one record, one step of Undo`, async ({ page }) => {
    await start(page, "L4 insert");
    await editorOf(page).click();
    await page.keyboard.type("word");
    await expect.poll(async () => (await stored(page)).words).toBe("word");
    await openResearch(page);
    await tab(page, where).click();
    const before = (await stored(page)).records;

    await insert(page).click();
    await expect.poll(async () => (await stored(page)).marks.length).toBe(1);
    const after = await stored(page);
    expect(after.records.length).toBe(before.length + 1);
    expect(after.records.at(-1)!.id).toBe(after.marks[0]);

    // Back to the writing: a note field that has the keyboard keeps its own undo.
    await editorOf(page).focus();
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(async () => (await stored(page)).marks).toEqual([]);
    expect((await stored(page)).records).toEqual(before);
    expect((await stored(page)).words).toBe("word");
    await expect(editorOf(page)).toContainText("word");

    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expect.poll(async () => (await stored(page)).marks).toEqual(after.marks);
    expect((await stored(page)).records).toEqual(after.records);
  });

  test(`An editor that refuses the change: ${whose} writes nothing and moves no focus`, async ({ page }) => {
    await start(page, "L4 refused");
    await editorOf(page).click();
    await page.keyboard.type("word");
    await expect.poll(async () => (await stored(page)).words).toBe("word");
    await openResearch(page);
    await tab(page, where).click();
    const before = await stored(page);
    await page.locator(".ProseMirror").first().evaluate((el) => (el as any).editor.view.setProps({ dispatchTransaction: () => {} }));

    await insert(page).focus();
    await page.keyboard.press("Enter");
    // Longer than the save waits, so a record written without its mark would be on disk.
    await page.waitForTimeout(1200);
    await expect(insert(page)).toBeFocused();
    const now = await stored(page);
    expect(now.records).toEqual(before.records);
    expect(now.marks).toEqual([]);
    await expect(editorOf(page)).toHaveText("word");
  });
}

test("A footnote put in from the block leaves no note field waiting to take the keyboard", async ({ page }) => {
  await start(page, "L4 pending");
  await editorOf(page).click();
  await page.keyboard.type("word");
  await openResearch(page);
  await insert(page).click();
  await expect.poll(async () => (await stored(page)).marks.length).toBe(1);
  await editorOf(page).focus();
  await tab(page, "Notes").click();
  const [id] = (await stored(page)).marks;
  const field = panelOf(page).locator(`textarea[data-research-id="${id}"]`);
  await expect(field).toBeVisible();
  await page.waitForTimeout(300);
  await expect(field).not.toBeFocused();
});

test("Every tab has the block, then the rules, then the foot line, and one Insert footnote button", async ({ page }) => {
  await start(page, "L4 tabs");
  await openResearch(page);
  // A source with a PDF brings the PDFs tab.
  await page.locator('input[accept=".pdf,application/pdf"]').first().setInputFiles({
    name: "one.pdf", mimeType: "application/pdf", buffer: Buffer.from(await textPdf([["L4"]])),
  });
  for (const name of ["Sources", "Notes", "From this folder", "PDFs"]) {
    await tab(page, name).click();
    await expect(tab(page, name)).toHaveAttribute("aria-pressed", "true");
    await expect(block(page), name).toBeVisible();
    await expect(insert(page), name).toHaveCount(1);
    const order = await panelOf(page).locator(".research-body").evaluate((body) =>
      [...body.children].slice(-5).map((el) =>
        el.getAttribute("data-fold") ?? (el.getAttribute("role") === "separator" ? "rule" : el.classList[0])));
    expect(order, name).toEqual(["rule", "citations", "rule", "citation-rules", "research-help"]);
  }
});

/** One section reading "Tide pools matter.", a Chicago citation after its full stop. */
async function seedCitation(page: Page) {
  await page.evaluate((content) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    project.entries[0].content = content;
    project.entries[0].text = "Tide pools matter.";
    project.research = {
      sources: [{ id: "src-okafor", kind: "book", title: "Coastal Methods", authors: ["Tunde Okafor"], publisher: "Harbor Press", year: "2019" }],
      notes: [],
      footnotes: [{ id: "fn-1", text: "", sourceId: "src-okafor" }],
    };
    localStorage.setItem(key, JSON.stringify(project));
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.lastProject", project.id);
  }, { type: "doc", content: [{ type: "paragraph", content: [...para("Tide pools matter.").content!, { type: "footnoteReference", attrs: { id: "fn-1" } }] }] });
  await page.reload();
  await expect(editorOf(page)).toContainText("Tide pools matter");
}

async function choose(page: Page, row: string, option: string) {
  await block(page).getByRole("button", { name: row, exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

test("The three rows write what Settings reads, and switching the style is one step with a snapshot", async ({ page }) => {
  await create(page, "L4 rows");
  await seedCitation(page);
  await openResearch(page);
  const before = await stored(page);

  await choose(page, "Note placement", "Endnotes");
  await expect.poll(async () => (await stored(page)).settings.notes).toBe("end");
  await choose(page, "Note numbering", "Restart each section");
  await expect.poll(async () => (await stored(page)).settings.noteNumbering).toBe("per-section");
  await expect(rulesHead(page)).toHaveCount(1);

  await choose(page, "Citation style", "APA 7");
  await expect.poll(async () => (await stored(page)).style).toBe("apa");
  const moved = await stored(page);
  expect(moved.snapshots).toContain("Before switching citation style");
  expect(moved.content).not.toEqual(before.content);
  await expect(rulesHead(page)).toHaveCount(0);

  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Settings" });
  for (const [id, value] of [["research.citationStyle", "APA 7"], ["page.notes", "Endnotes"], ["page.noteNumbering", "Restart each section"]]) {
    await expect(dialog.locator(`[data-setting="${id}"] .dropdown-button`)).toHaveText(value);
  }
  await dialog.getByRole("button", { name: "Close", exact: true }).click();

  // One undo takes back the style and the moved citation together.
  await editorOf(page).focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await stored(page)).style).toBeUndefined();
  expect((await stored(page)).content).toEqual(before.content);
  expect((await stored(page)).settings.notes).toBe("end");
  await expect(block(page).getByRole("button", { name: "Citation style", exact: true })).toHaveText("Chicago");
});

test("The two folds are remembered", async ({ page }) => {
  await start(page, "L4 folds");
  await page.evaluate(() => {
    localStorage.setItem("personal-word.restoreTabs", "true");
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    localStorage.setItem("folio.lastProject", JSON.parse(localStorage.getItem(key)!).id);
  });
  await openResearch(page);
  await expect(blockHead(page)).toHaveAttribute("aria-expanded", "true");
  await expect(rulesHead(page)).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByLabel("Use repeat citation rules", { exact: true })).toBeHidden();
  await blockHead(page).click();
  await rulesHead(page).click();
  await expect(insert(page)).toBeHidden();
  await page.reload();
  await expect(editorOf(page)).toBeVisible();
  if (!(await panelOf(page).isVisible())) await openResearch(page);
  await expect(blockHead(page)).toHaveAttribute("aria-expanded", "false");
  await expect(rulesHead(page)).toHaveAttribute("aria-expanded", "true");
});

test("Research 260 px wide in a 600 px window: the rules scroll into reach and nothing is cut", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("personal-word.asidePanelWidth", "260"));
  await page.setViewportSize({ width: 1240, height: 600 });
  await start(page, "L4 room");
  await openResearch(page);
  const items = Array.from({ length: 30 }, (_, i) => ({
    id: `s${i}`, type: "book", title: `Source number ${i + 1}`, author: [{ family: `Author${i + 1}`, given: "A." }],
    publisher: "Press", issued: { "date-parts": [[2000 + (i % 20)]] },
  }));
  await panelOf(page).getByRole("button", { name: "Import file", exact: true }).click();
  await page.locator('input[aria-label^="Zotero"]').setInputFiles({ name: "many.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(items)) });
  await page.getByRole("button", { name: "Add sources" }).click();
  await expect(panelOf(page).locator("button.source-toggle.row")).toHaveCount(30);
  expect(Math.round((await page.locator(".research-aside").boundingBox())!.width)).toBe(260);

  await rulesHead(page).click();
  await page.getByLabel("Use repeat citation rules", { exact: true }).check();
  const last = page.getByRole("button", { name: "Back-to-back repeat", exact: true });
  await expect(blockHead(page)).toHaveAttribute("aria-expanded", "true");
  await panelOf(page).locator(".research-body").evaluate((el) => { el.scrollTop = 0; });
  await rulesHead(page).focus();
  for (let i = 0; i < 8 && !(await last.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press(TAB);
  await expect(last).toBeFocused();

  const room = await last.evaluate((el) => {
    const body = el.closest(".research-body");
    if (!body) return { inBody: false, cut: ["not in the body"], scrolled: [] as string[] };
    const outer = body.getBoundingClientRect(), r = el.getBoundingClientRect(), ring = 3;
    const cut = [
      r.left - ring < outer.left - 0.5 ? "left" : "", r.right + ring > outer.right + 0.5 ? "right" : "",
      r.top - ring < outer.top - 0.5 ? "top" : "", r.bottom + ring > outer.bottom + 0.5 ? "bottom" : "",
    ].filter(Boolean);
    const scrolled: string[] = [];
    for (let a = body.parentElement; a; a = a.parentElement) if (a.scrollTop || a.scrollLeft) scrolled.push(a.className || a.tagName);
    return { inBody: true, cut, scrolled };
  });
  expect(room).toEqual({ inBody: true, cut: [], scrolled: [] });

  await panelOf(page).locator(".research-body").hover();
  await page.mouse.wheel(0, -20000);
  const first = panelOf(page).locator("button.source-toggle.row").first();
  await expect.poll(async () => {
    const box = (await first.boundingBox())!, outer = (await panelOf(page).locator(".research-body").boundingBox())!;
    return box.y >= outer.y && box.y + box.height <= outer.y + outer.height;
  }).toBe(true);
});

test("Both sections put their boxes at one end edge, clear of the rail's longest mark", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await start(page, "L4 edge");
  await openResearch(page);
  await tab(page, "Notes").click();
  for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Add note", exact: true }).click();
  await rulesHead(page).click();
  await page.getByLabel("Use repeat citation rules", { exact: true }).check();
  await expect(page.locator(".research-rail .spy-line").first()).toBeVisible();
  const at = await panelOf(page).evaluate((panel) => {
    const boxes = [...panel.querySelectorAll('[data-fold="citations"] .field-row, .citation-rules .field-row')].map((row) => {
      const [name, box] = [row.firstElementChild!.getBoundingClientRect(), row.querySelector(".dropdown-button")!.getBoundingClientRect()];
      return { beside: box.top < name.bottom, end: Math.round(box.right) };
    });
    // The mark of a headed group ("Text-only notes") at its full length, as when that group is on top.
    const mark = panel.querySelector<HTMLElement>('.research-rail .spy-line[data-row-id^="group:"]')!;
    return { boxes, mark: Math.round(mark.getBoundingClientRect().right - mark.offsetWidth) };
  });
  expect(at.boxes).toHaveLength(5);
  expect(at.boxes.map((b) => b.beside)).toEqual(Array(5).fill(true));
  expect(new Set(at.boxes.map((b) => b.end)).size).toBe(1);
  expect(at.boxes[0].end).toBeLessThanOrEqual(at.mark);
});

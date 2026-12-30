import { expect, test, type Page } from "@playwright/test";
import { seedSections } from "./helpers/sectionScroll";
import { insertFootnote } from "./helpers/research";

// Notes and citations that stand in several places, or in none: fragments put in twice, passages deleted with their
// marks, the checks before an export, and the number a note shows in the margin.

const PRE = "folio.preview.project.";
const mark = (id: string) => ({ type: "footnoteReference", attrs: { id } });
const para = (text: string, ...rest: object[]) => ({ type: "paragraph", content: [{ type: "text", text }, ...rest] });
const BIRD = { id: "bird", kind: "book", title: "Birds", authors: ["Bob Bird"], year: "2010", publisher: "Press" };
const DOE = { id: "doe", kind: "book", title: "Deer", authors: ["Dan Doe"], year: "2015", publisher: "Press" };

/** One section per item of `sections`, `fragment` as the project's first entry ("Scraps"), and the research. */
async function start(page: Page, { sections, fragment, research, settings }: { sections: object[][]; fragment?: object[]; research: object; settings?: object }) {
  await page.setViewportSize({ width: 1800, height: 950 });
  await seedSections(page, { count: sections.length, blocks: (i) => sections[i] });
  await page.evaluate(([prefix, fragment, research, settings]) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith(prefix as string))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    if (fragment) p.entries.unshift({ ...p.entries[0], id: "00000000-0000-4000-9000-000000000001", kind: "fragment", title: "Scraps", text: "Passage", content: { type: "doc", content: fragment } });
    p.research = { sources: [], notes: [], footnotes: [], ...(research as object) };
    p.documentSettings = { ...p.documentSettings, ...(settings as object) };
    localStorage.setItem(key, JSON.stringify(p));
  }, [PRE, fragment, research, settings] as const);
  await page.reload();
  await expect(writing(page)).toBeVisible();
}
const writing = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
const saved = (page: Page) => page.evaluate((prefix) => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith(prefix))!)!), PRE);
const snapshots = (page: Page) => page.evaluate(() => {
  const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.snapshots."));
  return key ? (JSON.parse(localStorage.getItem(key)!) as { name: string }[]).map((s) => s.name) : [];
});
const heading = (page: Page, name: string) => page.locator(".group-title").filter({ hasText: new RegExp(`^${name}$`) });
// Tiptap's focus command focuses the page once more in the next frame: wait for that, or it takes the keyboard back from what opens next.
const caretToEnd = (page: Page) => writing(page).evaluate(async (el: any) => {
  el.editor.view.focus();
  el.editor.commands.focus("end");
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
});
async function undo(page: Page) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("ControlOrMeta+z");
}
async function openSource(page: Page, title: string) {
  await heading(page, "Research").click();
  const row = page.locator(".source-item").filter({ hasText: title });
  await row.locator("button.source-toggle.row").click();
  return row;
}

test("a fragment put in twice has a citation of its own in each place, and one press takes the last one back", async ({ page }) => {
  await start(page, {
    sections: [[para("Start.")]], fragment: [para("Passage", mark("n"))],
    research: { sources: [BIRD, DOE], citationStyle: "apa", footnotes: [{ id: "n", text: "", sourceId: "bird" }] },
  });
  await heading(page, "Fragments").click();
  await page.locator(".fragment-title").first().click();
  const append = page.getByRole("button", { name: "Append Scraps to section" });
  await append.click();
  await append.click();
  const paragraphs = writing(page).locator("p");
  await expect(paragraphs).toHaveText(["Start.", "Passage (Bird, 2010)", "Passage (Bird, 2010)"]);
  await expect(page.locator(".fragment-meta")).toContainText("Used 2 times");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  const two = await saved(page);
  expect(two.research.footnotes).toHaveLength(3);

  // The later copy joins another citation; the earlier one keeps its own.
  const row = await openSource(page, "Deer");
  await writing(page).evaluate((el: any) => {
    let at = 0;
    el.editor.state.doc.descendants((node: any, pos: number) => { if (node.type.name === "footnoteReference") at = pos; });
    el.editor.view.focus();
    el.editor.commands.setTextSelection(at);
  });
  await row.getByRole("button", { name: "Cite here", exact: true }).click();
  await expect(paragraphs).toHaveText(["Start.", "Passage (Bird, 2010)", "Passage (Bird, 2010; Doe, 2015)"]);
  await undo(page);
  await expect(paragraphs).toHaveText(["Start.", "Passage (Bird, 2010)", "Passage (Bird, 2010)"]);
  await undo(page);
  await expect(paragraphs).toHaveText(["Start.", "Passage (Bird, 2010)"]);
  await expect.poll(async () => { const p = await saved(page); return [p.research.footnotes.length, p.entries[0].uses.length]; }).toEqual([2, 1]);
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(paragraphs).toHaveText(["Start.", "Passage (Bird, 2010)", "Passage (Bird, 2010)"]);
  await expect.poll(async () => (await saved(page)).research.footnotes).toEqual(two.research.footnotes);
});

test("an older project with one citation in two places shows it in both", async ({ page }) => {
  await start(page, {
    sections: [[para("Alone", mark("n")), para("Together", mark("k"), mark("n"))]],
    research: { sources: [BIRD, DOE], citationStyle: "apa", footnotes: [{ id: "n", text: "", sourceId: "bird" }, { id: "k", text: "", sourceId: "doe" }] },
  });
  await expect(writing(page).locator("p")).toHaveText(["Alone (Bird, 2010)", "Together (Doe, 2015) (Bird, 2010)"]);
});

test("a space is drawn between two marks side by side only where the files print one", async ({ page }) => {
  await start(page, {
    sections: [[para("One", mark("p"), mark("q")), para("Two", mark("r"), mark("s")), para("Three", mark("x"), mark("t"))]],
    research: {
      sources: [BIRD, DOE], citationStyle: "apa",
      footnotes: [
        { id: "p", text: "", sourceId: "bird" }, { id: "q", text: "", sourceId: "doe", narrative: true },
        { id: "r", text: "", sourceId: "doe", narrative: true }, { id: "s", text: "", sourceId: "bird" },
        { id: "x", text: "A note" }, { id: "t", text: "", sourceId: "bird" },
      ],
    },
  });
  await expect(writing(page).locator("p")).toHaveText(["One (Bird, 2010)Doe (2015)", "Two Doe (2015) (Bird, 2010)", "Three1(Bird, 2010)"], { useInnerText: false });
});

test("a source whose last mark is gone shows the note, lets it be unlinked, and is then deleted with a safety snapshot", async ({ page }) => {
  await start(page, {
    sections: [[para("No marks here.")]],
    research: { sources: [BIRD], footnotes: [{ id: "n", text: "Compare the plates", sourceId: "bird", locator: "12" }] },
  });
  const row = await openSource(page, "Birds");
  const remove = row.getByRole("button", { name: "Delete source", exact: true });
  await expect(row.locator(".used-in")).toContainText("0 footnotes, 0 quotes");
  await remove.click();
  await expect(page.getByText("Footnotes can be unlinked.")).toBeVisible();
  const lost = row.getByRole("region", { name: "Not in the text" });
  await expect(lost.getByRole("textbox", { name: "Footnote text" })).toHaveValue("Compare the plates");
  await expect(lost.getByRole("button", { name: "Go to" })).toHaveCount(0);
  await lost.getByRole("button", { name: "Unlink source" }).click();
  await expect(lost).toHaveCount(0);
  await undo(page);
  await expect(lost).toBeVisible();
  await lost.getByRole("button", { name: "Unlink source" }).click();
  await expect(lost).toHaveCount(0);
  await remove.click();
  await expect(page.locator(".source-item")).toHaveCount(0);
  expect(await snapshots(page)).toEqual(["Before deleting source “Birds”"]);
  await expect(page.locator(".notice")).toContainText("Deleted source “Birds”");
  // The writer's words are kept, on the Notes tab.
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await expect(page.locator(".research-panel").getByRole("textbox", { name: "Footnote text" })).toHaveValue("Compare the plates");
  await undo(page);
  await expect.poll(async () => (await saved(page)).research.sources).toEqual([BIRD]);
});

test("the citation check names and opens the section it checked, not the fragment", async ({ page }) => {
  await start(page, {
    sections: [[para("Nothing cited.")], [para("Passage", mark("n"))]], fragment: [para("Passage", mark("n"))],
    research: { sources: [BIRD], footnotes: [{ id: "n", text: "", sourceId: "bird" }] },
  });
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("menuitem", { name: "PDF", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Check citations before export" });
  await expect(dialog.locator(".quiet-note")).toHaveText("in Section 2");
  await dialog.getByRole("button", { name: "Go to citation" }).click();
  await expect(writing(page)).toHaveText(/^Passage/);
  await expect(page.getByRole("button", { name: "Rename section" })).toHaveText("Section 2");
  await expect.poll(() => writing(page).evaluate((el: any) => el.editor.state.selection.node?.attrs.id)).toBe("n");
  // Research names the manuscript before the fragment too.
  const row = await openSource(page, "Birds");
  await expect(row.locator(".footnote-where")).toContainText("in Section 2");
});

test("with Restart each section the margin shows the number of the mark, by pointer", async ({ page }) => {
  await start(page, {
    sections: [[para("First", mark("a"))], [para("Second", mark("b"))]],
    research: { footnotes: [{ id: "a", text: "Note of the first" }, { id: "b", text: "Note of the second" }] },
    settings: { noteNumbering: "per-section" },
  });
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Section 2/ }).first().click();
  await expect(writing(page)).toContainText("Second");
  const number = writing(page).locator("[data-footnote-id]");
  await expect(number).toHaveText("1");
  await number.hover();
  await expect(page.locator(".note-peek")).toContainText("Note of the second");
  await expect(page.locator(".note-peek-number")).toHaveText("1");
});

for (const style of ["apa", undefined] as const) {
  test(`an open fragment shows its citations and its notes, and the paper keeps its own numbers (${style ?? "Chicago"})`, async ({ page }) => {
    await start(page, {
      sections: [[para("Start", mark("s")), para("Cited", mark("d"))]],
      fragment: [para("Passage", mark("n")), para("Remark", mark("t"))],
      // Two works of one writer and year: in one paper they would be 2010a and 2010b.
      research: {
        sources: [BIRD, { ...BIRD, id: "bird2", title: "Nests" }], ...(style && { citationStyle: style }),
        footnotes: [{ id: "n", text: "", sourceId: "bird" }, { id: "t", text: "Said twice." }, { id: "s", text: "First of the paper." }, { id: "d", text: "", sourceId: "bird2" }],
      },
    });
    const rows = page.locator(".footnote-row").filter({ has: page.locator(".footnote-body[role=button]") });
    const paper = style ? ["Start1", "Cited (Bird, 2010)"] : ["Start1", "Cited2"];
    await expect(writing(page).locator("p")).toHaveText(paper);
    await heading(page, "Fragments").click();
    await page.locator(".fragment-title").first().click();
    await page.getByRole("button", { name: "Open in editor" }).click();
    await expect(writing(page).locator("p")).toHaveText(style ? ["Passage (Bird, 2010)", "Remark1"] : ["Passage1", "Remark2"]);
    await expect(rows).toContainText(style ? ["1Said twice."] : ["1Bob Bird, Birds (Press, 2010).", "2Said twice."]);
    // A note put in here gets its row to write in, and is kept.
    await caretToEnd(page);
    await heading(page, "Research").click();
    await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
    await insertFootnote(page);
    const field = page.getByLabel(`Footnote ${style ? 2 : 3} text`);
    await expect(field).toBeFocused();
    await field.fill("New here.");
    await expect.poll(async () => (await saved(page)).research.footnotes.map((n: { text: string }) => n.text)).toContain("New here.");
    await page.locator(".entry-row").filter({ hasText: /^Section 1/ }).first().click();
    await expect(writing(page).locator("p")).toHaveText(paper);
    // A saved version prints the fragment's citations and notes too.
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Snapshot", exact: true }).click();
    await page.getByLabel("Snapshot name").fill("With scraps");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
    await page.locator(".versions").getByRole("button", { name: /With scraps/ }).click();
    const printed = page.locator(".version-pages .read-prose");
    await expect(printed).toContainText(style ? /Passage ?\(Bird, 2010\)/ : "Bob Bird, Birds (Press, 2010).");
    await expect(printed).toContainText("New here.");
    await expect(printed).not.toContainText("?");
  });
}

test("the References page says that the list is being formatted, then why it could not be, never how to cite", async ({ page }) => {
  // The engine's file is held back, then refused.
  await page.addInitScript(() => { delete (window as { Worker?: unknown }).Worker; });
  let refuse = () => {};
  const held = new Promise<void>((done) => { refuse = done; });
  await page.route(/apaEngine-.*\.js/, async (route) => { await held; await route.abort(); });
  await start(page, {
    sections: [[para("Cited", mark("n"))]],
    research: { sources: [BIRD], citationStyle: "apa", footnotes: [{ id: "n", text: "", sourceId: "bird" }] },
  });
  await page.getByRole("button", { name: "References", exact: true }).click();
  const list = page.locator(".bibliography-entries").first();
  await expect(list).toContainText("The references are being formatted.");
  await expect(list).not.toContainText("appear here");
  refuse();
  await expect(list).toContainText("The references could not be formatted: ");
});

test("an interview cited in the text only shows its citation in the panel and on the card, and the References page is not left formatting", async ({ page }) => {
  await start(page, {
    sections: [[para("Cited", mark("n"))]],
    research: {
      sources: [{ id: "talk", kind: "interview", title: "Talk", authors: ["Amy Lee"], publishedDate: "2022-03-04", unpublished: true }],
      citationStyle: "apa", footnotes: [{ id: "n", text: "", sourceId: "talk" }],
    },
  });
  const cited = "(A. Lee, personal communication, March 4, 2022)";
  await page.getByRole("button", { name: "References", exact: true }).click();
  const list = page.locator(".bibliography-entries").first();
  await expect(list).toContainText("Sources cited in footnotes appear here.");
  const row = await openSource(page, "Talk");
  await expect(row.locator(".citation-previews .citation-preview")).toHaveText([cited, "A. Lee (personal communication, March 4, 2022)", "Cited in the text only."]);
  // Wide, with the sidebar floating: a press on the citation then opens the card.
  await page.setViewportSize({ width: 2560, height: 1415 });
  await page.evaluate(() => localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ floating: true })));
  await page.reload();
  await writing(page).locator('[data-footnote-id="n"]').click();
  await expect(page.locator(".citation-card .citation-preview")).toHaveText([cited, "Cited in the text only."]);
});

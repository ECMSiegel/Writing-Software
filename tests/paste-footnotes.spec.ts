import { test, expect, type Locator, type Page } from "@playwright/test";
import { sampleById } from "../src/import/pasteSamples";
import { editorCaughtUp } from "./editor-sync";
import { seedSections } from "./helpers/sectionScroll";

// Card D4: footnotes and lists pasted from Word, Google Docs and web pages arrive as the editor's own, in one undo
// step, and what could not come along is said. Every paste here is a made event: the Mac's clipboard is not used.

const p = (text = "") => (text ? { type: "paragraph", content: [{ type: "text", text }] } : { type: "paragraph" });
const editorOf = (page: Page) => page.getByRole("textbox", { name: /^Writing editor/ }).first();
const markers = (page: Page) => editorOf(page).locator("sup[data-footnote-id]");
const notice = (page: Page) => page.locator(".notice");
const undoButton = (page: Page) => page.getByRole("toolbar", { name: "Formatting" }).getByRole("button", { name: "Undo", exact: true });
const undo = (page: Page) => page.keyboard.press("ControlOrMeta+z");
const redo = (page: Page) => page.keyboard.press("ControlOrMeta+Shift+z");

/** What is saved: the words of the first section, its markers' notes in order, and every record. */
const stored = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    const entry = project.entries.find((e: { id: string }) => e.id === project.order[0]);
    const records: { id: string; text: string }[] = project.research?.footnotes ?? [];
    const ids = [...JSON.stringify(entry.content).matchAll(/"footnoteReference","attrs":\{"id":"([^"]+)"/g)].map((m) => m[1]);
    return {
      text: (entry.text as string).replace(/\s+/g, " ").trim(),
      marked: ids.map((id) => records.find((r) => r.id === id)?.text ?? "no record"),
      records: records.map((r) => r.text),
    };
  });

/** One section with these blocks, on screen, with the caret at its end. */
async function open(page: Page, blocks: unknown[] = [p()], scroll?: boolean) {
  await page.setViewportSize({ width: 1600, height: 950 });
  await seedSections(page, { count: scroll ? 2 : 1, scroll, blocks: (i) => (i ? [p("Second section.")] : blocks) });
  await editorOf(page).evaluate((el: any) => el.editor.commands.focus("end"));
  await editorCaughtUp(editorOf(page));
}

type Clip = { html?: string; text?: string };
/** A paste, with what is typed right before and after it (a few ms apart, each an event of its own), and Shift+Cmd+V before it if `plain`. */
const paste = (page: Page, clip: Clip, around: { before?: string; after?: string; plain?: boolean } = {}, into = editorOf(page)) =>
  into.evaluate(async (el: any, { clip, around }) => {
    const next = () => new Promise((done) => setTimeout(done));
    const type = (words?: string) => words && el.editor.view.dispatch(el.editor.state.tr.insertText(words));
    type(around.before);
    await next();
    if (around.plain) el.dispatchEvent(new KeyboardEvent("keydown", { key: "V", code: "KeyV", metaKey: true, shiftKey: true, bubbles: true, cancelable: true }));
    const data = new DataTransfer();
    if (clip.html !== undefined) data.setData("text/html", clip.html);
    if (clip.text !== undefined) data.setData("text/plain", clip.text);
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    await next();
    type(around.after);
  }, { clip, around });
const pasteSample = (page: Page, id: string, around?: Parameters<typeof paste>[2]) => paste(page, sampleById(id), around);

const EMPTY = { text: "", marked: [], records: [] };
const NOTES = {
  "word-footnote": { text: "First paragraph with a footnote.", note: "First footnote text from Word." },
  "docs-footnote": { text: "Google Docs sentence with a note.", note: "Footnote text from Google Docs." },
  "web-wikipedia": { text: "Encyclopedia claim supported by a citation.", note: "Wikipedia reference note text." },
};

for (const [id, { text, note }] of Object.entries(NOTES))
  test(`${id}: the note is a real one, and comes and goes with its words`, async ({ page }) => {
    await open(page);
    await pasteSample(page, id);
    const whole = { text, marked: [note], records: [note] };
    await expect.poll(() => stored(page)).toEqual(whole);
    await expect(markers(page)).toHaveCount(1);
    await expect(editorOf(page)).not.toContainText("[1]");
    await expect(notice(page)).toHaveCount(0);

    await undo(page);
    await expect.poll(() => stored(page)).toEqual(EMPTY);
    await expect(undoButton(page)).toBeDisabled(); // nothing of the paste is left to undo
    await redo(page);
    await expect.poll(() => stored(page)).toEqual(whole);

    await page.reload();
    await expect(markers(page)).toHaveCount(1);
    expect(await stored(page)).toEqual(whole);
  });

for (const [id, items] of Object.entries({
  "word-list": { ol: ["First numbered item", "Second numbered item", "Nested numbered item"], ul: ["First bulleted item", "Nested bulleted item"] },
  "docs-list": { ol: ["First Docs item", "Second Docs item", "Nested Docs item"], ul: ["Bulleted Docs item", "Nested bulleted Docs item"] },
}))
  test(`${id}: its lines are list items, in one step`, async ({ page }) => {
    await open(page);
    await pasteSample(page, id);
    const inLists = async () => {
      for (const [list, lines] of Object.entries(items)) for (const line of lines)
        await expect(editorOf(page).locator(`${list} > li > p`).filter({ hasText: new RegExp(`^${line}$`) })).toHaveCount(1);
    };
    await inLists();
    if (id === "word-list") {
      await expect(editorOf(page).locator(":scope > ol > li")).toHaveCount(2);
      await expect(editorOf(page).locator(":scope > ol > li:nth-child(2) > ol > li")).toHaveText("Nested numbered item");
      await expect(editorOf(page).locator(":scope > ul > li > ul > li")).toHaveText("Nested bulleted item");
      await expect(editorOf(page).locator("ol ol strong")).toHaveText("numbered");
    }
    await expect(notice(page)).toHaveCount(0);
    await expect.poll(async () => (await stored(page)).text).toContain(items.ul[1]);
    await undo(page);
    await expect.poll(() => stored(page)).toEqual(EMPTY);
    await redo(page);
    await expect.poll(async () => (await stored(page)).text).toContain(items.ul[1]);
    await page.reload();
    await inLists();
  });

test("a letter, at once a paste, at once a letter: three steps back, three steps forward", async ({ page }) => {
  await open(page);
  await pasteSample(page, "word-footnote", { before: "a", after: "z" });
  const { text, note } = NOTES["word-footnote"];
  const has = { marked: [note], records: [note] };
  const steps = [EMPTY, { ...EMPTY, text: "a" }, { ...has, text: `a${text}` }, { ...has, text: `a${text}z` }];
  await expect.poll(() => stored(page)).toEqual(steps[3]);
  for (const step of [steps[2], steps[1], steps[0]]) {
    await undo(page);
    await expect.poll(() => stored(page)).toEqual(step);
  }
  for (const step of steps.slice(1)) {
    await redo(page);
    await expect.poll(() => stored(page)).toEqual(step);
  }
});

test("Scroll through sections: a paste as the first edit of a section that ends in a list and has a comment", async ({ page }) => {
  const line = "Here the word stands.";
  await open(page, [p(line), { type: "bulletList", content: [{ type: "listItem", content: [p("last item")] }] }], true);
  // The comment on "word": positions and surroundings as src/editor/commentAnchors.ts takes them.
  await page.evaluate((line) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    const at = line.indexOf("word");
    project.annotations = [{
      id: "c-word", entryId: project.order[0], quote: "word", text: "Check this.", resolved: false, createdAt: "2026-12-16T00:00:00.000Z", kind: "comment",
      anchor: { version: 1, from: at + 1, to: at + 5, entryRevision: 0, prefix: line.slice(0, at), suffix: `${line.slice(at + 4)}\nlast item`, status: "attached" },
    }];
    localStorage.setItem(key, JSON.stringify(project));
  }, line);
  await page.reload();
  await expect(editorOf(page)).toContainText(line);
  const commented = async () => {
    const anchor = await page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
      return JSON.parse(localStorage.getItem(key)!).annotations[0].anchor as { from: number; to: number; status: string };
    });
    // What is saved can be a moment behind the text on the page.
    const words = await editorOf(page).evaluate((el: any, a) => (a.to > el.editor.state.doc.content.size ? "behind" : el.editor.state.doc.textBetween(a.from, a.to)), anchor);
    return `${anchor.status}: ${words}`;
  };
  expect(await commented()).toBe("attached: word");
  await editorOf(page).evaluate((el: any) => el.editor.commands.focus("start"));
  await editorCaughtUp(editorOf(page));

  await pasteSample(page, "word-footnote");
  const { text, note } = NOTES["word-footnote"];
  const saved = async () => ({ ...(await stored(page)), comment: await commented() });
  const pasted = { text: expect.stringMatching(new RegExp(`^${text}.*${line} last item$`)), marked: [note], records: [note], comment: "attached: word" };
  await expect.poll(saved).toEqual(pasted);
  await undo(page);
  await expect.poll(saved).toEqual({ text: `${line} last item`, marked: [], records: [], comment: "attached: word" });
  await redo(page);
  await expect.poll(saved).toEqual(pasted);
  await page.reload();
  await expect(markers(page)).toHaveCount(1);
  expect(await saved()).toEqual(pasted);
});

test("web-fnord: ordinary links stay links, no note and nothing said", async ({ page }) => {
  await open(page);
  await pasteSample(page, "web-fnord");
  await expect.poll(() => stored(page)).toEqual({ ...EMPTY, text: "See fnord and section two for details." });
  await expect(editorOf(page).locator('a[href="#fnord"]')).toHaveText("fnord");
  await expect(editorOf(page).locator('a[href="#section-2"]')).toHaveText("section two");
  await expect(notice(page)).toHaveCount(0);
});

test("word-marker-only: the marker stays as words with its link, and it is said", async ({ page }) => {
  await open(page);
  await pasteSample(page, "word-marker-only");
  await expect(notice(page)).toHaveText("Pasted. 1 footnote couldn't come along.");
  await expect(editorOf(page).locator('a[href="#_ftn1"]')).toHaveText("[1]");
  await expect.poll(() => stored(page)).toEqual({ ...EMPTY, text: "Sentence with an uncopied note.[1]" });
});

test("a table that cannot take the paste: nothing changes, and it is said", async ({ page }) => {
  const cell = (text: string, attrs = {}, type = "tableCell") => ({ type, attrs, content: [p(text)] });
  const table = (...rows: unknown[][]) => ({ type: "table", content: rows.map((content) => ({ type: "tableRow", content })) });
  await open(page, [
    table(["F0", "F1", "F2"].map((t) => cell(t, {}, "tableHeader")), ["f0", "f1", "f2"].map((t) => cell(t))),
    table(
      [cell("H0", {}, "tableHeader"), cell("H1", { rowspan: 49 }, "tableHeader")],
      ...Array.from({ length: 48 }, (_, i) => [cell(`r${i + 1}`)]),
      [cell("L0"), cell("L1")],
    ),
    p(),
  ]);
  await editorOf(page).evaluate((el: any) => {
    let at = 0;
    el.editor.state.doc.descendants((node: any, pos: number) => { if (node.text === "H0") at = pos; });
    el.editor.commands.setTextSelection(at + 1);
  });
  const look = () => editorOf(page).evaluate((el: any) => JSON.stringify(el.editor.getJSON()));
  const [before, saved] = [await look(), await stored(page)];
  const word = sampleById("word-footnote").html;
  const [words, bodies] = [word.slice(0, word.indexOf("<div")), word.slice(word.indexOf("<div"))];
  await paste(page, { html: `<table><tr><td>${words}</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></table>${bodies}`, text: "a" });
  await expect(notice(page)).toHaveText("Nothing was pasted. This part of the table couldn't take it.");
  expect(await look()).toBe(before);
  await page.waitForTimeout(600); // past the save that a change would have made
  expect(await stored(page)).toEqual(saved);
  await expect(undoButton(page)).toBeDisabled();
});

test("Shift held or let go elsewhere does not take the look away; Shift+Cmd+V does, for one paste", async ({ page }) => {
  await open(page);
  const bold = { html: "<p><strong>heavy</strong></p>", text: "heavy" };
  const strong = editorOf(page).locator("strong");
  await page.keyboard.down("Shift");
  await paste(page, bold);
  await page.keyboard.up("Shift");
  await expect(strong).toHaveText("heavy");
  await undo(page);
  await expect(strong).toHaveCount(0);

  await pasteSample(page, "word-footnote", { plain: true });
  await expect(editorOf(page)).toContainText("First paragraph with a footnote.[1]");
  await expect(markers(page)).toHaveCount(0);
  await paste(page, bold);
  await expect(strong).toHaveText("heavy");

  await paste(page, { html: "<p>only a look</p>" }, { plain: true });
  await expect(notice(page)).toHaveText("There are no words on the clipboard to paste.");
  await expect(editorOf(page)).not.toContainText("only a look");
});

const PICTURE = '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">';
for (const [what, html, said] of [
  ["a picture alone", PICTURE, "1 picture"],
  ["pictures, each in a line of its own", `<p>${PICTURE}</p><p>${PICTURE}</p><p><o:p>&nbsp;</o:p></p>`, "2 pictures"],
  ["a picture in a table", `<table><tr><td>${PICTURE}</td></tr></table>`, "1 picture"],
])
  test(`${what}: the selected words stay, and it is said`, async ({ page }) => {
    await open(page, [p("Keep these words")]);
    await editorOf(page).evaluate((el: any) => el.editor.commands.selectAll());
    await paste(page, { html });
    await expect(notice(page)).toHaveText(`Nothing was pasted. ${said} couldn't come along.`);
    await expect(editorOf(page)).toHaveText("Keep these words");
  });

test("a paste without formatting leaves the words of this editor as they are", async ({ page }) => {
  await open(page);
  const text = "five **really** good";
  await paste(page, { html: `<p data-pm-slice="1 1 []">${text}</p>`, text }, { plain: true });
  await expect.poll(() => stored(page)).toEqual({ ...EMPTY, text });
  await expect(editorOf(page).locator("strong")).toHaveCount(0);
});

test("an address with a note, over selected words and over all the text: both land", async ({ page }) => {
  const html = '<p>https://example.org<a id="r" href="#fn1">1</a></p><p id="fn1">Note <a href="#r">back</a></p>';
  await open(page, [p("Old words"), p("and more")]);
  await editorOf(page).evaluate((el: any) => el.editor.commands.setTextSelection({ from: 1, to: 10 }));
  await paste(page, { html, text: "x" });
  await expect.poll(() => stored(page)).toEqual({ text: "https://example.org and more", marked: ["Note"], records: ["Note"] });
  await editorOf(page).evaluate((el: any) => el.editor.commands.selectAll());
  await paste(page, { html, text: "x" });
  await expect.poll(async () => (await stored(page)).text).toBe("https://example.org");
  await expect.poll(async () => (await stored(page)).marked).toEqual(["Note"]);
  await expect(notice(page)).toHaveCount(0);
});

test("a note inside a note, and two in one paragraph: no word is lost or given to another", async ({ page }) => {
  await open(page);
  await paste(page, {
    html: '<p>Main<sup id="cite_ref-a_1-0"><a href="#cite_note-a-1">[a]</a></sup></p>' +
      '<ol><li id="cite_note-a-1"><a href="#cite_ref-a_1-0">^</a> See<sup id="cite_ref-b_2-0"><a href="#cite_note-b-2">[2]</a></sup>.</li></ol>' +
      '<ol><li id="cite_note-b-2"><a href="#cite_ref-b_2-0">^</a> Smith 1984.</li></ol>',
    text: "x",
  });
  await expect(notice(page)).toHaveText("Pasted. 1 footnote couldn't come along.");
  await expect.poll(() => stored(page)).toEqual({ text: "Main ^ Smith 1984.", marked: ["See[2]."], records: ["See[2]."] });
  await editorOf(page).evaluate((el: any) => el.editor.commands.selectAll());
  await paste(page, {
    html: '<p>Hi<a id="fnref1" href="#fn1">1</a><a id="fnref2" href="#fn2">2</a></p>' +
      '<p><span id="fn1">ONE<a href="#fnref1">up</a></span> and <span id="fn2">TWO<a href="#fnref2">up</a></span></p>',
    text: "x",
  });
  await expect.poll(async () => (await stored(page)).marked).toEqual(["ONE", "TWO"]);
  await expect(editorOf(page)).toContainText("and");
});

test("lines deeper than Word's own levels: the section can still be saved", async ({ page }) => {
  await open(page);
  const lines = Array.from({ length: 30 }, (_, i) => `<p style="mso-list:l0 level${i + 1} lfo1"><span style="mso-list:Ignore">1.</span>line ${i + 1}</p>`);
  await paste(page, { html: lines.join(""), text: "x" });
  await expect.poll(async () => (await stored(page)).text).toContain("line 30");
  await page.reload();
  await expect(editorOf(page)).toContainText("line 30");
});

test("reading the clipboard fetches nothing and runs nothing", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (request) => { if (request.url().includes("clipboard.test")) asked.push(request.url()); });
  await open(page);
  const from = "https://clipboard.test/";
  await paste(page, {
    html: `<link rel="stylesheet" href="${from}s.css"><script src="${from}s.js"></script><script>window.__ran = "script"</script>` +
      `<img src="${from}p.png" onerror="window.__ran = 'picture'"><img src="data:image/png,x" onerror="window.__ran = 'data picture'">` +
      `<iframe src="${from}f.html"></iframe><video src="${from}v.mp4" poster="${from}v.png"></video><svg onload="window.__ran = 'svg'"></svg>` +
      sampleById("word-footnote").html,
  });
  await expect(markers(page)).toHaveCount(1);
  await expect(notice(page)).toHaveText("Pasted. 2 pictures couldn't come along.");
  await page.waitForTimeout(500); // time for a request or a handler to come
  expect(asked).toEqual([]);
  expect(await page.evaluate(() => (window as { __ran?: string }).__ran)).toBeUndefined();
});

test("a paste from this editor is left as it is", async ({ page }) => {
  await open(page);
  await paste(page, { html: sampleById("word-marker-only").html.replace("<p ", '<p data-pm-slice="0 0 []" ') });
  await expect(editorOf(page).locator('a[href="#_ftn1"]')).toHaveText("[1]");
  await page.waitForTimeout(100); // a notice would come in the same moment as the paste
  await expect(notice(page)).toHaveCount(0);
});

// HOLD: about thirty lists inside each other cannot be saved, wherever in the text they end up.
const nest = (deep: number): object => ({
  type: "bulletList",
  content: [{ type: "listItem", content: [p(`level ${deep}`), ...(deep > 1 ? [nest(deep - 1)] : [])] }],
});
const nestHtml = (deep: number): string => `<ul><li><p>pasted ${deep}</p>${deep > 1 ? nestHtml(deep - 1) : ""}</li></ul>`;
/** The caret goes to the end of the innermost line; the end of the text is after the lists. */
const toInnermost = (editor: Locator) =>
  editor.evaluate((el: any) => {
    el.editor.state.doc.descendants((node: any, pos: number) => {
      if (node.isText && node.text === "level 1") el.editor.commands.setTextSelection(pos + node.nodeSize);
    });
  });

test("a paste that would nest lists too deep to save is refused and said, and the section stays saved", async ({ page }) => {
  await open(page, [nest(21)]);
  await toInnermost(editorOf(page));
  await editorCaughtUp(editorOf(page));
  const before = await stored(page);
  await paste(page, { html: nestHtml(14) });
  await expect(notice(page)).toContainText("Nothing was pasted");
  await expect(editorOf(page)).not.toContainText("pasted");
  await expect(page.locator(".save-status")).toHaveText("Saved");
  expect(await stored(page)).toEqual(before);
});

test("in a fragment too: too deep is refused and said, and a paste that can be saved goes in", async ({ page }) => {
  await open(page, [nest(21)]);
  await page.keyboard.press("ControlOrMeta+a");
  await page.getByRole("button", { name: "Move to Fragments" }).click();
  await page.locator(".group-title").filter({ hasText: /^Fragments$/ }).click();
  await page.locator(".fragment-library .fragment-item").getByRole("button", { name: /^level 21/ }).first().click();
  const fragment = page.locator(".fragment-library .fragment-text");
  await toInnermost(fragment);
  const kept = () => page.evaluate(() => Object.entries(localStorage).filter(([key]) => key.startsWith("folio.preview.project.")).map(([, value]) => value).join());
  await paste(page, { html: nestHtml(14) }, {}, fragment);
  await expect(notice(page).filter({ hasText: "Nothing was pasted: here it would nest lists or tables deeper than a fragment can be saved." })).toBeVisible();
  await expect(fragment).not.toContainText("pasted");
  await paste(page, { html: nestHtml(2) }, {}, fragment);
  await expect(fragment).toContainText("pasted 1");
  await expect.poll(kept).toContain("pasted 1");
  await expect(page.locator(".save-status")).toHaveText("Saved");
});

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

for (const id of ["word-footnote"] as const)
  test(`${id}: the note is a real one, and comes and goes with its words`, async ({ page }) => {
    const { text, note } = NOTES[id];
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

const PICTURE = '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">';
for (const [what, html, said] of [
  ["a picture in a table", `<table><tr><td>${PICTURE}</td></tr></table>`, "1 picture"],
])
  test(`${what}: the selected words stay, and it is said`, async ({ page }) => {
    await open(page, [p("Keep these words")]);
    await editorOf(page).evaluate((el: any) => el.editor.commands.selectAll());
    await paste(page, { html });
    await expect(notice(page)).toHaveText(`Nothing was pasted. ${said} couldn't come along.`);
    await expect(editorOf(page)).toHaveText("Keep these words");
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

test("typing in a fragment too: Tab stops where one list more could not be saved, says so, and the rest is saved", async ({ page }) => {
  await open(page, [nest(21)]);
  await page.keyboard.press("ControlOrMeta+a");
  await page.getByRole("button", { name: "Move to Fragments" }).click();
  await page.locator(".group-title").filter({ hasText: /^Fragments$/ }).click();
  await page.locator(".fragment-library .fragment-item").getByRole("button", { name: /^level 21/ }).first().click();
  const fragment = page.locator(".fragment-library .fragment-text");
  await toInnermost(fragment);
  for (let deep = 22; deep <= 30; deep++) {
    await fragment.press("Enter");
    await fragment.press("Tab");
    await fragment.pressSequentially("typed " + deep);
  }
  await expect(notice(page).filter({ hasText: "Nothing was changed: here it would nest lists or tables deeper than a fragment can be saved." })).toBeVisible();
  const kept = () => page.evaluate(() => Object.entries(localStorage).filter(([key]) => key.startsWith("folio.preview.project.")).map(([, value]) => value).join());
  await expect.poll(kept).toContain("typed 30");
  await expect(page.locator(".save-status")).toHaveText("Saved");
});

// A passage copied in another project: its marks come with it, its notes do not.
const FOREIGN = '<p data-pm-slice="1 1 []">Copied<sup data-footnote-id="of-another-project" class="footnote-reference">※</sup> words</p>';

test("a fragment in the panel takes such a passage without the mark too", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 950 });
  await seedSections(page, { count: 1, fragments: 1 });
  await page.locator(".group-title").filter({ hasText: /^Fragments$/ }).click();
  await page.locator(".fragment-title").first().click();
  const text = page.getByRole("textbox", { name: /^Fragment text/ });
  await text.evaluate((el: any) => el.editor.commands.focus("end"));
  await paste(page, { html: FOREIGN, text: "Copied words" }, {}, text);
  await expect(text).toContainText("Copied words");
  await expect(text.locator("sup[data-footnote-id]")).toHaveCount(0);
  await expect(notice(page)).toHaveText(/Pasted\. 1 footnote couldn't come along\./);
});

const LONE = '<p data-pm-slice="1 1 []"><sup data-footnote-id="of-another-project" class="footnote-reference">※</sup></p>';
for (const [where, what, clip, said] of [
  ["a table cell", "a mark whose note is not here", { html: LONE }, "1 footnote"],
  ["a line", "a picture in a line of its own, with an empty line", { html: `<p>${PICTURE}</p><p><br></p>` }, "1 picture"],
] as const)
  test(`a fragment in the panel, ${where}: ${what} alone leaves the selected words, and it is said`, async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 950 });
    await seedSections(page, { count: 1, fragments: 1 });
    await page.locator(".group-title").filter({ hasText: /^Fragments$/ }).click();
    await page.locator(".fragment-title").first().click();
    const text = page.getByRole("textbox", { name: /^Fragment text/ });
    const line = { type: "paragraph", content: [{ type: "text", text: "Keep these words" }] };
    const cells = { type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", content: [line] }] }] };
    await text.evaluate((el: any, content) => {
      el.editor.commands.setContent({ type: "doc", content });
      el.editor.commands.focus();
      const { state, view } = el.editor;
      const cell = { type: "cell", anchor: 2, head: 2 }; // the table library's own selection, by its stored name
      if (content[0].type === "table") view.dispatch(state.tr.setSelection(Object.getPrototypeOf(state.selection.constructor).fromJSON(state.doc, cell)));
      else el.editor.commands.setTextSelection({ from: 6, to: 17 });
    }, [where === "a line" ? line : cells]);
    const held = () => text.evaluate((el: any) => el.editor.getJSON());
    const before = await held();
    await expect(text.locator(".selectedCell")).toHaveCount(where === "a line" ? 0 : 1);
    await paste(page, clip, {}, text);
    await expect(notice(page)).toHaveText(`Nothing was pasted. ${said} couldn't come along.`);
    expect(await held()).toEqual(before);
  });

test("a footnote from Word: words and a link in the panel's small editor, a real one in the fragment opened in the editor", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 950 });
  await seedSections(page, { count: 1, fragments: 1 });
  await page.locator(".group-title").filter({ hasText: /^Fragments$/ }).click();
  await page.locator(".fragment-title").first().click();
  const text = page.getByRole("textbox", { name: /^Fragment text/ });
  await text.evaluate((el: any) => el.editor.commands.focus("end"));
  await paste(page, sampleById("word-footnote"), {}, text);
  await expect(text).toContainText("First footnote text from Word.");
  await expect(text.locator("sup[data-footnote-id]")).toHaveCount(0);
  await undo(page);
  await expect(text).not.toContainText("from Word");

  await page.getByRole("button", { name: "Open in editor" }).click();
  await expect(text).toHaveAttribute("contenteditable", "false");
  await editorOf(page).evaluate((el: any) => el.editor.commands.focus("end"));
  await pasteSample(page, "word-footnote");
  await expect(markers(page)).toHaveCount(1);
  await expect(editorOf(page)).not.toContainText("First footnote text from Word.");
  await expect(page.locator(".footnote-row .footnote-body[role=button]")).toContainText("First footnote text from Word.");
});

/** Copies all that is in this editor, as Cmd+C does. */
const copyAll = (from: Locator) =>
  from.evaluate((el: any) => {
    el.editor.commands.selectAll();
    const data = new DataTransfer();
    el.dispatchEvent(new ClipboardEvent("copy", { clipboardData: data, bubbles: true, cancelable: true }));
    el.editor.commands.setTextSelection(el.editor.state.doc.content.size - 1);
    return { html: data.getData("text/html"), text: data.getData("text/plain") };
  });

test("between two versions of a project a mark stays only while its note says the same", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 950 });
  await seedSections(page, { count: 1, fragments: 1, blocks: () => [p()] });
  await editorOf(page).evaluate((el: any) => el.editor.commands.focus("end"));
  await pasteSample(page, "word-footnote");
  await expect(markers(page)).toHaveCount(1);
  const fragment = page.getByRole("textbox", { name: /^Fragment text/ });
  const showFragment = async () => {
    await page.locator(".group-title").filter({ hasText: /^Fragments$/ }).click();
    await page.locator(".fragment-title").first().click();
    await expect(fragment).toBeVisible();
  };
  await showFragment();

  // One project: the note is shared, in the fragment too.
  const clip = await copyAll(editorOf(page));
  await paste(page, clip, {}, fragment);
  await expect(fragment.locator("sup[data-footnote-id]")).toHaveCount(1);
  await expect(notice(page)).toHaveCount(0);
  const ofFragment = await copyAll(fragment);
  // Select All with the caret outside the text: the browser copies the page as it stands.
  const ofWindow = await editorOf(page).evaluate((el) => {
    const line = [...el.querySelectorAll("p")].find((each) => each.querySelector("[data-footnote-id]"))!;
    getSelection()!.selectAllChildren(line);
    document.body.dispatchEvent(new ClipboardEvent("copy", { clipboardData: new DataTransfer(), bubbles: true, cancelable: true }));
    return { html: line.outerHTML, text: line.textContent! };
  });
  await expect(page.locator(".save-status")).toHaveText("Saved");

  // And its old page, in History.
  await page.getByRole("button", { name: "Snapshot", exact: true }).click();
  await page.getByLabel("Snapshot name").fill("Keep");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await page.locator(".versions").getByRole("button", { name: /Keep/ }).click();
  const ofVersion = await page.locator(".read-prose").first().evaluate((page) => {
    getSelection()!.selectAllChildren([...page.querySelectorAll("p")].find((line) => line.querySelector("[data-footnote-id]"))!);
    const data = new DataTransfer();
    page.dispatchEvent(new ClipboardEvent("copy", { clipboardData: data, bubbles: true, cancelable: true }));
    return { html: data.getData("text/html"), text: data.getData("text/plain") };
  });
  expect(ofVersion.html).toContain("data-footnote-id");

  // The duplicate keeps the ids of the notes.
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.locator(".project-row").filter({ hasText: "Scroll trial" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Duplicate", exact: true }).click();
  await page.locator(".project-row").getByRole("button", { name: "Scroll trial copy", exact: true }).click();
  await expect(markers(page)).toHaveCount(1);
  await showFragment();
  const clips = { clip, ofFragment, ofWindow, ofVersion };
  const end = (into: Locator) => into.evaluate((el: any) => el.editor.commands.focus("end"));
  for (const [name, each] of Object.entries(clips)) {
    await end(editorOf(page));
    await paste(page, each);
    await expect(markers(page), name).toHaveCount(2);
    await undo(page);
    await expect(markers(page), name).toHaveCount(1);
  }
  await expect(notice(page).filter({ hasText: "come along" })).toHaveCount(0);

  await page.locator(".footnote-row .footnote-body[role=button]").first().click();
  await page.getByLabel("Footnote 1 text").fill("Page 45");
  await page.getByLabel("Footnote 1 text").press("Escape");
  await expect(page.locator(".footnote-row .footnote-body[role=button]").first()).toContainText("Page 45");
  for (const [name, each] of Object.entries(clips)) {
    await end(editorOf(page));
    const before = await editorOf(page).evaluate((el: any) => el.editor.getText().length);
    await paste(page, each);
    await expect.poll(() => editorOf(page).evaluate((el: any) => el.editor.getText().length), { message: name }).toBeGreaterThan(before);
    await expect(markers(page), name).toHaveCount(1);
    await expect(notice(page), name).toHaveText(/Pasted\. 1 footnote couldn't come along\./);
  }
  await end(fragment);
  await paste(page, clip, {}, fragment);
  await expect(fragment.locator("sup[data-footnote-id]")).toHaveCount(1);
  await expect(page.locator(".save-status")).toHaveText("Saved");
  const saved = await page.evaluate(() => JSON.stringify(localStorage));
  expect(saved).toContain("Page 45");
  expect(saved).not.toMatch(/footnote-from|elsewhere:/);
});

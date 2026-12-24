import { test, expect, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import JSZip from "jszip";
import { sampleById, pasteSamples } from "../src/import/pasteSamples";
import { editorCaughtUp } from "./editor-sync";
import { seedSections } from "./helpers/sectionScroll";

// Card D5: what is pasted keeps its look (bold, colour, highlight, font, size, centring, headings, raised words),
// loses the source's spacing, and no word is lost. Every paste here is a made event: the Mac's clipboard is not used.

const editorOf = (page: Page) => page.getByRole("textbox", { name: /^Writing editor/ }).first();
const notice = (page: Page) => page.locator(".notice");
const undo = (page: Page) => page.keyboard.press("ControlOrMeta+z");

/** What is saved of the first section. */
const stored = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    const entry = project.entries.find((e: { id: string }) => e.id === project.order[0]);
    return { text: (entry.text as string).replace(/\s+/g, " ").trim(), json: JSON.stringify(entry.content) };
  });

async function open(page: Page, blocks: unknown[] = [{ type: "paragraph" }]) {
  await page.setViewportSize({ width: 1600, height: 950 });
  await seedSections(page, { count: 1, blocks: () => blocks });
  await editorOf(page).evaluate((el: any) => el.editor.commands.focus("end"));
  await editorCaughtUp(editorOf(page));
}

const paste = (page: Page, html: string, text = "") =>
  editorOf(page).evaluate((el, { html, text }) => {
    const data = new DataTransfer();
    data.setData("text/html", html);
    data.setData("text/plain", text || "x");
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, { html, text });

const pasteSample = (page: Page, id: string) => paste(page, sampleById(id).html, sampleById(id).text);

/** The computed look of the first element holding `words` in the editor. */
const look = (page: Page, words: string) =>
  editorOf(page).evaluate((root, words) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node: Node | null = null;
    while ((node = walker.nextNode()) && !node.textContent!.includes(words));
    const chain: Element[] = [];
    for (let el = node?.parentElement ?? null; el && el !== root; el = el.parentElement) chain.push(el);
    const own = node!.parentElement!;
    const style = getComputedStyle(own);
    const has = (selector: string) => chain.some((el) => el.matches(selector));
    const block = own.closest("p, h1, h2, h3, h4, h5, h6, li")!;
    return {
      bold: has("strong"),
      italic: has("em"),
      underline: has("u"),
      strike: has("s"),
      colour: chain.map((el) => el.getAttribute("data-colour")).find(Boolean) ?? null,
      highlight: chain.map((el) => el.getAttribute("data-highlight")).find(Boolean) ?? null,
      font: chain.map((el) => (el as HTMLElement).style.fontFamily).find(Boolean) ?? "",
      size: chain.map((el) => (el as HTMLElement).style.fontSize).find(Boolean) ?? "",
      align: (block as HTMLElement).style.textAlign,
      spacing: ["margin-bottom", "margin-top", "line-height", "text-indent", "margin-left"]
        .map((name) => (block as HTMLElement).style.getPropertyValue(name)).join(""),
      raised: has("sup.script"),
      lowered: has("sub.script"),
      tag: block.tagName,
      colourPx: style.color,
      backgroundPx: style.backgroundColor,
    };
  }, words);

test("Word's look arrives: marks, a red Arial 11pt run, a highlight, a centred line, a heading; not its spacing", async ({ page }) => {
  await open(page);
  await pasteSample(page, "word-styled");
  await expect(editorOf(page)).toContainText("Centered");
  expect((await look(page, "Bold")).bold).toBe(true);
  expect((await look(page, "italic")).italic).toBe(true);
  expect((await look(page, "underline")).underline).toBe(true);
  expect((await look(page, "strike")).strike).toBe(true);
  const red = await look(page, "red Arial");
  expect([red.colour, red.size]).toEqual(["red", "11pt"]);
  expect(red.font).toContain("Arial");
  expect((await look(page, "highlighted")).highlight).toBe("yellow");
  const centred = await look(page, "Centered");
  expect(centred.align).toBe("center");
  const heading = await look(page, "Styled Heading");
  expect([heading.tag, heading.font, heading.size]).toEqual(["H1", "", ""]);
  for (const words of ["Bold", "Centered", "Styled Heading"]) expect((await look(page, words)).spacing, words).toBe("");
  expect((await stored(page)).json).not.toMatch(/lineHeight":"|spaceAfter":"|spaceBefore":"|firstLineIndent":"|indentLeft":"/);
  await expect(notice(page)).toHaveCount(0);

  // One paste is one Cmd+Z, and it is still there after reopening.
  await undo(page);
  await expect.poll(async () => (await stored(page)).text).toBe("");
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(editorOf(page)).toContainText("Centered");
  await expect.poll(async () => (await stored(page)).json).toContain('"highlight":"yellow"');
  await page.reload();
  await expect(editorOf(page)).toContainText("Centered");
  expect((await look(page, "red Arial")).colour).toBe("red");
  expect((await look(page, "highlighted")).highlight).toBe("yellow");

  // The app's own colours, in light and in dark appearance.
  const light = await look(page, "red Arial");
  expect(light.colourPx).toBe("rgb(179, 38, 30)");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(async () => (await look(page, "red Arial")).colourPx).toBe("rgb(255, 138, 128)");
  await expect.poll(async () => (await look(page, "highlighted")).backgroundPx).toBe("rgb(92, 77, 0)");
});

test("Google Docs: bold, italic, underline, red, highlight, centred; no line spacing", async ({ page }) => {
  await open(page);
  await pasteSample(page, "docs-styled");
  await expect(editorOf(page)).toContainText("Centered Docs line");
  expect((await look(page, "Bold")).bold).toBe(true);
  expect((await look(page, "italic")).italic).toBe(true);
  expect((await look(page, "underline")).underline).toBe(true);
  expect((await look(page, "red")).colour).toBe("red");
  expect((await look(page, "highlighted")).highlight).toBe("yellow");
  expect((await look(page, "Centered Docs")).align).toBe("center");
  expect((await look(page, "Docs Heading")).size).toBe("");
  for (const words of ["Bold", "Centered Docs", "Docs Heading"]) expect((await look(page, words)).spacing, words).toBe("");
});

test("raised and lowered words arrive raised and lowered", async ({ page }) => {
  await open(page);
  await pasteSample(page, "word-raised");
  await expect(editorOf(page)).toContainText("Quadratic");
  await expect(editorOf(page).locator("sup.script")).toHaveText(["2", "raised"]);
  await expect(editorOf(page).locator("sub.script")).toHaveText("2");
  expect((await look(page, "raised")).size).toBe("11pt");
  expect((await stored(page)).json).not.toContain('"fontSize":null,"color":null,"highlight":null');
});

test("Word's comment goes, with its anchor, and the notice names it", async ({ page }) => {
  await open(page);
  await pasteSample(page, "word-comment");
  await expect(notice(page)).toContainText("Pasted. 1 comment couldn't come along.");
  await expect.poll(async () => (await stored(page)).text).toBe("Paragraph with a commented phrase.");
});

test("a page's own links keep their href and words after every rewrite", async ({ page }) => {
  await open(page);
  await pasteSample(page, "web-fnord");
  await expect(editorOf(page).locator('a[href="#fnord"]')).toHaveText("fnord");
  await expect(editorOf(page).locator('a[href="#section-2"]')).toHaveText("section two");
  // The same with a look on it: the words and the address stay, the link's own colour and underline do not.
  await undo(page);
  await paste(page, '<p style="margin:0"><a href="#fnord" style="color:#ff0000;text-decoration:underline">fnord</a> <a href="https://example.com/" style="font-family:Arial"><u><font color="#ff0000">there</font></u></a></p>');
  const link = editorOf(page).locator('a[href="#fnord"]');
  await expect(link).toHaveText("fnord");
  expect((await look(page, "fnord")).colour).toBe(null);
  expect((await look(page, "fnord")).underline).toBe(false);
  const there = await look(page, "there");
  expect([there.colour, there.underline]).toEqual([null, false]);
  expect(there.font).toContain("Arial");
  await expect(editorOf(page).locator('a[href="https://example.com/"]')).toHaveText("there");
});

const words = (page: Page, html: string) =>
  page.evaluate((html) => {
    const doc = new DOMParser().parseFromString(html, "text/html");
    doc.querySelectorAll("style, script").forEach((el) => el.remove());
    const blocks = doc.body.querySelectorAll("p, div, li, td, th, h1, h2, h3, h4, h5, h6, br, tr");
    blocks.forEach((el) => el.append(" "));
    return doc.body.textContent!.replace(/\s+/g, " ").trim();
  }, html);

/** Every word of the clipboard is in the section, in order, but for `gone`: [as it is there, as it arrives]. */
async function keepsWords(page: Page, html: string, gone: [string, string][] = []) {
  let want = (await words(page, html)).replace(/\s/g, "");
  for (const [bit, kept] of gone) want = want.replace(bit, kept);
  await expect.poll(async () => (await stored(page)).text.replace(/\s/g, "")).toBe(want);
}

const NASTY: Record<string, string> = {
  "nested contradicting styles":
    '<p style="font-family:Arial;font-size:20px;color:#ff0000"><span style="color:#000000">black <span style="color:#0000ff;font-weight:700">blue <span style="font-weight:400;font-size:12pt">plain</span></span></span> red <span style="font-family:Georgia">georgia red</span></p>',
  "colour on a cell and a font tag":
    '<table><tbody><tr><td style="color:#ff0000;font-family:Arial">one</td><td bgcolor="#ffff00"><font color="red" face="Georgia" size="5">two</font></td></tr></tbody></table>',
  "a style on the table itself": '<table style="color:#ff0000;font-size:12pt"><tbody><tr><td>cell</td></tr></tbody></table><p>after</p>',
  "a list with styled items": '<ul style="color:#ff0000"><li style="font-size:14pt">first</li><li><span style="background:#ffff00">second</span></li></ul>',
  "empty spans": '<p><span style="color:#ff0000"></span>a<span style=""></span> b<span style="font-size:11pt"> </span>c</p>',
  "a style sheet":
    '<html><head><style><!-- p.MsoNormal, li.MsoNormal {margin:0in; margin-bottom:8.0pt; line-height:107%; font-size:11.0pt; font-family:"Aptos",sans-serif; mso-style-unhide:no;} @page WordSection1 {size:8.5in 11.0in;} .Loud {color:#FF0000;} --></style></head><body><p class="MsoNormal">sheet <span class="Loud">words</span></p></body></html>',
  "a text box of a web form and a drawing":
    '<div style="color:#ff0000"><textarea>typed &lt;b&gt; here</textarea><svg><text>drawn</text></svg><p>after</p></div>',
  "a page's dark look":
    '<div style="color: rgb(230, 230, 230); background-color: rgb(30, 41, 59); font-size: 16px"><span style="background-color: rgb(30, 41, 59)">night</span> words</div>',
};

for (const [name, html] of Object.entries(NASTY))
  test(`nasty: ${name} loses no word`, async ({ page }) => {
    await open(page);
    await paste(page, html);
    await keepsWords(page, html);
    await expect(notice(page)).toHaveCount(0);
  });

test("nasty: the looks come out as the browser drew them", async ({ page }) => {
  await open(page);
  await paste(page, NASTY["nested contradicting styles"]);
  await expect(editorOf(page)).toContainText("georgia red");
  const black = await look(page, "black ");
  expect([black.colour, black.size]).toEqual([null, "15pt"]);
  const blue = await look(page, "blue ");
  expect([blue.colour, blue.bold]).toEqual(["blue", true]);
  const plain = await look(page, "plain");
  expect([plain.colour, plain.bold, plain.size]).toEqual(["blue", false, "12pt"]);
  expect(plain.font).toContain("Arial");
  const georgia = await look(page, "georgia red");
  expect([georgia.colour, georgia.font]).toEqual(["red", "Georgia"]);
  await undo(page);
  await paste(page, NASTY["colour on a cell and a font tag"]);
  await expect(editorOf(page).locator("td")).toHaveCount(2);
  expect((await look(page, "one")).colour).toBe("red");
  const two = await look(page, "two");
  expect([two.colour, two.size, two.highlight]).toEqual(["red", "18pt", null]);
  await undo(page);
  await paste(page, NASTY["a style on the table itself"]);
  expect((await look(page, "cell")).colour).toBe("red");
  expect((await look(page, "cell")).size).toBe("12pt");
  await undo(page);
  await paste(page, NASTY["a style sheet"]);
  const sheet = await look(page, "words");
  expect([sheet.colour, sheet.size, sheet.spacing]).toEqual(["red", "11pt", ""]);
  await undo(page);
  await paste(page, NASTY["a page's dark look"]);
  const night = await look(page, "night");
  expect([night.colour, night.highlight]).toEqual([null, null]);
});

test("nasty: the space between two marked words is marked, and bold taken off is off", async ({ page }) => {
  await open(page);
  await paste(page, '<p><mark style="background:yellow"><b>one</b> <i>two</i></mark> <b>thick<span style="font-weight:normal"> thin</span></b></p>');
  await expect.poll(async () => (await stored(page)).text).toBe("one two thick thin");
  await expect(editorOf(page).locator('[data-highlight="yellow"]')).toHaveText(["one", " ", "two"], { useInnerText: false });
  expect((await look(page, "thick")).bold).toBe(true);
  expect((await look(page, " thin")).bold).toBe(false);
});

test("nasty: a sheet of a thousand rules for every word, and a broken one, hold nothing up", async ({ page }) => {
  await open(page);
  const rules = Array.from({ length: 1000 }, (_, i) => `p, span {margin:${i}px;color:#ff0000}`).join(" ");
  for (const [css, body] of [[rules, "<p><span>word</span> end</p>".repeat(5000)], ["a ".repeat(200_000), "<p>word end</p>"]]) {
    const start = Date.now();
    await paste(page, `<html><head><style>${css}</style></head><body>${body}</body></html>`);
    expect(Date.now() - start).toBeLessThan(8_000);
    await expect(editorOf(page)).toContainText("word end");
    await undo(page);
  }
});

/** Copies the words from `from` to `to` on a page that only shows them, by a made event, and gives back its html. */
const copyOn = (page: Page, root: string, from: string, to = from) =>
  page.locator(root).first().evaluate((root, [from, to]) => {
    const at = (words: string) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node: Node | null = null;
      while ((node = walker.nextNode()) && !node.textContent!.includes(words));
      return { node: node!, start: node!.textContent!.indexOf(words) };
    };
    const [first, last] = [at(from), at(to)];
    getSelection()!.setBaseAndExtent(first.node, first.start, last.node, last.start + to.length);
    const data = new DataTransfer();
    first.node.parentElement!.dispatchEvent(new ClipboardEvent("copy", { clipboardData: data, bubbles: true, cancelable: true }));
    return data.getData("text/html");
  }, [from, to]);

const t = (text: string, ...marks: unknown[]) => ({ type: "text", text, ...(marks.length ? { marks } : {}) });
const para = (...content: unknown[]) => ({ type: "paragraph", content });
const WRITTEN = [
  { type: "heading", attrs: { level: 2 }, content: [t("A heading")] },
  para(t("Plain and "), t("heavy", { type: "bold" }), t(" and "), t("golden", { type: "textFormat", attrs: { color: "yellow", highlight: "blue" } }), t(" words.")),
  { type: "orderedList", attrs: { start: 1 }, content: ["first", "second"].map((words) => ({ type: "listItem", content: [para(t(`${words} item`))] })) },
  { type: "table", content: [{ type: "tableRow", content: ["left", "right"].map((words) => ({ type: "tableCell", content: [para(t(words))] })) }] },
  para(t("The end.")),
];

for (const where of ["Read in pages", "Read", "an old version"])
  test(`words copied in ${where} bring none of its look, only what was written`, async ({ page }) => {
    await page.addInitScript((paged) => localStorage.setItem("personal-word.reader", JSON.stringify({ font: "monospace", size: 31, spacing: 2, paged })), where !== "Read");
    await page.emulateMedia({ colorScheme: "dark" });
    await open(page, WRITTEN);
    if (where === "an old version") {
      await page.getByRole("button", { name: "Snapshot", exact: true }).click();
      await page.getByLabel("Snapshot name").fill("Keep");
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
      await page.locator(".versions").getByRole("button", { name: /Keep/ }).click();
    } else await page.getByRole("button", { name: "Read manuscript", exact: true }).click();
    const root = ".read-prose";
    await expect(page.locator(root).first()).toContainText("The end.");
    const all = await copyOn(page, root, "A heading", "The end.");
    const word = await copyOn(page, root, "eav");
    const items = await copyOn(page, root, "first", "second");
    const cells = await copyOn(page, root, "left", "right");
    const everything = await page.evaluate(() => {
      getSelection()!.selectAllChildren(document.body);
      const data = new DataTransfer();
      document.body.dispatchEvent(new ClipboardEvent("copy", { clipboardData: data, bubbles: true, cancelable: true }));
      return data.getData("text/html");
    });
    expect(everything).toContain("The end.");
    expect(everything).not.toMatch(/font-family|font-size|Line spacing|Restore this version/);
    await page.reload();
    await expect(editorOf(page)).toContainText("The end.");
    for (const [html, words] of [[all, "A heading Plain and heavy and golden words. first item second item left right The end."], [word, "eav"], [items, "first item second"], [cells, "left right"]]) {
      await editorOf(page).evaluate((el: any) => el.editor.commands.clearContent());
      await paste(page, html);
      await expect.poll(async () => (await stored(page)).text).toBe(words);
      const { json } = await stored(page);
      expect(json).not.toMatch(/"fontFamily":"|"fontSize":"|"lineHeight":"/);
      expect(json.match(/"color":"\w+"|"highlight":"\w+"/g)).toEqual(html === all ? ['"color":"yellow"', '"highlight":"blue"'] : null);
      await expect(editorOf(page).locator("ol > li")).toHaveCount(html === all || html === items ? 2 : 0);
      await expect(editorOf(page).locator("td")).toHaveCount(html === all || html === cells ? 2 : 0);
      if (html === all || html === word) await expect(editorOf(page).locator("strong")).toHaveText(html === all ? "heavy" : "eav");
    }
  });

test("nasty: cells that come with no table keep their cells", async ({ page }) => {
  await open(page);
  await paste(page, '<td style="color:#ff0000">left</td><td>right</td>');
  await expect(editorOf(page)).toContainText("right");
  await expect.poll(async () => (await stored(page)).text).not.toContain("leftright");
  expect((await look(page, "left")).colour).toBe("red");
});

for (const sample of pasteSamples.filter((s) => s.html && !["word-footnote", "docs-footnote", "web-wikipedia"].includes(s.id)))
  test(`${sample.id}: no word is lost`, async ({ page }) => {
    await open(page);
    await paste(page, sample.html, sample.text);
    // What a paste leaves out: a list's numbers and bullets (the list's now), a comment with its mark (counted).
    const gone: [string, string][] = sample.id === "word-list"
      ? [["1.First", "First"], ["2.Second", "Second"], ["a.Nested", "Nested"], ["·First", "First"], ["oNested", "Nested"]]
      : sample.id === "word-comment" ? [["[AB1]commented", "commented"], ["[AB1]ReviewcommentfromWord.", ""]] : [];
    await keepsWords(page, sample.html, gone);
  });

test("Word's shapes, text boxes and equations are counted once each, and their words stay", async ({ page }) => {
  await open(page);
  await paste(page, '<p class="MsoNormal">before <v:shape id="a"><v:textbox><w:txbxContent>boxed words</w:txbxContent></v:textbox></v:shape> <m:oMathPara><m:oMath><m:r>x+1</m:r></m:oMath></m:oMathPara> after</p>');
  await expect(notice(page)).toContainText("Pasted. 2 other things couldn't come along.");
  await expect.poll(async () => (await stored(page)).text).toBe("before boxed words x+1 after");
});

test("spaces that are meant, and a numbered list's letters, stay", async ({ page }) => {
  await open(page);
  await paste(page, '<ol style="list-style-type:lower-alpha;margin:0"><li><p style="margin:0"><span style="white-space:pre-wrap;font-size:11pt">two  spaces</span></p></li></ol>');
  await expect(editorOf(page).locator('ol[type="a"] > li')).toHaveText("two  spaces", { useInnerText: true });
  await expect.poll(async () => (await stored(page)).json).toContain("two  spaces");
});

test("what is pasted is exported to Word and PDF with the app's colours and sizes in points", async ({ page }) => {
  await open(page);
  await pasteSample(page, "word-styled");
  await paste(page, '<p><span style="font-family:Arial,sans-serif;font-size:16px;color:rgb(255,0,0)">sixteen pixels</span></p>');
  await expect.poll(async () => (await stored(page)).text).toContain("sixteen pixels");
  const download = page.waitForEvent("download");
  await page.locator(".topbar").getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("menuitem", { name: "Word (.docx)", exact: true }).click();
  const zip = await JSZip.loadAsync(await (await (await download).createReadStream()).toArray().then(Buffer.concat));
  const xml = await zip.file("word/document.xml")!.async("string");
  const run = (words: string) => xml.split("<w:r>").find((r) => r.includes(words))!;
  expect(run("sixteen pixels")).toContain('<w:sz w:val="24"/>');
  expect(run("sixteen pixels")).toContain('w:ascii="Arial"');
  expect(run("sixteen pixels")).toContain('w:val="b3261e"');
  expect(run("highlighted")).toContain('w:fill="fff0a0"');

  const printing = page.waitForEvent("download");
  await page.locator(".topbar").getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("menuitem", { name: "PDF", exact: true }).click();
  const file = test.info().outputPath("pasted.pdf");
  await (await printing).saveAs(file);
  const read = execFileSync("/opt/homebrew/bin/pdftotext", [file, "-"]).toString().replace(/\s+/g, " ");
  for (const words of ["Styled Heading", "red Arial 11pt", "highlighted", "Centered", "sixteen pixels"]) expect(read).toContain(words);
});

test("a paste of about 1 MB is taken in, and how long it took is told", async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  const one = '<p class="MsoNormal" style="margin-bottom:8.0pt;line-height:107%"><span lang="EN-US" style="font-size:11.0pt;font-family:Arial,sans-serif;color:red">Some words of a long paste, </span><b>bold ones</b> and plain ones.</p>';
  // Word's head: a style sheet of a couple of hundred rules.
  const sheet = `<style>p.MsoNormal {margin:0in; font-size:11.0pt;} ${Array.from({ length: 200 }, (_, i) => `p.Style${i}, span.Char${i} {color:blue;}`).join(" ")}</style>`;
  const html = sheet + one.repeat(Math.ceil(1_000_000 / one.length));
  const ms = await editorOf(page).evaluate((el: any, html) => {
    const data = new DataTransfer();
    data.setData("text/html", html);
    data.setData("text/plain", "x");
    const start = performance.now();
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    return performance.now() - start;
  }, html);
  console.log(`1 MB paste (${html.length} characters): ${Math.round(ms)} ms`);
  await expect(editorOf(page).locator("p").nth(10)).toContainText("bold ones");
  expect(ms).toBeLessThan(30_000);
});

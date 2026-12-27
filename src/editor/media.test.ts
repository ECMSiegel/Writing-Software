import { afterEach, describe, expect, it, vi } from "vitest";
import { Editor, type JSONContent } from "@tiptap/core";
import { Node as PMNode } from "@tiptap/pm/model";
import { documentExtensions } from "./extensions";
import { Image, setHeldPictures, setImageInserter, setImageSourceResolver, resizedWidth, steppedWidth, captionText } from "./media";
import * as mediaFunctions from "./media";
import { paginate, type Line } from "../export/pdf/geometry";
import { createBlockLines } from "../export/pdf/tables";
import { createText } from "../export/pdf/text";
import { createParagraph } from "../export/docx/runs";
import { defaultDocumentSettings } from "../research/types";
import { newProject } from "../model";
import { Fragment, Slice } from "@tiptap/pm/model";
import { setPasteReporter } from "./pasteReport";
import { documentBlocks } from "../export/document";
import { image as exportImage, imageAssets, PNG_ID } from "../export/media-fixtures";
import { shortcutsOf } from "../test/shortcutsOf";

// No DOM library is installed, so HTML parsing is checked through the schema's parse
// rules (what ProseMirror's DOMParser runs) using small stand-in elements.
const ID = "a".repeat(64);
const editors: Editor[] = [];
function make(content?: JSONContent) {
  const editor = new Editor({ element: null, extensions: documentExtensions(), content: content ?? { type: "doc", content: [p("")] } });
  editors.push(editor);
  return editor;
}
afterEach(() => {
  for (const e of editors.splice(0)) e.destroy();
  setImageSourceResolver(null);
});

const p = (text: string): JSONContent => (text ? { type: "paragraph", content: [{ type: "text", text }] } : { type: "paragraph" });
const cell = (type: string, text: string): JSONContent => ({ type, attrs: { colspan: 1, rowspan: 1 }, content: [p(text)] });
const table2x2: JSONContent = {
  type: "table",
  content: [
    { type: "tableRow", content: [cell("tableHeader", "A"), cell("tableHeader", "B")] },
    { type: "tableRow", content: [cell("tableCell", "1"), cell("tableCell", "2")] },
  ],
};
const image: JSONContent = { type: "image", attrs: { assetId: ID, alt: "A cat", title: null, width: 100, height: 50, caption: null, href: null } };

function shape(editor: Editor) {
  const rows: string[][] = [];
  editor.state.doc.descendants((node) => {
    if (node.type.name === "tableRow") rows.push(node.content.content.map((c) => c.type.name));
  });
  return rows;
}
function rectangular(editor: Editor) {
  const rows = shape(editor);
  return rows.length > 0 && rows.every((r) => r.length === rows[0].length);
}
function cursorInto(editor: Editor, text: string) {
  let at = -1;
  editor.state.doc.descendants((node, pos) => {
    if (node.isText && node.text === text && at < 0) at = pos;
  });
  editor.commands.setTextSelection(at + 1);
}
// No view is mounted (no DOM), so run the extension's own Tab/Shift-Tab handlers directly.
function press(editor: Editor, key: "Tab" | "Shift-Tab") {
  return shortcutsOf(editor, "tableKeys")[key]() as boolean;
}
const selectedText = (editor: Editor) => editor.state.selection.$from.parent.textContent;

describe("corner handles", () => {
  afterEach(() => void vi.unstubAllGlobals());

  /** Presses and lets go of a corner handle of the picture's own node view; `shown` is the img's width, 0 when its file is missing. */
  function press(stored: { width: number; height: number }, shown: number, moved?: number) {
    const made: any[] = [];
    vi.stubGlobal("document", {
      createElement: (tag: string) => {
        const on: Record<string, (event: unknown) => void> = {};
        const el = {
          on, dataset: {} as Record<string, string>, style: {}, offsetWidth: tag === "img" ? shown : 1000, classList: { toggle() {} },
          append() {}, setAttribute() {}, removeAttribute() {}, removeEventListener() {}, setPointerCapture() {},
          addEventListener: (name: string, listener: (event: unknown) => void) => void (on[name] = listener),
          getBoundingClientRect: () => ({ width: tag === "img" ? shown : 1000 }),
        };
        made.push(el);
        return el;
      },
    });
    const editor = make({ type: "doc", content: [{ ...image, attrs: { ...image.attrs, ...stored } }, p("after")] });
    const written: unknown[] = [];
    const view = { state: editor.state, dispatch: (tr: any) => written.push([tr.doc.firstChild.attrs.width, tr.doc.firstChild.attrs.height]) };
    const nodeView = (Image.config.addNodeView as any).call({})({ node: editor.state.doc.firstChild, editor: { view }, getPos: () => 0 });
    const handle = made.find((el) => el.dataset.corner === "se");
    handle.on.pointerdown({ button: 0, clientX: 100, pointerId: 1, preventDefault() {}, stopPropagation() {} });
    if (moved !== undefined) handle.on.pointermove({ clientX: 100 + moved });
    handle.on.pointerup({});
    nodeView.destroy();
    return written;
  }

  it("a click that drags nothing writes no size, also on a picture whose file is missing; a drag there starts from the saved width", () => {
    expect(press({ width: 2000, height: 1000 }, 624)).toEqual([]);
    expect(press({ width: 2000, height: 1000 }, 624, 0)).toEqual([]);
    expect(press({ width: 300, height: 200 }, 0)).toEqual([]);
    expect(press({ width: 300, height: 200 }, 0, 0)).toEqual([]);
    expect(press({ width: 300, height: 200 }, 0, 10)).toEqual([[320, null]]);
    expect(press({ width: 2000, height: 1000 }, 624, 10)).toEqual([[644, null]]);
  });
});

describe("image node", () => {
  it("round-trips through JSON", () => {
    const editor = make({ type: "doc", content: [image, p("after")] });
    expect(editor.getJSON().content![0]).toEqual(image);
  });

  it("renders a figure with the asset id and no src", () => {
    const spec = make().schema.nodes.image.spec;
    const node = make().schema.nodes.image.create(image.attrs);
    const out = spec.toDOM!(node) as unknown as [string, Record<string, string>, [string, Record<string, string>]];
    expect(out[0]).toBe("figure");
    expect(out[1]["data-asset-id"]).toBe(ID);
    expect(out[2][0]).toBe("img");
    expect(JSON.stringify(out)).not.toContain("src");
  });

  it("a copied picture keeps the web or mail address it links to, and no other kind", () => {
    const spec = make().schema.nodes.image;
    const ext = Image.config.addAttributes!.call({ name: "image", options: {}, storage: {}, parent: undefined } as never) as Record<string, { parseHTML: (el: HTMLElement) => unknown }>;
    const back = (href: string | null) => {
      const attrs = (spec.spec.toDOM!(spec.create({ ...image.attrs, href })) as unknown as [string, Record<string, string>])[1];
      return ext.href.parseHTML({ getAttribute: (name: string) => attrs[name] ?? null } as unknown as HTMLElement);
    };
    expect(back("https://example.org")).toBe("https://example.org");
    expect(back("mailto:a@example.org")).toBe("mailto:a@example.org");
    expect(back("javascript:alert(1)")).toBeNull();
    expect(back(null)).toBeNull();
  });

  it("only parses figure/img elements that carry a valid data-asset-id", () => {
    const rules = make().schema.nodes.image.spec.parseDOM!;
    expect(rules.map((r) => r.tag)).toEqual(["figure[data-asset-id]", "img[data-asset-id]"]);
    const el = (id: string | null) =>
      ({ tagName: "FIGURE", querySelector: () => null, getAttribute: (n: string) => (n === "data-asset-id" ? id : null) }) as unknown as HTMLElement;
    for (const rule of rules) {
      expect(rule.getAttrs!(el(ID))).not.toBe(false);
      expect(rule.getAttrs!(el("A".repeat(64)))).toBe(false);
      expect(rule.getAttrs!(el("abc"))).toBe(false);
      expect(rule.getAttrs!(el(null))).toBe(false);
    }
  });

  it("rejects an invalid assetId", () => {
    const schema = make().schema;
    expect(() => schema.nodes.image.create({ assetId: "nope" }).check()).toThrow();
    expect(() => schema.nodes.image.create({ assetId: "A".repeat(64) }).check()).toThrow();
    expect(() => schema.nodes.image.create({}).check()).toThrow();
    expect(() => PMNode.fromJSON(schema, { type: "image", attrs: { assetId: "../x.png" } })).toThrow();
  });

  it("insertImage inserts a valid image and refuses a bad id", () => {
    const editor = make({ type: "doc", content: [p("hi")] });
    expect(editor.commands.insertImage({ assetId: "bad" })).toBe(false);
    expect(editor.commands.insertImage({ assetId: ID, alt: "x" })).toBe(true);
    const json = editor.getJSON();
    const found = JSON.stringify(json);
    expect(found).toContain(ID);
    expect(editor.state.doc.content.content.some((n) => n.type.name === "image" && n.attrs.alt === "x")).toBe(true);
  });
});

describe("table nodes", () => {
  it("round-trips a 2x2 table with a header row", () => {
    const editor = make({ type: "doc", content: [table2x2] });
    expect(editor.getJSON().content![0]).toMatchObject(table2x2);
    expect(shape(editor)).toEqual([["tableHeader", "tableHeader"], ["tableCell", "tableCell"]]);
  });

  it("does not allow a table inside a cell", () => {
    const schema = make().schema;
    const nested = { type: "tableCell", content: [table2x2] };
    // Strict validation (what import must run) rejects the nesting.
    expect(() => PMNode.fromJSON(schema, nested).check()).toThrow();
    const editor = make({ type: "doc", content: [{ type: "table", content: [{ type: "tableRow", content: [cell("tableCell", "x")] }] }] });
    cursorInto(editor, "x");
    // Inserting a table while inside a cell never produces a nested table.
    editor.commands.insertContent(table2x2);
    editor.state.doc.check();
    editor.state.doc.descendants((n, _p, parent) => {
      if (n.type.name === "table") expect(parent?.type.name).toBe("doc");
    });
  });

  it("insertTable builds a rectangular table with a header row and the cursor in the first cell", () => {
    const editor = make({ type: "doc", content: [p("")] });
    expect(editor.commands.insertTable({ rows: 3, cols: 4, withHeaderRow: true })).toBe(true);
    expect(shape(editor)).toEqual([
      Array(4).fill("tableHeader"),
      Array(4).fill("tableCell"),
      Array(4).fill("tableCell"),
    ]);
    expect(editor.state.selection.$from.node(-2).type.name).toBe("tableRow");
    expect(editor.state.selection.$from.index(-2)).toBe(0);
  });

  it("add/delete row and column keep the table rectangular", () => {
    const editor = make({ type: "doc", content: [table2x2] });
    cursorInto(editor, "1");
    expect(editor.commands.addRowAfter()).toBe(true);
    expect(shape(editor).length).toBe(3);
    expect(rectangular(editor)).toBe(true);
    expect(editor.commands.addColumnAfter()).toBe(true);
    expect(shape(editor)[0].length).toBe(3);
    expect(rectangular(editor)).toBe(true);
    expect(editor.commands.deleteColumn()).toBe(true);
    expect(editor.commands.deleteRow()).toBe(true);
    expect(shape(editor).length).toBe(2);
    expect(shape(editor)[0].length).toBe(2);
    expect(rectangular(editor)).toBe(true);
  });

  it("toggleHeaderRow switches the first row to ordinary cells and back", () => {
    const editor = make({ type: "doc", content: [table2x2] });
    cursorInto(editor, "A");
    expect(editor.commands.toggleHeaderRow()).toBe(true);
    expect(shape(editor)[0]).toEqual(["tableCell", "tableCell"]);
    expect(editor.commands.toggleHeaderRow()).toBe(true);
    expect(shape(editor)[0]).toEqual(["tableHeader", "tableHeader"]);
  });

  it("deleteTable removes the table", () => {
    const editor = make({ type: "doc", content: [table2x2, p("after")] });
    cursorInto(editor, "2");
    expect(editor.commands.deleteTable()).toBe(true);
    expect(shape(editor)).toEqual([]);
  });

  it("commands do nothing outside a table", () => {
    const editor = make({ type: "doc", content: [p("plain")] });
    expect(editor.commands.addRowAfter()).toBe(false);
    expect(editor.commands.deleteTable()).toBe(false);
  });

  it("Tab and Shift-Tab move between cells", () => {
    const editor = make({ type: "doc", content: [table2x2] });
    cursorInto(editor, "A");
    expect(press(editor, "Tab")).toBe(true);
    expect(selectedText(editor)).toBe("B");
    press(editor, "Tab");
    expect(selectedText(editor)).toBe("1");
    press(editor, "Shift-Tab");
    expect(selectedText(editor)).toBe("B");
  });
});

describe("image caption and resize (MY29)", () => {
  it("keeps a caption string, defaults to null, and writes a figcaption", () => {
    const editor = make({ type: "doc", content: [image, { ...image, attrs: { ...image.attrs, caption: "Figure 1" } }] });
    const [plain, captioned] = editor.getJSON().content!;
    expect(plain.attrs!.caption).toBeNull();
    expect(captioned.attrs!.caption).toBe("Figure 1");
    const spec = editor.schema.nodes.image.spec;
    const dom = (n: PMNode) => JSON.stringify(spec.toDOM!(n));
    expect(dom(editor.state.doc.child(0))).not.toContain("figcaption");
    expect(dom(editor.state.doc.child(1))).toContain('"figcaption"');
    expect(dom(editor.state.doc.child(1))).toContain("Figure 1");
  });

  it("reads a caption back from a figcaption element", () => {
    const attr = make().schema.nodes.image.spec.attrs!.caption as { default: unknown };
    expect(attr.default).toBeNull();
    const figure = (cap: string | null) =>
      ({
        tagName: "FIGURE",
        getAttribute: () => null,
        querySelector: (sel: string) => (sel === "figcaption" && cap !== null ? { textContent: cap } : null),
      }) as unknown as HTMLElement;
    const ext = Image.config.addAttributes!.call({ name: "image", options: {}, storage: {}, parent: undefined } as never) as Record<string, { parseHTML: (el: HTMLElement) => unknown }>;
    expect(ext.caption.parseHTML(figure("Figure 1"))).toBe("Figure 1");
    expect(ext.caption.parseHTML(figure(null))).toBeNull();
    expect(ext.caption.parseHTML(figure(""))).toBeNull();
  });

  it("resizedWidth follows the drag, never passes the column, never goes below the minimum", () => {
    expect(resizedWidth(200, 50, 600)).toBe(250);
    expect(resizedWidth(200, -50, 600)).toBe(150);
    expect(resizedWidth(500, 400, 600)).toBe(600);
    expect(resizedWidth(200, -900, 600)).toBe(24);
    expect(resizedWidth(200, 10.4, 600)).toBe(210);
  });

  it("converts pointer travel from drawn pixels into the layout zoom", () => {
    expect(mediaFunctions.pointerDeltaInLayoutPixels(150, 1.5)).toBe(100);
    expect(mediaFunctions.imageDragScale(1.5, true, 200, 200)).toBe(1.5);
    expect(mediaFunctions.imageDragScale(1.5, false, 250, 200)).toBe(1.25);
  });

  it("uses the stored image width when the image file has no measurable width", () => {
    expect(mediaFunctions.imageResizeStartWidth(0, 240)).toBe(240);
    expect(mediaFunctions.imageResizeStartWidth(160, 240)).toBe(160);
    expect(mediaFunctions.imageResizeStartWidth(0, null)).toBe(0);
  });

  it("exports the caption centred under the image, one size smaller than the body", () => {
    const p = newProject("Captions");
    p.entries[0].content = { type: "doc", content: [exportImage(PNG_ID, { caption: "Figure 1" }), exportImage(PNG_ID)] };
    const d = documentBlocks(p, imageAssets());
    const blocks = d.blocks.filter((b) => b.kind !== "heading");
    expect(blocks.map((b) => b.kind)).toEqual(["image", "paragraph", "image"]);
    expect(blocks[1]).toMatchObject({ align: "center", runs: [{ text: "Figure 1", fontSize: d.settings.fontSize - 1 }] });
  });

  it("an image wider than the column is still fitted to it, with or without a caption", () => {
    const p = newProject("Wide");
    p.entries[0].content = { type: "doc", content: [exportImage(PNG_ID, { width: 5000, caption: "x" })] };
    const d = documentBlocks(p, imageAssets());
    const img = d.blocks.find((b) => b.kind === "image")!;
    expect(img.image!.width).toBeLessThanOrEqual(612 - d.settings.marginInches * 144 + 0.001);
  });
});

describe("Enter on a selected picture opens its caption (ED-14)", () => {
  // No view is mounted (no DOM): run the extension's own Enter shortcut with a stand-in editor whose picture is a small fake element.
  function enterOn(editor: Editor, focused: string[]) {
    const caption = { focus: () => focused.push("caption") };
    const figure = { querySelector: (sel: string) => (sel === ".doc-image-caption" ? caption : null) };
    const standIn = { state: editor.state, view: { nodeDOM: () => figure } };
    return shortcutsOf(editor, "image", standIn).Enter() as boolean;
  }

  it("with the picture selected, Enter focuses the caption box and takes the key", () => {
    const editor = make({ type: "doc", content: [p("before"), image, p("after")] });
    editor.commands.setNodeSelection(editor.state.doc.child(0).nodeSize);
    const focused: string[] = [];
    expect(enterOn(editor, focused)).toBe(true);
    expect(focused).toEqual(["caption"]);
  });

  it("with a text selection, Enter is left to the editor", () => {
    const editor = make({ type: "doc", content: [p("before"), image, p("after")] });
    editor.commands.setTextSelection(2);
    const focused: string[] = [];
    expect(enterOn(editor, focused)).toBe(false);
    expect(focused).toEqual([]);
  });
});

describe("image repairs (T376 review)", () => {
  const body = (caption?: string, width = 200) => {
    const p = newProject("Repair");
    p.entries[0].content = { type: "doc", content: [exportImage(PNG_ID, { width, height: 5000, caption })] };
    const d = documentBlocks(p, imageAssets());
    return { d, blocks: d.blocks.filter((b) => b.kind !== "heading") };
  };

  it("the caption is not indented even with the first-line indent on", () => {
    const { d, blocks } = body("Figure 1");
    expect(d.settings.firstLineIndent).toBe(true);
    expect(blocks[1].firstLineIndent).toBe(0);
  });

  it("a caption of only spaces is the same as none", () => {
    expect(captionText("   ")).toBeNull();
    expect(captionText("")).toBeNull();
    expect(captionText(" Figure ")).toBe(" Figure ");
    expect(body("   ").blocks.map((b) => b.kind)).toEqual(["image"]);
  });

  it("a captioned image keeps room and stays with its caption; an uncaptioned one is unchanged", () => {
    const withCaption = body("Figure 1");
    const without = body();
    const [image, caption] = withCaption.blocks;
    expect(image.keepNext).toBe(true);
    expect(without.blocks[0].keepNext).toBeUndefined();
    const full = without.blocks[0].image!.height;
    expect(image.image!.height).toBeLessThan(full);
    expect(caption.kind).toBe("paragraph");
  });

  it("PDF pagination keeps a keepNext line with its follower, and never starts a page with the follower", () => {
    const line = (height: number, keepNext = false) => ({ runs: [], height, notes: [], keepNext });
    const heights = (pages: ReturnType<typeof paginate>) => pages.map((p) => p.lines.map((l) => l.height));
    // pair fits the page: image and caption share it
    expect(heights(paginate([line(90, true), line(20)], () => 0, 110))).toEqual([[90, 20]]);
    // pair does not fit what is left of the page: both move on together
    expect(heights(paginate([line(10), line(90, true), line(20)], () => 0, 110))).toEqual([[10], [90, 20]]);
    // without keepNext the follower is orphaned onto the next page
    expect(heights(paginate([line(10), line(90), line(20)], () => 0, 100))).toEqual([[10, 90], [20]]);
  });

  it("a full-height image and a two-line caption land on one PDF page (real layout path)", () => {
    const captionText = `Figure 1 ${"caption ".repeat(10)}`;
    const p = newProject("Pair");
    p.entries[0].content = {
      type: "doc",
      content: [
        ...Array.from({ length: 10 }, (_, i) => ({ type: "paragraph", content: [{ type: "text", text: `Before ${i}` }] })),
        exportImage(PNG_ID, { width: 200, height: 5000, caption: captionText }),
      ],
    };
    const d = documentBlocks(p, imageAssets());
    const s = d.settings;
    const height = 648;
    const wrap = createText(
      s,
      s.fontSize,
      468,
      (() => ({ widthOfTextAtSize: (text: string, size: number) => text.length * size * 0.5 })) as never,
      () => new Error("unexpected text-shaping error"),
    ).wrap;
    const { blockLines } = createBlockLines(s, s.fontSize, 468, height, wrap as never, (r) => [r]);
    const lines = d.blocks.flatMap((b) => blockLines(b));
    const pages = paginate(lines, () => 0, height);
    const where = (pred: (l: Line) => boolean) => pages.findIndex((pg) => pg.lines.some(pred));
    const imagePage = where((l) => !!l.image);
    const captionPage = where((l) => l.runs.some((r) => r.text.startsWith("Figure")));
    expect(imagePage).toBeGreaterThanOrEqual(0);
    expect(captionPage).toBe(imagePage);
    expect(pages[captionPage].lines[0].image).toBeDefined();
    expect(pages[captionPage].lines.filter((l) => l.runs.some((r) => captionText.includes(r.text.trim())))).toHaveLength(2);
  });

  it("Word keeps a captioned image paragraph with the next one", () => {
    const para = createParagraph(defaultDocumentSettings);
    const kept = JSON.stringify(para({ kind: "paragraph", runs: [], keepNext: true }, false));
    const loose = JSON.stringify(para({ kind: "paragraph", runs: [] }, false));
    expect(kept).toContain("keepNext");
    expect(loose).not.toContain("keepNext");
  });

  it("keyboard steps are 10 percent of the column with the drag's clamps, height left to follow", () => {
    expect(steppedWidth(200, 1, 600)).toBe(260);
    expect(steppedWidth(200, -1, 600)).toBe(140);
    expect(steppedWidth(580, 1, 600)).toBe(600);
    expect(steppedWidth(30, -1, 600)).toBe(24);
    expect(steppedWidth(200, 1, 555)).toBe(256); // 55.5 rounds to whole pixels
  });
});

describe("what a paste needs of the open project (image-inserter)", () => {
  const HERE = "a".repeat(64);
  const GONE = "b".repeat(64);
  afterEach(() => {
    setImageInserter(null);
    setHeldPictures(null);
    setPasteReporter(null);
  });

  const picture = (assetId: string): JSONContent => ({ type: "image", attrs: { assetId } });
  /** What ProseMirror hands the editor's `transformPasted` for this content, and what was reported meanwhile. */
  function pasted(content: JSONContent[], openStart = 0, openEnd = 0) {
    const editor = make();
    const lost: number[] = [];
    setPasteReporter((report) => lost.push(report.pictures));
    let slice = new Slice(Fragment.from(content.map((node) => editor.schema.nodeFromJSON(node))), openStart, openEnd);
    for (const plugin of editor.extensionManager.plugins)
      if (plugin.props.transformPasted) slice = plugin.props.transformPasted.call(plugin, slice, null as never, false);
    const names: string[] = [];
    slice.content.descendants((node) => void names.push(node.type.name === "image" ? node.attrs.assetId[0] : node.type.name));
    return { slice, names, lost };
  }

  it("leaves out a pasted picture whose file the project does not have, and counts it", () => {
    setHeldPictures(() => new Set([HERE]));
    const { names, lost, slice } = pasted([p("One"), picture(GONE), picture(HERE), p("Two")], 1, 1);
    expect(names).toEqual(["paragraph", "text", "a", "paragraph", "text"]);
    expect(lost).toEqual([1]);
    expect([slice.openStart, slice.openEnd]).toEqual([1, 1]);
  });

  it("leaves nothing of a picture alone, and an empty line in a cell or a quote that held only it", () => {
    setHeldPictures(() => new Set());
    expect(pasted([picture(GONE)]).slice.size).toBe(0);
    const quote = pasted([{ type: "blockquote", content: [picture(GONE)] }]);
    expect(quote.names).toEqual(["blockquote", "paragraph"]);
    const table = pasted([{ type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", content: [picture(GONE)] }] }] }]);
    expect(table.names).toEqual(["table", "tableRow", "tableCell", "paragraph"]);
  });

  it("touches nothing while no project is open", () => {
    const { names, lost } = pasted([picture(GONE)]);
    expect(names).toEqual(["b"]);
    expect(lost).toEqual([]);
  });
});

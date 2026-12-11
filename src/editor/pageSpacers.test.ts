import { afterEach, describe, expect, it, vi } from "vitest";
import { getSchema } from "@tiptap/core";
import { documentExtensions } from "./extensions";
import { buildSpacers } from "./pageSpacers";

// Node has no DOM: a tiny stand-in for the few element calls buildSpacers makes.
class FakeElement {
  className = "";
  contentEditable = "";
  colSpan = 1;
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  attributes: Record<string, string> = {};
  children: FakeElement[] = [];
  replaceChildren() {}
  constructor(readonly tagName: string) {}
  setAttribute(name: string, value: string) {
    this.attributes[name] = value;
  }
  appendChild(child: FakeElement) {
    this.children.push(child);
  }
}

const schema = getSchema(documentExtensions());
const doc = schema.node("doc", null, [
  schema.node("paragraph", null, [schema.text("one")]),
  schema.node("paragraph", null, [schema.text("two")]),
]);

const quoteDoc = schema.node("doc", null, [
  schema.node("paragraph", null, [schema.text("before")]),
  schema.node("blockquote", null, [
    schema.node("paragraph", null, [schema.text("one")]),
    schema.node("blockquote", null, [schema.node("paragraph", null, [schema.text("two")])]),
  ]),
]);

/** The element and the key a boundary is drawn with. */
function draw(boundary: Parameters<typeof buildSpacers>[1][number], inDoc: typeof doc = doc) {
  vi.stubGlobal("document", { createElement: (tag: string) => new FakeElement(tag.toUpperCase()) });
  const [decoration] = buildSpacers(inDoc, [boundary]).find() as any[];
  const el = decoration.type.toDOM() as FakeElement;
  return { el, key: decoration.type.spec.key as string };
}

afterEach(() => vi.unstubAllGlobals());

describe("buildSpacers", () => {
  it("draws no decorations without boundaries", () => {
    expect(buildSpacers(doc, []).find()).toHaveLength(0);
  });

  it("draws a block boundary as a div, as before", () => {
    const { el, key } = draw({ pos: 5, height: 224, split: 20 });
    expect(el.tagName).toBe("DIV");
    expect(el.className).toBe("page-spacer");
    expect(el.dataset).toEqual({ page: "2", index: "0", split: "20" });
    expect(el.style.height).toBe("224px");
    expect(el.attributes["aria-hidden"]).toBe("true");
    expect(el.contentEditable).toBe("false");
    expect(key).toBe("page-spacer-b0-224-20");
  });

  it("draws an inline boundary as a span with data-inline", () => {
    const { el, key } = draw({ pos: 2, height: 100, split: 7, inline: true });
    expect(el.tagName).toBe("SPAN");
    expect(el.dataset.inline).toBe("true");
    expect(el.dataset.nested).toBeUndefined();
    expect(key).toBe("page-spacer-i0-100-7");
  });

  it("marks a nested boundary with data-nested and data-measure-hide", () => {
    const { el, key } = draw({ pos: 5, height: 224, split: 20, nested: true });
    expect(el.tagName).toBe("DIV");
    expect(el.dataset.nested).toBe("true");
    expect(el.dataset.measureHide).toBe("true");
    expect(key).toBe("page-spacer-b0-224-20-n");
  });

  it("draws a table-row boundary as tr > td with the column count", () => {
    const { el, key } = draw({ pos: 5, height: 40, split: 3, nested: true, row: { columns: 4 } });
    expect(el.tagName).toBe("TR");
    expect(el.className).toBe("page-spacer");
    expect(el.children).toHaveLength(1);
    expect(el.children[0].tagName).toBe("TD");
    expect(el.children[0].colSpan).toBe(4);
    expect(el.dataset.measureHide).toBe("true");
    expect(key).toBe("page-spacer-b0-40-3-n-r");
  });

  describe("quote bar covers", () => {
    // positions in quoteDoc: 0 before the first paragraph, 8 before the outer quote, 9 inside it before "one",
    // 14 inside it between the two blocks, 15 inside both quotes.
    const bar = [{ left: -18, width: 2 }, { left: -36, width: 2 }];

    it("draws three bands over the bar's column: sheet, desk, sheet", () => {
      const { el } = draw({ pos: 14, height: 300, split: 80, nested: true, bar: [bar[0]] }, quoteDoc);
      expect(el.style.position).toBe("relative");
      expect(el.children).toHaveLength(3);
      expect(el.children.map((c) => c.className)).toEqual(["page-bar-cover", "page-bar-cover", "page-bar-cover"]);
      expect(el.children.map((c) => [c.style.top, c.style.height ?? null, c.style.bottom ?? null, c.style.background])).toEqual([
        ["0", "80px", null, "var(--page)"],
        ["80px", "var(--page-gap)", null, "var(--desk)"],
        ["calc(80px + var(--page-gap))", null, "0", "var(--page)"],
      ]);
      expect(el.children.every((c) => c.style.left === "-18px" && c.style.width === "2px" && c.style.position === "absolute")).toBe(true);
      expect(el.children.every((c) => c.style.pointerEvents === "none")).toBe(true);
    });

    it("draws one set per quote around the spacer, outermost first", () => {
      const { el } = draw({ pos: 15, height: 300, split: 80, nested: true, bar }, quoteDoc);
      expect(el.children).toHaveLength(6);
      expect(el.children.slice(0, 3).every((c) => c.style.left === "-18px")).toBe(true);
      expect(el.children.slice(3).every((c) => c.style.left === "-36px")).toBe(true);
    });

    it("draws no cover for a quote that starts after the spacer (the break sits before the quote)", () => {
      const { el } = draw({ pos: 8, height: 300, split: 80, bar }, quoteDoc);
      expect(el.children).toHaveLength(0);
      expect(el.style.position).toBeUndefined();
    });

    it("draws covers for an inline break inside a quote paragraph, and puts the bar in the key", () => {
      const { el, key } = draw({ pos: 11, height: 100, split: 7, inline: true, bar: [bar[0]] }, quoteDoc);
      expect(el.tagName).toBe("SPAN");
      expect(el.children).toHaveLength(3);
      expect(key).toBe("page-spacer-i0-100-7-b-18.-18.2");
    });

    it("places the covers by blockLeft for a spacer before a block and by left for one inside a paragraph (repair of RP-6)", () => {
      const both = [{ left: -73, width: 2, blockLeft: -25 }];
      const block = draw({ pos: 14, height: 300, split: 80, nested: true, bar: both }, quoteDoc);
      expect(block.el.children.every((c) => c.style.left === "-25px")).toBe(true);
      expect(block.key).toBe("page-spacer-b0-300-80-n-b-73.-25.2");
      const inline = draw({ pos: 11, height: 100, split: 7, inline: true, bar: both }, quoteDoc);
      expect(inline.el.children.every((c) => c.style.left === "-73px")).toBe(true);
    });

    it("draws nothing for a break with no bar, as before", () => {
      const { el } = draw({ pos: 14, height: 300, split: 80, nested: true }, quoteDoc);
      expect(el.children).toHaveLength(0);
    });
  });
});

describe("buildSpacers with a repeated header row (card RP-11)", () => {
  const cellOf = (type: "tableCell" | "tableHeader", t: string) => schema.node(type, null, [schema.node("paragraph", null, [schema.text(t)])]);
  const rowOf = (type: "tableCell" | "tableHeader", ...texts: string[]) =>
    schema.node("tableRow", null, texts.map((t) => cellOf(type, t)));
  const tableDoc = (...rows: ReturnType<typeof rowOf>[]) => schema.node("doc", null, [schema.node("table", null, rows)]);
  // Table at 0; its first row at 1.
  const two = tableDoc(rowOf("tableHeader", "Name", "Age"), rowOf("tableCell", "Ann", "31"), rowOf("tableCell", "Bo", "42"));
  /** The position before row `index` of the document's table. */
  const rowAt = (inDoc: typeof two, index: number) => {
    let pos = 1;
    for (let i = 0; i < index; i++) pos += inDoc.firstChild!.child(i).nodeSize;
    return pos;
  };
  const secondBody = rowAt(two, 2);
  const repeat = { pos: 1, height: 40 };
  const boundary = { pos: secondBody, height: 24, split: 10, nested: true, row: { columns: 2 }, repeat };

  const widgets = (inDoc: typeof two, b: Parameters<typeof buildSpacers>[1][number]) => {
    vi.stubGlobal("document", { createElement: (tag: string) => new FakeElement(tag.toUpperCase()) });
    return buildSpacers(inDoc, [b]).find() as any[];
  };

  it("draws the spacer and then one copy per header row, at the same position, both before it (side -1)", () => {
    const list = widgets(two, boundary);
    expect(list).toHaveLength(2);
    expect(list.map((d) => d.from)).toEqual([secondBody, secondBody]);
    expect(list.map((d) => d.type.side)).toEqual([-1, -1]);
    expect(list[0].type.spec.key).toMatch(/^page-spacer-/);
    expect(list[1].type.spec.key).toMatch(/^page-repeat-0-0-40-/);
    expect(list.every((d) => d.type.spec.ignoreSelection === true)).toBe(true);
  });

  it("draws one copy for each leading header row", () => {
    const three = tableDoc(rowOf("tableHeader", "A", "B"), rowOf("tableHeader", "C", "D"), rowOf("tableCell", "e", "f"), rowOf("tableCell", "g", "h"));
    const list = widgets(three, { ...boundary, pos: rowAt(three, 3) });
    expect(list.map((d) => d.type.spec.key.split("-").slice(0, 4).join("-"))).toEqual(["page-spacer-b0-24", "page-repeat-0-0", "page-repeat-0-1"]);
  });

  it("draws no copy for a table without header cells, or a boundary without repeat", () => {
    const body = tableDoc(rowOf("tableCell", "a", "b"), rowOf("tableCell", "c", "d"));
    expect(widgets(body, { ...boundary, pos: rowAt(body, 1) })).toHaveLength(1);
    expect(widgets(two, { ...boundary, repeat: undefined })).toHaveLength(1);
  });

  it("changes the key when the header's words change, and when its height does", () => {
    const edited = tableDoc(rowOf("tableHeader", "Name", "Years"), rowOf("tableCell", "Ann", "31"), rowOf("tableCell", "Bo", "42"));
    const key = (inDoc: typeof two, r = repeat) => widgets(inDoc, { ...boundary, repeat: r })[1].type.spec.key as string;
    expect(key(edited)).not.toBe(key(two));
    expect(key(two, { pos: 1, height: 64 })).not.toBe(key(two));
    expect(key(two)).toBe(key(two));
  });

  it("builds a table row marked for the measuring step to hide, that nothing can select or focus", () => {
    const list = widgets(two, boundary);
    // A view with no real row yet (the view is still updating when a widget is built): an empty shell, filled later.
    vi.stubGlobal("requestAnimationFrame", () => 0);
    vi.stubGlobal("HTMLElement", FakeElement);
    const view = { state: { doc: two }, nodeDOM: () => null } as any;
    const el = list[1].type.toDOM(view, () => secondBody) as FakeElement;
    expect(el.tagName).toBe("TR");
    expect(el.className).toBe("page-repeat");
    expect(el.dataset.measureHide).toBe("true");
    expect(el.contentEditable).toBe("false");
    expect(el.attributes["aria-hidden"]).toBe("true");
    expect(el.style.pointerEvents).toBe("none");
    expect(el.style.userSelect).toBe("none");
  });
});

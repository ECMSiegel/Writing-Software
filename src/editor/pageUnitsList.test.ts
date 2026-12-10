import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSchema } from "@tiptap/core";
import type { EditorView } from "@tiptap/pm/view";
import { documentExtensions } from "./extensions";
import { measureUnits } from "./pageUnits";
import { listSwitch } from "./pageUnitsList";

// Node has no DOM: a small stand-in for the element calls measureUnits makes.
class FakeEl {
  offsetParent: FakeEl | null = null;
  offsetHeight = 50;
  offsetWidth = 600;
  previousElementSibling: FakeEl | null = null;
  nextElementSibling: FakeEl | null = null;
  parentElement: FakeEl | null = null;
  classList: { contains: (name: string) => boolean };
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  constructor(
    public offsetTop = 0,
    private kind = "",
  ) {
    this.classList = { contains: (name: string) => name === this.kind };
  }
  getBoundingClientRect() {
    return { top: this.offsetTop, bottom: this.offsetTop + 50, height: 50, width: 600, left: 0 };
  }
  querySelectorAll() {
    return [];
  }
  hasAttribute() {
    return false;
  }
}

const schema = getSchema(documentExtensions());
const text = (t: string) => ({ type: "text", text: t });
const p = (t: string) => ({ type: "paragraph", content: [text(t)] });
const item = (...blocks: unknown[]) => ({ type: "listItem", content: blocks });
const doc = schema.nodeFromJSON({
  type: "doc",
  content: [
    p("intro"),
    { type: "bulletList", content: [item(p("one")), item(p("two"), p("two again")), item(p("three"), { type: "bulletList", content: [item(p("nested"))] })] },
    { type: "orderedList", content: [item(p("a")), item(p("b"))] },
    p("outro"),
  ],
});

/** A fake view over `doc`: every node has an element, stacked 60 px apart. */
function fakeView() {
  const surface = new FakeEl();
  const elements = new Map<number, FakeEl>();
  let n = 0;
  doc.descendants((_node, pos) => {
    const el = new FakeEl(n++ * 60);
    el.offsetParent = surface;
    el.parentElement = surface;
    elements.set(pos, el);
  });
  const view = { state: { doc }, nodeDOM: (pos: number) => elements.get(pos) ?? null } as unknown as EditorView;
  return { view, surface: surface as unknown as HTMLElement };
}

const positions = () => {
  const out: { name: string; pos: number }[] = [];
  doc.forEach((node, offset) => out.push({ name: node.type.name, pos: offset }));
  return out;
};

beforeEach(() => {
  vi.stubGlobal("HTMLElement", FakeEl);
  vi.stubGlobal("getComputedStyle", () => ({ marginTop: "0px", marginBottom: "0px" }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  listSwitch.items = true;
  listSwitch.inside = true;
});

describe("collectList with the switch off", () => {
  it("keeps a list as one unit", () => {
    listSwitch.items = false;
    const { view, surface } = fakeView();
    const units = measureUnits(view, surface, 1).units;
    expect(units.map((u) => u.pos)).toEqual(positions().map((t) => t.pos));
    expect(units.every((u) => u.depth === undefined)).toBe(true);
  });
});

describe("collectList with listSwitch.items on and inside off", () => {
  beforeEach(() => {
    listSwitch.items = true;
    listSwitch.inside = false;
  });

  it("makes one unit per list item, at depth 1, and leaves other blocks alone", () => {
    listSwitch.items = true;
    const { view, surface } = fakeView();
    const units = measureUnits(view, surface, 1).units;
    const top = positions();
    const bullet = top[1];
    const ordered = top[2];
    // intro, three bullet items, two numbered items, outro.
    expect(units).toHaveLength(7);
    expect(units.map((u) => u.depth)).toEqual([undefined, 1, 1, 1, 1, 1, undefined]);
    expect(units[0].pos).toBe(top[0].pos);
    expect(units[6].pos).toBe(top[3].pos);
    // The first item starts where its list starts; the others at their own li.
    expect(units[1].pos).toBe(bullet.pos);
    expect(units[2].pos).toBe(bullet.pos + 1 + doc.child(1).child(0).nodeSize);
    expect(units[3].pos).toBe(units[2].pos + doc.child(1).child(1).nodeSize);
    expect(units[4].pos).toBe(ordered.pos);
    expect(units[5].pos).toBe(ordered.pos + 1 + doc.child(2).child(0).nodeSize);
    expect(new Set(units.map((u) => u.pos)).size).toBe(units.length);
  });

  it("keeps an item with a nested list as one unit", () => {
    listSwitch.items = true;
    const { view, surface } = fakeView();
    const units = measureUnits(view, surface, 1).units.filter((u) => u.depth === 1);
    // three bullet items and two numbered ones: the list nested in "three" is not a unit.
    expect(units).toHaveLength(5);
  });

  it("gives an item no line boxes (it moves whole, RP-4 splits inside)", () => {
    listSwitch.items = true;
    const { view, surface } = fakeView();
    const units = measureUnits(view, surface, 1).units.filter((u) => u.depth === 1);
    expect(units).toHaveLength(5);
    expect(units.every((u) => u.lines === undefined)).toBe(true);
  });
});

describe("nested spacers while measuring (plan D3)", () => {
  beforeEach(() => {
    listSwitch.items = true;
    listSwitch.inside = false;
  });

  // A nested spacer sits between the first and second bullet item. Items are 50 px
  // tall and 60 px apart; the spacer is 30 px tall, so it leaves 4 px above and 6 px below.
  function withSpacer() {
    const { view, surface } = fakeView();
    const secondItem = (view as unknown as { nodeDOM: (pos: number) => FakeEl }).nodeDOM(positions()[1].pos + 1 + doc.child(1).child(0).nodeSize);
    const firstItem = (view as unknown as { nodeDOM: (pos: number) => FakeEl }).nodeDOM(positions()[1].pos + 1);
    const spacer = new FakeEl(0, "page-spacer");
    spacer.dataset.nested = "true";
    spacer.dataset.measureHide = "true";
    spacer.getBoundingClientRect = () => ({ top: firstItem.offsetTop + 50 + 4, bottom: firstItem.offsetTop + 50 + 34, height: 30, width: 600, left: 0 });
    secondItem.getBoundingClientRect = () => ({ top: firstItem.offsetTop + 50 + 34 + 6, bottom: firstItem.offsetTop + 50 + 34 + 56, height: 50, width: 600, left: 0 });
    secondItem.previousElementSibling = spacer;
    (surface as unknown as FakeEl).querySelectorAll = () => [spacer] as never;
    return { view, surface, spacer };
  }

  it("reads the gaps around the spacer, hides it for the measuring and shows it on restore", () => {
    listSwitch.items = true;
    const { view, surface, spacer } = withSpacer();
    const out = measureUnits(view, surface, 1);
    const [, first, second] = out.units;
    expect(spacer.style.display).toBe("none");
    expect(first.mb).toBe(4);
    expect(second.mt).toBe(6);
    // The spacer is hidden in the layout measured: no spacer above the item.
    expect(second.spacer).toBe(false);
    out.restore();
    expect(spacer.style.display).toBe("");
    out.restore();
    expect(spacer.style.display).toBe("");
  });

  it("keeps the computed margins for a list with no spacer", () => {
    listSwitch.items = true;
    vi.stubGlobal("getComputedStyle", () => ({ marginTop: "3px", marginBottom: "5px" }));
    const { view, surface } = fakeView();
    const units = measureUnits(view, surface, 1).units;
    expect(units[2]).toMatchObject({ mt: 3, mb: 5, spacer: false });
  });
});

describe("collectList with listSwitch.inside on (card RP-4)", () => {
  beforeEach(() => {
    listSwitch.items = true;
    listSwitch.inside = true;
  });

  const bulletPos = () => positions()[1].pos;
  const itemPos = (list: number, index: number) => {
    let pos = list + 1;
    for (let i = 0; i < index; i++) pos += doc.child(list === bulletPos() ? 1 : 2).child(i).nodeSize;
    return pos;
  };

  it("makes one unit per block of an item, and the nested list's items recurse", () => {
    const { view, surface } = fakeView();
    const units = measureUnits(view, surface, 1).units;
    // intro, "one", "two", "two again", "three", "nested", "a", "b", outro.
    expect(units).toHaveLength(9);
    expect(units.map((u) => u.depth)).toEqual([undefined, 2, 2, 2, 2, 4, 2, 2, undefined]);
  });

  it("starts the first block of an item where the item starts, and never repeats a position", () => {
    const { view, surface } = fakeView();
    const units = measureUnits(view, surface, 1).units;
    const list = bulletPos();
    expect(units[1].pos).toBe(list); // first block of the first item: the list's own start
    expect(units[2].pos).toBe(itemPos(list, 1)); // first block of item 2: the item
    expect(units[3].pos).toBeGreaterThan(units[2].pos); // second block of item 2: the block itself
    expect(units[4].pos).toBe(itemPos(list, 2));
    expect(new Set(units.map((u) => u.pos)).size).toBe(units.length);
  });

  it("gives every paragraph line boxes", () => {
    const { view, surface } = fakeView();
    const units = measureUnits(view, surface, 1).units;
    expect(units.every((u) => typeof u.lines === "function")).toBe(true);
  });

  it("with items off, inside does nothing", () => {
    listSwitch.items = false;
    const { view, surface } = fakeView();
    expect(measureUnits(view, surface, 1).units.every((u) => u.depth === undefined)).toBe(true);
  });

  it("takes the height of a break inside an item's paragraph back out of that unit and the ones after it", () => {
    const { view, surface } = fakeView();
    const pos = bulletPos() + 1 + 1; // the paragraph "one" inside item 1
    const paragraph = (view as unknown as { nodeDOM: (pos: number) => FakeEl }).nodeDOM(pos);
    // The paragraph sits inside the list's element, as in the page: the unit is found by walking up, not by depth.
    const listEl = new FakeEl();
    listEl.parentElement = surface as unknown as FakeEl;
    paragraph.parentElement = listEl;
    const spacer = new FakeEl(0, "page-spacer");
    spacer.parentElement = paragraph;
    spacer.getBoundingClientRect = () => ({ top: 70, bottom: 90, height: 20, width: 600, left: 0 });
    (surface as unknown as FakeEl).querySelectorAll = ((selector: string) => (selector === ".page-spacer[data-inline]" ? [spacer] : [])) as never;
    const withSpacer = measureUnits(view, surface, 1).units;
    (surface as unknown as FakeEl).querySelectorAll = () => [] as never;
    const without = measureUnits(view, surface, 1).units;
    // Unit 1 is the paragraph; it was 20 px taller with the break in it, and every later unit sits 20 px lower.
    expect(withSpacer[1].height).toBe(without[1].height - 20);
    expect(withSpacer[2].top).toBe(without[2].top - 20);
    expect(withSpacer[0].top).toBe(without[0].top);
  });
});

import { describe, expect, it } from "vitest";
import { drawCitationMark } from "./citationMark";

// The project's unit tests run in plain Node (no jsdom installed), so this is the few DOM calls
// drawCitationMark makes, kept as plain objects.
class FakeNode {
  tag: string;
  text = "";
  children: FakeNode[] = [];
  attrs = new Map<string, string>();
  classes = new Set<string>();
  writes = 0;
  constructor(tag: string) {
    this.tag = tag;
  }
  get textContent(): string {
    return this.children.length ? this.children.map((c) => c.textContent).join("") : this.text;
  }
  set textContent(value: string) {
    this.writes += 1;
    this.children = [];
    this.text = value;
  }
  get ownerDocument() {
    return {
      createElement: (tag: string) => new FakeNode(tag),
      createTextNode: (text: string) => {
        const node = new FakeNode("#text");
        node.text = text;
        return node;
      },
    };
  }
  get classList() {
    return {
      add: (c: string) => void this.classes.add(c),
      remove: (c: string) => void this.classes.delete(c),
      contains: (c: string) => this.classes.has(c),
    };
  }
  getAttribute(name: string) {
    return this.attrs.get(name) ?? null;
  }
  setAttribute(name: string, value: string) {
    this.attrs.set(name, value);
  }
  replaceChildren(...nodes: FakeNode[]) {
    this.writes += 1;
    this.text = "";
    this.children = nodes;
  }
}
const mark = () => new FakeNode("sup") as unknown as HTMLElement & FakeNode;
const html = (node: FakeNode): string =>
  node.children
    .map((c) => (c.tag === "#text" ? c.text : `<${c.tag}>${c.children.length ? html(c) : c.text}</${c.tag}>`))
    .join("");

describe("drawCitationMark", () => {
  it("draws the parts as text and italic nodes, in order", () => {
    const el = mark();
    drawCitationMark(el, [{ text: "(" }, { text: "Journal", italic: true }, { text: ", 2019)" }], undefined);
    expect(html(el)).toBe("(<i>Journal</i>, 2019)");
    expect(el.classList.contains("cite-inline")).toBe(true);
    expect(el.getAttribute("aria-label")).toBe("Edit citation: (Journal, 2019)");
    expect(el.getAttribute("role")).toBe("button");
  });

  it("empties a later mark of a merged cluster", () => {
    const el = mark();
    drawCitationMark(el, [], undefined);
    expect(el.textContent).toBe("");
    expect(el.children.length).toBe(0);
    expect(el.classList.contains("cite-inline")).toBe(true);
    expect(el.getAttribute("aria-label")).toBe("Citation, joined with the one before");
    expect(el.getAttribute("role")).toBe("button");
  });

  it("shows the number exactly as before when there are no parts", () => {
    const el = mark();
    drawCitationMark(el, undefined, 3);
    expect(el.textContent).toBe("3");
    expect(el.classList.contains("cite-inline")).toBe(false);
    expect(el.getAttribute("aria-label")).toBe("Edit footnote 3");
    expect(el.getAttribute("role")).toBe("button");
  });

  it("goes back to a number after a citation (switching to Chicago)", () => {
    const el = mark();
    drawCitationMark(el, [{ text: "(Okafor, 2019)" }], undefined);
    drawCitationMark(el, undefined, 2);
    expect(el.children.length).toBe(0);
    expect(el.textContent).toBe("2");
    expect(el.classList.contains("cite-inline")).toBe(false);
    expect(el.getAttribute("aria-label")).toBe("Edit footnote 2");
  });

  it("writes nothing when nothing changed (it runs after every keystroke)", () => {
    const el = mark();
    const parts = [{ text: "(Okafor, 2019)" }];
    drawCitationMark(el, parts, undefined);
    const writes = el.writes;
    drawCitationMark(el, [{ text: "(Okafor, 2019)" }], undefined);
    expect(el.writes).toBe(writes);
    drawCitationMark(el, [{ text: "(Okafor, 2020)" }], undefined);
    expect(el.writes).toBe(writes + 1);
    expect(el.textContent).toBe("(Okafor, 2020)");
    const numbered = mark();
    drawCitationMark(numbered, undefined, 4);
    const numberWrites = numbered.writes;
    drawCitationMark(numbered, undefined, 4);
    expect(numbered.writes).toBe(numberWrites);
  });
  it("draws one space before the parts when asked, and the aria-label stays without it", () => {
    const el = mark();
    drawCitationMark(el, [{ text: "(Okafor, 2019)" }], undefined, true);
    expect(el.textContent).toBe(" (Okafor, 2019)");
    expect(el.getAttribute("aria-label")).toBe("Edit citation: (Okafor, 2019)");
  });

  it("draws no space when not asked", () => {
    const el = mark();
    drawCitationMark(el, [{ text: "(Okafor, 2019)" }], undefined, false);
    expect(el.textContent).toBe("(Okafor, 2019)");
    drawCitationMark(el, [{ text: "(Okafor, 2019)" }], undefined);
    expect(el.textContent).toBe("(Okafor, 2019)");
  });

  it("rewrites only when the space is added or taken away, not when it is unchanged", () => {
    const el = mark();
    const parts = [{ text: "(Okafor, 2019)" }];
    drawCitationMark(el, parts, undefined, true);
    const writes = el.writes;
    drawCitationMark(el, [{ text: "(Okafor, 2019)" }], undefined, true);
    expect(el.writes).toBe(writes);
    drawCitationMark(el, parts, undefined, false);
    expect(el.writes).toBe(writes + 1);
    expect(el.textContent).toBe("(Okafor, 2019)");
  });
});

import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useProjectMutation } from "../app/useProjectMutation";
import { NumberField } from "../components/controls/NumberField";
import { defaultPageLayout, type PageLayout } from "../editor/formatting";
import { entry, newProject, type Project } from "../model";
import { editorSettings, type StoredDocumentSettings } from "../research/documentSettingsDefaults";
import { DocumentSetupPanel, SETUP_SECTIONS } from "./DocumentSetupPanel";
import { NumberRow, writesFor, type SectionProps } from "./sections/fields";
import { HeaderFooterSection } from "./sections/HeaderFooter";
import { PageNumbersSection } from "./sections/PageNumbers";
import { PaperSection } from "./sections/Paper";
import { TextSection } from "./sections/Text";
import { WritingViewSection } from "./sections/WritingView";

// No DOM library here: the sections are drawn as markup, and their writes are made by calling a section as a function
// and using the `set` of one of its rows. The hooks two of them read are stood in for.
const spies = vi.hoisted(() => ({ scroll: vi.fn(), ruler: vi.fn(), unregistered: "" }));
vi.mock("../fonts/registry", async (original) => ({ ...(await original<object>()), useDocumentFontOptions: () => [{ value: "Garamond", label: "Garamond" }] }));
vi.mock("../editor/useRulerPrefs", async (original) => ({ ...(await original<object>()), useRulerSwitches: () => ({ top: false, side: false, set: spies.ruler }) }));
vi.mock("../settings/store", async (original) => {
  const real = await original<typeof import("../settings/store")>();
  return { ...real, useSetting: () => [false, spies.scroll], allSettings: () => real.allSettings().filter((def) => def.id !== spies.unregistered) };
});

const paged: PageLayout = { ...defaultPageLayout, mode: "pages" };
function book(settings?: StoredDocumentSettings, layout: PageLayout | null = paged): Project {
  const p = newProject("Book");
  const second = entry("section", "Second");
  return { ...p, order: [...p.order, second.id], entries: [...p.entries, second], pageLayout: layout ?? undefined, documentSettings: settings };
}

const draw = (project: Project, Panel = DocumentSetupPanel) =>
  renderToStaticMarkup(createElement(Panel, { project, mutate: () => null, snapshot: async () => {}, onClose: () => {} }));

type Tag = { tag: string; attrs: Record<string, string>; children: Tag[]; parent?: Tag; text: string };
function parse(html: string): Tag[] {
  const root: Tag = { tag: "", attrs: {}, children: [], text: "" };
  const all: Tag[] = [];
  let at = root;
  for (const m of html.matchAll(/<(\/?)([a-zA-Z0-9]+)((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*(\/?)>|([^<]+)/g)) {
    const [, closing, tag, rest, selfClosed, text] = m;
    if (text !== undefined) {
      for (let node: Tag | undefined = at; node; node = node.parent) node.text += text;
    } else if (closing) at = at.parent!;
    else {
      const attrs = Object.fromEntries([...rest.matchAll(/([\w:-]+)(?:="([^"]*)")?/g)].map((a) => [a[1], a[2] ?? ""]));
      const node: Tag = { tag, attrs, children: [], parent: at, text: "" };
      at.children.push(node);
      all.push(node);
      if (!selfClosed && !["input", "br", "hr", "img"].includes(tag)) at = node;
    }
  }
  return all;
}
const has = (node: Tag, name: string) => (node.attrs.class ?? "").split(" ").includes(name);
const inside = (node: Tag): Tag[] => node.children.flatMap((child) => [child, ...inside(child)]);
const rows = (html: string) => parse(html).filter((n) => "data-doc-setup-field" in n.attrs);
const keys = (html: string) => rows(html).map((n) => n.attrs["data-doc-setup-field"]);
const row = (html: string, key: string) => rows(html).find((n) => n.attrs["data-doc-setup-field"] === key)!;
const find = (html: string, key: string, test: (n: Tag) => boolean) => inside(row(html, key)).find(test)!;
/** What a dropdown row shows while closed. */
const shown = (html: string, key: string) => find(html, key, (n) => has(n, "dropdown-value")).text;
const number = (html: string, key: string) => find(html, key, (n) => has(n, "number-field")).attrs.value;
const unit = (html: string, key: string) => find(html, key, (n) => has(n, "settings-unit")).text;

describe("what the panel draws", () => {
  const html = draw(book());
  const all = parse(html);

  it("has a title, a close button and the one quiet sentence", () => {
    expect(all.find((n) => has(n, "panel-title"))!.text).toBe("Document setup");
    expect(all.find((n) => n.attrs["aria-label"] === "Close Document setup")!.tag).toBe("button");
    expect(all.filter((n) => has(n, "quiet-note")).map((n) => n.text)).toEqual(["For the whole manuscript."]);
    expect(all.find((n) => n.tag === "aside")!.attrs.class).toBe("research-aside is-fixed-head");
  });

  it("has the five sections in order, open, with a rule between each pair", () => {
    expect([...SETUP_SECTIONS]).toEqual(["paper", "text", "header-footer", "page-numbers", "writing-view"]);
    expect(all.filter((n) => "data-fold" in n.attrs).map((n) => n.attrs["data-fold"])).toEqual([...SETUP_SECTIONS]);
    expect(all.filter((n) => has(n, "fold-title")).map((n) => n.text))
      .toEqual(["Paper and margins", "Text", "Header and footer", "Page numbers", "Writing view"]);
    expect(all.filter((n) => n.attrs["aria-expanded"] === "true" && has(n, "fold-row"))).toHaveLength(5);
    expect(all.filter((n) => has(n, "menu-rule")).map((n) => n.attrs.role)).toEqual(["separator", "separator", "separator", "separator"]);
  });

  it("has the rows of picture 03 in order", () => {
    expect(rows(html).map((n) => inside(n).find((c) => has(c, "row-label"))!.text)).toEqual([
      "Paper", "Margins", "Same on all sides",
      "Typeface", "Size", "Line spacing", "Paragraphs", "Hyphenate words",
      "Page header", "Page footer", "Different first page",
      "Show page numbers", "Position", "Style", "Body starts at",
      "Page view", "Scroll through sections", "Top ruler", "Side ruler",
    ]);
    expect(keys(html)).toEqual([
      "paper", "margins", "marginsLinked",
      "font", "fontSize", "lineSpacing", "paragraphs", "hyphenate",
      "pageHeaderText", "pageFooterText", "pageFirstDifferent",
      "pageNumbers", "pageNumberPosition", "pageNumberStyle", "frontMatterEnd",
      "pageView", "scrollThroughSections", "rulerTop", "rulerSide",
    ]);
  });

  it("puts every row straight into its section's one stack, as a field row", () => {
    for (const node of rows(html)) {
      expect(has(node, "field-row")).toBe(true);
      expect(node.parent!.attrs.class).toBe("stack gap-1");
      expect(node.parent!.parent!.attrs.id).toMatch(/-body$/);
      expect(node.parent!.parent!.children).toHaveLength(1);
    }
  });

  it("types no size of its own", () => {
    const everything = draw(book({ pageHeaderText: "Head" }, { ...defaultPageLayout, marginsLinked: false }));
    expect(everything).not.toContain("style=");
    // The icons carry their own width; nothing else may.
    expect(everything.replace(/<svg[^>]*>/g, "")).not.toContain("width=");
  });

  it("draws the numbers with the app's number box", () => {
    const unlinked = draw(book({}, { ...paged, marginsLinked: false }));
    for (const key of ["fontSize", "marginTop", "marginRight", "marginBottom", "marginLeft"]) {
      expect(find(unlinked, key, (n) => n.tag === "input").attrs.class).toBe("number-field");
    }
    expect(find(unlinked, "fontSize", (n) => n.tag === "input").attrs).toMatchObject({ min: "8", max: "36", step: "1" });
  });
});

describe("rows that come and go", () => {
  it("shows Line length only without Page view", () => {
    expect(keys(draw(book()))).not.toContain("lineLength");
    const continuous = draw(book({}, { ...paged, mode: "continuous" }));
    expect(keys(continuous).at(-1)).toBe("lineLength");
    expect(shown(continuous, "lineLength")).toBe("Page width");
    // A length the page does not draw (640 px, from before lengths were counted in characters) reads as the page width.
    expect(shown(draw(book({}, { ...paged, mode: "continuous", lineLength: 640 })), "lineLength")).toBe("Page width");
    // A project that never stored a layout is shown in continuous view.
    expect(keys(draw(book(undefined, null)))).toContain("lineLength");
  });

  it("shows the four margins only while the sides differ, in the paper's unit", () => {
    const sides = ["marginTop", "marginRight", "marginBottom", "marginLeft"];
    expect(keys(draw(book())).filter((k) => sides.includes(k))).toEqual([]);
    const letter = draw(book({}, { ...paged, marginsLinked: false }));
    expect(keys(letter).filter((k) => sides.includes(k))).toEqual(sides);
    expect(sides.map((k) => [number(letter, k), unit(letter, k)])).toEqual(sides.map(() => ["1", "in"]));
    expect(find(letter, "marginTop", (n) => n.tag === "input").attrs).toMatchObject({ min: "0.5", max: "2", step: "0.01", "aria-label": "Top margin" });
    const a4 = draw(book({}, { ...paged, paper: "a4", marginsLinked: false }));
    expect(sides.map((k) => [number(a4, k), unit(a4, k)])).toEqual(sides.map(() => ["2.54", "cm"]));
    expect(find(a4, "marginTop", (n) => n.tag === "input").attrs).toMatchObject({ min: "1.27", max: "5.08" });
  });

  it("shows Position while numbers are on or a header text exists", () => {
    expect(keys(draw(book({ pageNumbers: false })))).not.toContain("pageNumberPosition");
    expect(keys(draw(book({ pageNumbers: false, pageHeaderText: "  " })))).not.toContain("pageNumberPosition");
    expect(keys(draw(book({ pageNumbers: false, pageHeaderText: "Siegel" })))).toContain("pageNumberPosition");
  });

  it("has no Scroll through sections row when the setting is not registered", () => {
    spies.unregistered = "writing.scrollThroughSections";
    try {
      expect(keys(draw(book()))).not.toContain("scrollThroughSections");
      expect(keys(draw(book()))).toContain("rulerSide");
    } finally {
      spies.unregistered = "";
    }
  });
});

describe("what each row shows", () => {
  it("shows the writing page's values for a project that stored nothing", () => {
    const html = draw(book(undefined, null));
    expect(["paper", "margins", "pageNumberPosition", "pageNumberStyle", "frontMatterEnd"].map((k) => shown(html, k)))
      .toEqual(["Letter", "1 in", "Bottom right", "3", "No front matter"]);
    // The text look is whatever the page falls back to, never a value of the panel's own.
    const page = editorSettings(undefined);
    expect(number(html, "fontSize")).toBe(String(page.fontSize));
    expect(shown(html, "lineSpacing")).toBe({ 1: "Single", 1.5: "1.5", 2: "Double" }[page.lineSpacing]);
    expect(shown(html, "paragraphs")).toBe(page.firstLineIndent ? "First-line indent" : "None");
    expect(find(html, "pageNumbers", (n) => n.tag === "input").attrs.checked).toBe("");
    expect("checked" in find(html, "pageView", (n) => n.tag === "input").attrs).toBe(false);
  });

  it("shows stored values, also ones its lists do not hold", () => {
    const p = book({ font: "Cormorant", lineSpacing: 1.3, pageHeaderText: "Siegel", pageFooterText: "Draft" },
      { ...defaultPageLayout, paper: "a4", margin: 100, lineLength: 65 });
    const html = draw(p);
    expect(["margins", "font", "lineSpacing", "lineLength"].map((k) => shown(html, k))).toEqual(["2.65 cm", "Cormorant", "1.3", "65 characters"]);
    expect(find(html, "pageHeaderText", (n) => n.tag === "input").attrs).toMatchObject({ value: "Siegel", maxLength: "60", "aria-label": "Page header text" });
    expect(find(html, "pageFooterText", (n) => n.tag === "input").attrs).toMatchObject({ value: "Draft", maxLength: "60", "aria-label": "Page footer text" });
    expect(shown(draw(book({}, { ...paged, margins: { top: 96, right: 72, bottom: 96, left: 72 } })), "margins")).toBe("Custom");
  });

  it("leaves Same on all sides unticked while the sides differ, whatever the stored flag says", () => {
    // Saved project defaults keep the four margins and drop the flag.
    const html = draw(book({}, { ...paged, margins: { top: 96, right: 72, bottom: 96, left: 144 } }));
    expect("checked" in find(html, "marginsLinked", (n) => n.tag === "input").attrs).toBe(false);
    expect(["marginTop", "marginRight", "marginBottom", "marginLeft"].map((k) => number(html, k))).toEqual(["1", "0.75", "1", "1.5"]);
  });

  it("shows a margin outside the page's range as the page draws it", () => {
    expect(shown(draw(book({}, { ...paged, margin: 480 })), "margins")).toBe("2 in");
    expect(number(draw(book({}, { ...paged, margin: 480, marginsLinked: false })), "marginTop")).toBe("2");
  });
});

// --- Writes: through the app's own mutate and undo, so a label or a folded step is what a writer gets. ---

function open(start: Project) {
  const current = { current: start as Project | null };
  let api!: ReturnType<typeof useProjectMutation>;
  const ref = <T,>(value: T) => ({ current: value });
  function Probe() {
    api = useProjectMutation({
      current, queue: { enqueue: () => {} } as never, setProject: () => {}, setActive: () => {}, setSplit: () => {},
      setNotice: () => {}, remountEditors: () => {},
      sectionScrollRef: ref(null), keptHistory: ref(null), splitRef: ref(null), activeRef: ref(start.order[0]),
      structuralSelect: ref(false), paneEditors: ref({}), pendingJump: ref(null),
      pendingContentChange: ref(null),
    });
    return null;
  }
  renderToStaticMarkup(createElement(Probe));
  const options: unknown[] = [];
  const mutate: typeof api.mutate = (change, edit, undo) => { options.push(undo); return api.mutate(change, edit, undo); };
  const write = writesFor(mutate);
  return {
    options,
    now: () => current.current!,
    /** Uses the control of one row, as the section draws it for the project as it is now. */
    set(Section: (props: SectionProps) => ReactNode, field: string, value: unknown) {
      const control = controls(Section({ project: current.current!, write })).find((c) => c.props.field === field);
      if (!control) throw new Error(`no row ${field}`);
      control.props.set(value);
    },
    steps() {
      let n = 0;
      while (api.performUndo("button")) n++;
      return n;
    },
  };
}
type Control = ReactElement<{ field?: string; set: (value: unknown) => void; children?: ReactNode }>;
function controls(node: ReactNode): Control[] {
  if (Array.isArray(node)) return node.flatMap(controls);
  if (!isValidElement(node)) return [];
  const element = node as Control;
  return element.props.field ? [element] : controls(element.props.children);
}
const step = (row: string) => ({ label: `Document setup: ${row}`, undo: true, discrete: true });

describe("what each row writes", () => {
  beforeEach(() => {
    spies.scroll.mockClear();
    spies.ruler.mockClear();
  });

  it("changes paper and margins as Page setup did, screen and export together", () => {
    const app = open(book({ fontSize: 12 }));
    app.set(PaperSection, "paper", "a4");
    expect(app.now().pageLayout).toEqual({ ...paged, paper: "a4" });
    app.set(PaperSection, "margins", "72");
    const all = (n: number) => ({ top: n, right: n, bottom: n, left: n });
    expect(app.now().pageLayout).toMatchObject({ margins: all(72), marginsLinked: true });
    expect(app.now().documentSettings).toEqual({ fontSize: 12, marginInches: 0.75, margins: all(0.75) });
    app.set(PaperSection, "marginsLinked", false);
    expect(app.now().pageLayout).toMatchObject({ margins: all(72), marginsLinked: false });
    app.set(PaperSection, "marginTop", 2.54);
    expect(app.now().pageLayout!.margins).toEqual({ ...all(72), top: 96 });
    expect(app.now().documentSettings).toEqual({ fontSize: 12, marginInches: 1, margins: { ...all(0.75), top: 1 } });
    app.set(PaperSection, "marginsLinked", true);
    expect(app.now().pageLayout).toMatchObject({ margins: all(96), marginsLinked: true });
    expect(app.options).toEqual(["Paper", "Margins", "Same on all sides", "Top", "Same on all sides"].map(step));
    expect(app.steps()).toBe(5);
  });

  it("changes only the typed side of margins that differ, and unlinks them", () => {
    const app = open(book({}, { ...paged, margins: { top: 96, right: 72, bottom: 96, left: 144 } }));
    app.set(PaperSection, "marginLeft", 1);
    expect(app.now().pageLayout).toMatchObject({ margins: { top: 96, right: 72, bottom: 96, left: 96 }, marginsLinked: false });
  });

  it("starts a margin change from the margins the page draws", () => {
    const sides = open(book({}, { ...paged, margin: 480, marginsLinked: false }));
    sides.set(PaperSection, "marginLeft", 1.5);
    expect(sides.now().pageLayout!.margins).toEqual({ top: 192, right: 192, bottom: 192, left: 144 });
    const linked = open(book({}, { ...paged, margin: 480, marginsLinked: false }));
    linked.set(PaperSection, "marginsLinked", true);
    expect(linked.now().pageLayout!.margins).toEqual({ top: 192, right: 192, bottom: 192, left: 192 });
  });

  it("holds a typed margin to the range", () => {
    const app = open(book({}, { ...paged, marginsLinked: false }));
    app.set(PaperSection, "marginLeft", 9);
    app.set(PaperSection, "marginRight", 0.1);
    expect(app.now().pageLayout!.margins).toEqual({ top: 96, right: 48, bottom: 96, left: 192 });
  });

  it("changes one text setting at a time and lays it over what was stored", () => {
    const app = open(book({ bibliography: false, screenFont: "mono", font: "serif" }));
    app.set(TextSection, "font", "Garamond");
    expect(app.now().documentSettings).toEqual({ bibliography: false, font: "Garamond" });
    app.set(TextSection, "fontSize", 13);
    app.set(TextSection, "lineSpacing", "2");
    app.set(TextSection, "paragraphs", "space");
    app.set(TextSection, "hyphenate", true);
    expect(app.now().documentSettings).toEqual({
      bibliography: false, font: "Garamond", fontSize: 13, lineSpacing: 2,
      paragraphLook: "space", firstLineIndent: false, hyphenate: true,
    });
    app.set(TextSection, "paragraphs", "none");
    expect(app.now().documentSettings).not.toHaveProperty("paragraphLook");
    expect(app.options).toEqual(["Typeface", "Size", "Line spacing", "Paragraphs", "Hyphenate words", "Paragraphs"].map(step));
    expect(app.steps()).toBe(6);
  });

  it("folds the typing of a text row into one step, under Page setup's labels", () => {
    const app = open(book());
    app.set(HeaderFooterSection, "pageHeaderText", "S");
    app.set(HeaderFooterSection, "pageHeaderText", "Si");
    expect(app.now().documentSettings).toEqual({ pageHeaderText: "Si" });
    app.set(HeaderFooterSection, "pageFooterText", "D");
    app.set(HeaderFooterSection, "pageFooterText", "Dr");
    expect(app.now().documentSettings).toEqual({ pageHeaderText: "Si", pageFooterText: "Dr" });
    expect(app.options[0]).toEqual({ label: "Page header text", undo: true });
    expect(app.options[2]).toEqual({ label: "Page footer text", undo: true });
    expect(app.steps()).toBe(2);
  });

  it("keeps two quick picks of one row as two steps", () => {
    const app = open(book());
    app.set(HeaderFooterSection, "pageFirstDifferent", true);
    app.set(HeaderFooterSection, "pageFirstDifferent", false);
    expect(app.steps()).toBe(2);
  });

  it("removes an emptied footer and cuts a long one, as Settings did", () => {
    const app = open(book({ pageFooterText: "Draft" }));
    app.set(HeaderFooterSection, "pageFooterText", "");
    expect(app.now().documentSettings).toEqual({});
    app.set(HeaderFooterSection, "pageFooterText", "x".repeat(80));
    expect(app.now().documentSettings!.pageFooterText).toHaveLength(60);
  });

  it("changes the page numbers, dropping a key that goes back to its default", () => {
    const p = book();
    const app = open(p);
    app.set(PageNumbersSection, "pageNumberPosition", "bottom-center");
    app.set(PageNumbersSection, "pageNumberStyle", "n-of-total");
    app.set(PageNumbersSection, "frontMatterEnd", p.order[1]);
    expect(app.now().documentSettings).toEqual({ pageNumberPosition: "bottom-center", pageNumberStyle: "n-of-total", frontMatterEnd: p.order[1] });
    app.set(PageNumbersSection, "pageNumberStyle", "n");
    app.set(PageNumbersSection, "frontMatterEnd", "");
    app.set(PageNumbersSection, "pageNumbers", false);
    expect(app.now().documentSettings).toEqual({ pageNumberPosition: "bottom-center", pageNumbers: false });
    expect(app.options).toEqual(["Position", "Style", "Body starts at", "Style", "Body starts at", "Show page numbers"].map(step));
  });

  it("changes Page view outside Undo, and Line length as one step", () => {
    const app = open(book({}, { ...paged, zoom: 120 }));
    app.set(WritingViewSection, "pageView", false);
    expect(app.now().pageLayout).toEqual({ ...paged, zoom: 120, mode: "continuous" });
    expect(app.options).toEqual([{ label: "Document setup: Page view", undo: false }]);
    expect(app.steps()).toBe(0);
    app.set(WritingViewSection, "lineLength", "70");
    expect(app.now().pageLayout!.lineLength).toBe(70);
    app.set(WritingViewSection, "lineLength", "today");
    expect(app.now().pageLayout!.lineLength).toBeUndefined();
    expect(app.options.slice(1)).toEqual([step("Line length"), step("Line length")]);
    expect(app.now().documentSettings).toEqual({});
  });

  it("writes Scroll through sections and the rulers through their settings, not as a step of its own", () => {
    const app = open(book());
    app.set(WritingViewSection, "scrollThroughSections", true);
    app.set(WritingViewSection, "rulerTop", true);
    app.set(WritingViewSection, "rulerSide", true);
    expect(spies.scroll.mock.calls).toEqual([[true]]);
    expect(spies.ruler.mock.calls).toEqual([["top", true], ["side", true]]);
    expect(app.options).toEqual([]);
  });

  it("writes nothing when a number box is left with the number it shows", () => {
    const set = vi.fn();
    const box = (node: ReactNode): ReactElement<{ set: (v: number) => void }> | undefined => {
      if (Array.isArray(node)) return node.map(box).find(Boolean);
      if (!isValidElement<{ children?: ReactNode; set: (v: number) => void }>(node)) return undefined;
      return node.type === NumberField ? node : box(node.props.children);
    };
    const field = box(NumberRow({ field: "fontSize", label: "Size", unit: "pt", value: 14, min: 8, max: 36, step: 1, set }))!;
    field.props.set(14);
    expect(set).not.toHaveBeenCalled();
    field.props.set(15);
    expect(set).toHaveBeenCalledWith(15);
  });
});

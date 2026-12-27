import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Editor, type JSONContent } from "@tiptap/core";
import { DOMSerializer, Fragment, Slice } from "@tiptap/pm/model";
import { history, redo, undo } from "@tiptap/pm/history";
import { EditorState, TextSelection, type Plugin, type Transaction } from "@tiptap/pm/state";
import { CellSelection } from "@tiptap/pm/tables";
import type { EditorView } from "@tiptap/pm/view";
import type { AppContext } from "../../actions/context";
import { jsonDepthOk, newProject, type Project } from "../../model";
import { documentExtensions } from "../extensions";
import { emptyReport, reportPaste } from "../pasteReport";
import { passRiders, ridersOn } from "../projectRider";
import type { SectionPorts } from "../useSectionEditor";
import { stuckTables } from "../../test/stuckTables";

// No screen here, so nothing reads html: this stands for what pasteHtml.ts makes of it (its own tests, and the browser spec).
const html = vi.hoisted(() => ({ notes: [] as { id: string; text: string }[], pictures: 0, footnotes: 0, asked: [] as string[], fails: false }));
vi.mock("../../import/pasteHtml", () => ({
  needsNormalising: (given: string) => given.includes("#"),
  normalisePastedHtml: (given: string) => {
    if (html.fails) throw new Error("unreadable");
    html.asked.push(given);
    return { html: "made ready", notes: html.notes, report: { ...emptyReport(), pictures: html.pictures, footnotes: html.footnotes } };
  },
}));
const armed = vi.hoisted(() => ({ plain: false }));
vi.mock("../../native/clipboard", () => ({
  plainPasteArmed: () => {
    const was = armed.plain;
    armed.plain = false;
    return was;
  },
}));
await import("../../actions/registry");
const { setShortcutOverrides } = await import("../../shortcuts/store");
const { dropPendingReport, isPasteTransaction, isPlainPaste, part } = await import("./paste");

const text = (words: string, marks?: JSONContent["marks"]) => ({ type: "text", text: words, ...(marks && { marks }) });
const mark = (id: string) => ({ type: "footnoteReference", attrs: { id } });
const para = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const cell = (type: string, attrs: object, ...content: JSONContent[]): JSONContent => ({ type, attrs: { ...attrs }, content: [para(...content)] });
const table = (...rows: JSONContent[][]): JSONContent => ({ type: "table", content: rows.map((content) => ({ type: "tableRow", content })) });
const said: string[] = [];
const open: Editor[] = [];
beforeEach(() => {
  said.length = html.asked.length = html.pictures = html.footnotes = 0;
  html.notes = [];
  html.fails = armed.plain = false;
});
afterEach(() => { for (const e of open.splice(0)) e.destroy(); });

/** A section of a project, written as the bridge writes it: the text and what rides on it in one change. */
function make(...content: JSONContent[]) {
  const base = newProject("T");
  const project = { current: { ...base, entries: [{ ...base.entries[0], content: { type: "doc", content } }] } as Project };
  const sent: Transaction[] = [];
  const labels: string[] = [];
  const ports = () => ({
    itemRef: { current: project.current.entries[0] },
    actionCtxRef: { current: { project: project.current, notify: (words: string) => said.push(words) } as unknown as AppContext },
  }) as SectionPorts;
  const editor = new Editor({
    element: null,
    content: { type: "doc", content },
    extensions: [...documentExtensions(), part.build(ports)!],
    onTransaction: ({ transaction }) => sent.push(transaction),
    onUpdate: ({ editor, transaction, appendedTransactions }) => {
      passRiders(transaction, appendedTransactions, transaction);
      const [first] = project.current.entries;
      project.current = { ...project.current, entries: [{ ...first, content: editor.getJSON() }] };
      for (const rider of ridersOn(transaction)) {
        labels.push(rider.label);
        project.current = rider.apply(project.current);
      }
    },
  });
  editor.view.updateState(editor.state.reconfigure({ plugins: editor.extensionManager.plugins }));
  open.push(editor);
  return { editor, project, sent, labels, notes: () => project.current.research?.footnotes ?? [] };
}

type Clip = { html?: string; text?: string; slice?: JSONContent[]; open?: number };
/** What ProseMirror does with a paste event, in its order (prosemirror-view, input.ts and clipboard.ts); `slice` is what its parser would make. */
function pasteInto(editor: Editor, clip: Clip, plugins: readonly Plugin[] = editor.state.plugins, seen: { shift?: boolean; html?: string } = {}) {
  const event = {
    clipboardData: { getData: (type: string) => (type === "text/html" ? clip.html : type === "text/plain" ? clip.text : "") ?? "" },
    preventDefault: vi.fn(),
  } as unknown as ClipboardEvent;
  const input = { shiftKey: !!seen.shift, lastKeyCode: 45 as number | null };
  const words = (text: string) => new Slice(Fragment.from(editor.schema.nodeFromJSON(para({ type: "text", text }))), 1, 1);
  const land = (slice: Slice) => {
    for (const plugin of plugins) slice = plugin.props.transformPasted?.call(plugin, slice, view, false) ?? slice;
    for (const plugin of plugins) if (plugin.props.handlePaste?.call(plugin, view, event, slice)) return;
    if (clip.html || clip.text) view.dispatch(editor.state.tr.replaceSelection(slice).setMeta("paste", true).setMeta("uiEvent", "paste"));
  };
  const view: EditorView = {
    input,
    get state() { return editor.state; },
    dispatch: (tr: Transaction) => editor.view.dispatch(tr),
    pasteText: (text: string) => land(words(text)),
  } as unknown as EditorView;
  for (const plugin of plugins) if (plugin.props.handleDOMEvents?.paste?.call(plugin, view, event)) return { view, event, input };
  if (input.shiftKey && input.lastKeyCode !== 45 && clip.text) {
    land(words(clip.text));
    event.preventDefault();
    return { view, event, input };
  }
  let own = clip.html ?? "";
  for (const plugin of plugins) own = plugin.props.transformPastedHTML?.call(plugin, own, view) ?? own;
  seen.html = own;
  land(clip.slice ? new Slice(Fragment.from(clip.slice.map((node) => editor.schema.nodeFromJSON(node))), clip.open ?? 0, clip.open ?? 0) : Slice.empty);
  return { view, event, input };
}
const over = () => new Promise<void>((done) => queueMicrotask(done));
const caret = (editor: Editor, words: string, to = words.length) => {
  let at = 0;
  editor.state.doc.descendants((node, pos) => { if (node.isText && node.text === words) at = pos; });
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, at + to)));
};
const key = (editor: Editor, name: string) => {
  const event = { key: name, shiftKey: true, metaKey: true, ctrlKey: false } as KeyboardEvent;
  for (const plugin of editor.state.plugins) if (plugin.props.handleDOMEvents?.keydown?.call(plugin, {} as never, event)) return;
};
const NOTE = { id: "n1", text: "Its words" };
const noted: Clip = { html: "<p>#</p>", slice: [para(text("Pasted"), mark("n1"))], open: 1 };

describe("a paste with notes", () => {
  it("comes before link paste, the table guard and the table library", () => {
    const { editor } = make(para(text("a")));
    const takers = editor.extensionManager.plugins.filter((plugin) => plugin.props.handlePaste);
    const at = (has: (plugin: Plugin) => boolean) => takers.findIndex(has);
    const [own, link, guard, cells] = [
      at((p) => !!p.props.transformPastedHTML),
      at((p) => (p as unknown as { key: string }).key.startsWith("handlePasteLink")),
      at((p) => !!p.props.transformPasted && !p.props.transformPastedHTML),
      at((p) => (p as unknown as { key: string }).key.startsWith("selectingCells")),
    ];
    expect([own, link < guard, guard < cells]).toEqual([0, true, true]);
    expect(link).toBeGreaterThan(own);
  });

  it("lands with its notes in one change; nothing is said", async () => {
    html.notes = [NOTE];
    const { editor, notes, labels, sent } = make(para(text("a")));
    caret(editor, "a");
    const seen = { html: "" };
    pasteInto(editor, noted, undefined, seen);
    expect(seen.html).toBe("made ready");
    expect(editor.getText()).toBe("aPasted");
    expect([notes(), labels]).toEqual([[NOTE], ["Paste"]]);
    expect(sent.filter((tr) => tr.docChanged && isPasteTransaction(tr))).toHaveLength(1);
    await over();
    expect(said).toEqual([]);
  });

  it("refused by a table: no change of the text, no note, and the reason is said once", async () => {
    html.notes = [NOTE];
    html.pictures = 2;
    const { editor, notes, sent } = make(...stuckTables, para());
    caret(editor, "H0", 1);
    const before = editor.state.doc;
    sent.length = 0;
    pasteInto(editor, { html: "#", slice: [table([cell("tableCell", {}, text("pa"), mark("n1")), cell("tableCell", {}, text("pb"))], [cell("tableCell", {}, text("pc")), cell("tableCell", {}, text("pd"))])] });
    expect(sent.filter((tr) => tr.docChanged || ridersOn(tr).length)).toEqual([]);
    expect(editor.state.doc.eq(before)).toBe(true);
    expect(notes()).toEqual([]);
    await over();
    expect(said).toEqual(["Nothing was pasted. This part of the table couldn't take it."]);
    // The next edit is an ordinary one.
    editor.view.dispatch(editor.state.tr.insertText("x"));
    expect(notes()).toEqual([]);
  }, 60_000);

  it("a note that did not land gets no record, and is counted", async () => {
    html.notes = [NOTE, { id: "n2", text: "Lost" }];
    const { editor, notes } = make(para(text("a")));
    caret(editor, "a");
    pasteInto(editor, noted);
    expect(notes()).toEqual([NOTE]);
    await over();
    expect(said).toEqual(["Pasted. 1 footnote couldn't come along."]);
  });

  it("an address with a note over selected words, all the text or cells lands with its note", async () => {
    html.notes = [NOTE];
    const address = [para(text("https://example.org"), mark("n1"))];
    const item = [{ type: "bulletList", content: [{ type: "listItem", content: address }] }];
    for (const [select, slice, depth] of [["words", address, 1], ["all", address, 0], ["words", item, 3], ["cells", address, 1]] as const) {
      const cells = table([cell("tableCell", {}, text("Old")), cell("tableCell", {}, text("words"))]);
      const { editor, notes } = make(select === "cells" ? cells : para(text("Old words")));
      if (select === "all") editor.commands.selectAll();
      else if (select === "words") editor.commands.setTextSelection({ from: 1, to: 10 });
      else editor.view.dispatch(editor.state.tr.setSelection(CellSelection.create(editor.state.doc, 2, 9)));
      pasteInto(editor, { html: "#", slice: [...slice], open: depth });
      expect(editor.getText().trim().split(/\s+/)).toEqual(Array(select === "cells" ? 2 : 1).fill("https://example.org"));
      expect(notes()).toEqual([NOTE]);
      await over();
      expect(said).toEqual([]);
    }
  });

  it("lands in table cells with its notes", () => {
    html.notes = [NOTE];
    const { editor, notes } = make(table([cell("tableCell", {}, text("a")), cell("tableCell", {}, text("b"))]), para());
    caret(editor, "a");
    pasteInto(editor, { html: "#", slice: [table([cell("tableCell", {}, text("pa"), mark("n1"))])] });
    expect(editor.getText()).toContain("pa");
    expect(notes()).toEqual([NOTE]);
  });
});

describe("a mark whose note is not in this project", () => {
  const RECORD = { id: "mine", text: "Kept" };
  const known = (made: ReturnType<typeof make>) => {
    made.project.current = { ...made.project.current, research: { sources: [], notes: [], footnotes: [RECORD] } };
    return made;
  };

  it("does not land, its words do, and it is said; a mark whose note is here lands", async () => {
    const { editor, notes } = known(make(para(text("a"))));
    caret(editor, "a");
    pasteInto(editor, { html: "<p>own</p>", slice: [para(text("One"), mark("gone"), text(" two"), mark("mine")), para(mark("lost"), text("Three"))], open: 1 });
    expect(editor.getText()).toBe("aOne two\n\nThree");
    expect(JSON.stringify(editor.getJSON()).match(/"id":"\w+"/g)).toEqual(['"id":"mine"']);
    expect(notes()).toEqual([RECORD]);
    await over();
    expect(said).toEqual(["Pasted. 2 footnotes couldn't come along."]);
  });

  it("alone on the clipboard: the selected words stay, and it is said", async () => {
    const { editor } = make(para(text("kept")));
    editor.commands.selectAll();
    pasteInto(editor, { html: "<p>own</p>", slice: [para(mark("gone"))], open: 1 });
    expect(editor.getText()).toBe("kept");
    await over();
    expect(said).toEqual(["Nothing was pasted. 1 footnote couldn't come along."]);
  });

  it("with only a blank or empty lines beside it: the same", async () => {
    for (const slice of [[para(mark("gone"), text(" "))], [para(mark("gone")), para()]]) {
      const { editor } = make(para(text("kept")));
      editor.commands.selectAll();
      said.length = 0;
      pasteInto(editor, { html: "<p>own</p>", slice, open: 1 });
      expect(editor.getText()).toBe("kept");
      await over();
      expect(said).toEqual(["Nothing was pasted. 1 footnote couldn't come along."]);
    }
  });

  it("is dropped from a drop too, but not when words are dragged within the editor", () => {
    const { editor } = known(make(para(text("a"))));
    const slice = new Slice(Fragment.from(editor.schema.nodeFromJSON(para(text("One"), mark("gone"), mark("mine")))), 1, 1);
    const own = editor.state.plugins.find((plugin) => plugin.props.transformPastedHTML)!;
    const drop = (dragging: unknown) => own.props.transformPasted!.call(own, slice, { dragging } as unknown as EditorView, false);
    expect(drop({ slice })).toBe(slice);
    expect(said).toEqual([]);
    expect(JSON.stringify(drop(null))).not.toContain("gone");
    expect(JSON.stringify(drop(null))).toContain("mine");
  });

  it("cut and pasted back, and undone and done again: the mark and its note stay together", async () => {
    const { editor, notes } = known(make(para(text("One"), mark("mine"), text(" two"))));
    const passage = editor.getJSON().content!;
    editor.commands.selectAll();
    editor.commands.deleteSelection();
    pasteInto(editor, { html: "<p>own</p>", slice: passage, open: 1 });
    const whole = editor.getJSON();
    expect(JSON.stringify(whole)).toContain('"id":"mine"');
    undo(editor.state, editor.view.dispatch);
    redo(editor.state, editor.view.dispatch);
    expect([editor.getJSON(), notes()]).toEqual([whole, [RECORD]]);
    await over();
    expect(said).toEqual([]);
  });
});

describe("a mark copied in another project", () => {
  const source = { id: "s1", kind: "book" as const, title: "Harbor", authors: ["A. Writer"] };
  const note = { id: "n1", text: "Page 3", sourceId: "s1" };
  const holding = (footnotes: object[] = [note], sources: object[] = [source], id = crypto.randomUUID() as string) => {
    const made = make(para(text("One"), mark("n1")));
    made.project.current = { ...made.project.current, id, research: { sources, notes: [], footnotes } as unknown as Project["research"] };
    return made;
  };
  /** The html of the mark as this editor copies it (ProseMirror asks the first `clipboardSerializer` it finds). */
  const copied = ({ editor }: ReturnType<typeof make>) => {
    const own = editor.state.plugins.find((plugin) => plugin.props.clipboardSerializer)?.props.clipboardSerializer;
    const [tag, attrs] = (own ?? DOMSerializer.fromSchema(editor.schema)).nodes.footnoteReference(editor.schema.nodeFromJSON(mark("n1"))) as unknown as [string, Record<string, string>];
    return `<p data-pm-slice="1 1 []">One<${tag} ${Object.entries(attrs).map(([name, value]) => `${name}="${value}"`).join(" ")}></${tag}></p>`;
  };
  /** Pastes that html: the parser reads the id that is in it once the editor has made it ready. */
  const pasted = async ({ editor }: ReturnType<typeof make>, given: string) => {
    editor.commands.setContent({ type: "doc", content: [para()] });
    said.length = 0;
    let ready = given;
    for (const plugin of editor.state.plugins) ready = plugin.props.transformPastedHTML?.call(plugin, ready, editor.view) ?? ready;
    pasteInto(editor, { html: given, slice: [para(text("One"), mark(/data-footnote-id="([^"]*)"/.exec(ready)![1]))], open: 1 });
    await over();
    return [JSON.stringify(editor.getJSON()).includes("footnoteReference"), ...said];
  };
  const LEFT = [false, "Pasted. 1 footnote couldn't come along."];

  it("stays only where its note says the same, with the same source", async () => {
    const clip = copied(holding());
    expect(await pasted(holding(), clip)).toEqual([true]);
    expect(await pasted(holding([{ ...note, text: "Page 45" }]), clip)).toEqual(LEFT);
    expect(await pasted(holding([{ ...note, locator: "45" }]), clip)).toEqual(LEFT);
    expect(await pasted(holding([note], [{ ...source, title: "Lighthouse" }]), clip)).toEqual(LEFT);
    expect(await pasted(holding([]), clip)).toEqual(LEFT);
  });

  it("the order the fields were stored in, and what no note prints, make no difference", async () => {
    const clip = copied(holding());
    const { id, ...rest } = note;
    expect(await pasted(holding([{ ...rest, id }], [{ ...source, pdf: { assetId: "a", name: "a.pdf", byteLength: 1 } }]), clip)).toEqual([true]);
  });

  it("within one project it shares its note, also when the note was edited in between", async () => {
    const made = holding();
    const clip = copied(made);
    made.project.current = { ...made.project.current, research: { ...made.project.current.research!, footnotes: [{ ...note, text: "Page 45" }] } };
    expect(await pasted(made, clip)).toEqual([true]);
  });

  it("copied in 0.7.0, which did not say where: as it was", async () => {
    expect(await pasted(holding([{ ...note, text: "Page 45" }]), '<p data-pm-slice="1 1 []">One<sup data-footnote-id="n1" class="footnote-reference"></sup></p>')).toEqual([true]);
  });

  it("is still known when another program wrote the html again with other quotes or capitals", async () => {
    const clip = copied(holding()).replace(/<sup .*?>/, (tag) => tag.replace(/"/g, "'").replace("data-footnote-from", "DATA-FOOTNOTE-FROM"));
    expect(clip).toContain("DATA-FOOTNOTE-FROM='");
    const { editor } = holding([{ ...note, text: "Page 45" }]);
    let ready = clip;
    for (const plugin of editor.state.plugins) ready = plugin.props.transformPastedHTML?.call(plugin, ready, editor.view) ?? ready;
    expect(ready).toContain("data-footnote-id='elsewhere:n1'");
  });

  it("html made up to be slow does not hold the page", () => {
    const { editor } = holding();
    const begun = performance.now();
    for (const html of ["<sup ".repeat(60_000), `<sup ${'data-footnote-from="'.repeat(15_000)}>`])
      for (const plugin of editor.state.plugins) plugin.props.transformPastedHTML?.call(plugin, `<i data-pm-slice="0 0 []"></i>${html}`, editor.view);
    expect(performance.now() - begun).toBeLessThan(1000);
  });

  it("nothing of the note or its source can be read in the copy, and nothing of the copy is saved", async () => {
    const clip = copied(holding());
    expect(clip).not.toMatch(/Page 3|Harbor|Writer|s1/);
    const made = holding();
    await pasted(made, clip);
    expect(made.editor.getJSON().content![0].content![1]).toEqual(mark("n1"));
  });
});

describe("a paste without notes", () => {
  it("an ordinary link keeps its address; no note, no step of the project, nothing said", async () => {
    const { editor, notes, labels } = make(para(text("a")));
    caret(editor, "a");
    const link = editor.schema.marks.link.spec.parseDOM![0].getAttrs!({ getAttribute: (name: string) => (name === "href" ? "#fnord" : null) } as never);
    expect(link).toMatchObject({ href: "#fnord" }); // an address that starts with # is let through
    pasteInto(editor, { html: "<p>x</p>", slice: [para(text("fnord", [{ type: "link", attrs: { href: "#fnord" } }]))], open: 1 });
    expect(JSON.stringify(editor.getJSON())).toContain('"href":"#fnord"');
    expect([notes(), labels]).toEqual([[], []]);
    await over();
    expect([said, html.asked]).toEqual([[], []]);
  });

  it("html that cannot be read is pasted as it came", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    html.fails = true;
    const { editor } = make(para(text("a")));
    const seen = { html: "" };
    pasteInto(editor, noted, undefined, seen);
    expect(seen.html).toBe(noted.html);
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  it("nothing in it that text can hold: the selected words stay, and it says so", async () => {
    html.pictures = 1;
    const { editor } = make(para(text("kept")));
    editor.commands.selectAll();
    const { event } = pasteInto(editor, { html: '<img src="#">' });
    expect(editor.getText()).toBe("kept");
    await over();
    expect(said).toEqual(["Nothing was pasted. 1 picture couldn't come along."]);
    expect(event.preventDefault).not.toHaveBeenCalled(); // ProseMirror does it itself for a paste that was taken
  });

  it("only empty lines round the pictures: the selected words stay too; empty lines of a writer are pasted", async () => {
    html.pictures = 2;
    const { editor } = make(para(text("kept")));
    editor.commands.selectAll();
    pasteInto(editor, { html: '<p><img src="#"></p><p><img></p>', slice: [para(), para(text("\u00a0")), para()], open: 1 });
    expect(editor.getText()).toBe("kept");
    await over();
    expect(said).toEqual(["Nothing was pasted. 2 pictures couldn't come along."]);
    html.pictures = 0;
    pasteInto(editor, { html: "<p></p><p></p>", slice: [para(), para()], open: 1 });
    expect(editor.getText().trim()).toBe("");
  });

  it("adds up what is reported, unless whoever takes the paste drops it", async () => {
    html.footnotes = 1;
    html.notes = [NOTE];
    const { editor } = make(para(text("a")));
    const { view } = pasteInto(editor, noted);
    reportPaste({ ...emptyReport(), split: true });
    await over();
    expect(said.pop()).toBe("Pasted. Merged cells were split to fit. 1 footnote couldn't come along.");
    pasteInto(editor, noted);
    dropPendingReport(view);
    await over();
    expect(said.pop()).toBe("Pasted. 1 footnote couldn't come along."); // another view's paste is left alone
    const again = pasteInto(editor, noted);
    dropPendingReport(again.view);
    await over();
    expect(said).toEqual([]);
    reportPaste({ ...emptyReport(), refused: true }); // nobody listens after the paste
    expect(said).toEqual([]);
  });

  it("a drop is not touched", () => {
    const { editor } = make(para(text("a")));
    const own = editor.state.plugins.find((plugin) => plugin.props.transformPastedHTML)!;
    expect(own.props.transformPastedHTML!.call(own, "<p>#</p>", {} as never)).toBe("<p>#</p>");
    expect(html.asked).toEqual([]);
  });
});

describe("a paste is its own undo step", () => {
  // The history and this part alone: the table guard also closes the step before a paste, and would hide it.
  it("a letter, at once a paste with a note: two undos and two redos take and bring one each", () => {
    html.notes = [NOTE];
    const { editor } = make(para());
    const own = editor.state.plugins.find((plugin) => plugin.props.transformPastedHTML)!;
    const plugins = [own, history()];
    editor.view.updateState(EditorState.create({ doc: editor.state.doc, plugins }));
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 1)));
    editor.view.dispatch(editor.state.tr.insertText("a"));
    pasteInto(editor, noted, plugins);
    const seen: string[] = [];
    for (const step of [undo, undo, redo, redo]) {
      step(editor.state, editor.view.dispatch);
      seen.push(editor.getText());
    }
    expect(seen).toEqual(["a", "", "a", "aPasted"]);
  });
});

describe("a paste without formatting", () => {
  const plainWays: [string, (editor: Editor) => void][] = [
    ["our menu's flag", () => { armed.plain = true; }],
    ["Shift+Cmd+V", (editor) => key(editor, "V")],
  ];
  it.each(plainWays)("asked for by %s: words only, no notes, and for one paste only", async (_, ask) => {
    html.notes = [NOTE];
    const { editor, notes } = make(para(text("a")));
    caret(editor, "a");
    ask(editor);
    const { view, event } = pasteInto(editor, { ...noted, text: "Words" });
    expect(isPlainPaste(view)).toBe(true);
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect([editor.getText(), notes(), html.asked]).toEqual(["aWords", [], []]);
    await over();
    expect([isPlainPaste(view), said]).toEqual([false, []]);
    const next = pasteInto(editor, { ...noted, text: "Words" });
    expect(isPlainPaste(next.view)).toBe(false);
    expect([editor.getText(), notes()]).toEqual(["aWordsPasted", [NOTE]]);
  });

  it("words of this editor stay as they are: no star of theirs becomes a look", () => {
    const { editor } = make(para());
    key(editor, "v");
    pasteInto(editor, { html: '<p data-pm-slice="1 1 []">five **really** good</p>', text: "five **really** good" });
    expect(editor.getText()).toBe("five **really** good");
  });

  it("the key counts for a second", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const { editor } = make(para(text("a")));
      for (const [wait, plain] of [[999, true], [1000, false]] as const) {
        key(editor, "v");
        vi.setSystemTime(Date.now() + wait);
        expect(isPlainPaste(pasteInto(editor, { ...noted, text: "Words" }).view)).toBe(plain);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("not by a Shift+Cmd+V the writer has given to another command: the next paste comes whole", () => {
    vi.stubGlobal("navigator", { platform: "MacIntel", userAgent: "" });
    setShortcutOverrides({ focusMode: { key: "v", meta: true, shift: true } });
    try {
      const { editor } = make(para(text("a")));
      key(editor, "V");
      expect(isPlainPaste(pasteInto(editor, { ...noted, text: "Words" }).view)).toBe(false);
    } finally {
      setShortcutOverrides({});
      vi.unstubAllGlobals();
    }
  });

  it("with no words says so and changes nothing", async () => {
    const { editor } = make(para(text("kept")));
    editor.commands.selectAll();
    armed.plain = true;
    const { event } = pasteInto(editor, { html: '<img src="#">' });
    expect(event.preventDefault).toHaveBeenCalledOnce();
    await over();
    expect([editor.getText(), said]).toEqual(["kept", ["There are no words on the clipboard to paste."]]);
  });

  it("a Shift that ProseMirror still holds down does not make a paste plain", () => {
    const { editor } = make(para(text("a")));
    expect(pasteInto(editor, noted, undefined, { shift: true }).input.shiftKey).toBe(false);
  });
});

describe("a paste that would nest lists deeper than a section can be saved", () => {
  /** `deep` bullet lists inside each other, the last holding `words`. */
  const nest = (deep: number, words: string): JSONContent => ({
    type: "bulletList",
    content: [{ type: "listItem", content: [para(text(words)), ...(deep > 1 ? [nest(deep - 1, words + "i")] : [])] }],
  });
  const at = "c" + "i".repeat(20);

  it("is not let in: nine levels at a caret 21 lists deep", async () => {
    const { editor } = make(nest(21, "c"));
    caret(editor, at);
    const before = editor.getJSON();
    pasteInto(editor, { html: "<ul></ul>", slice: [nest(9, "p")] });
    await over();
    expect(jsonDepthOk(editor.getJSON())).toBe(true);
    expect(editor.getJSON()).toEqual(before);
    expect(said).toEqual(["Nothing was pasted: here it would nest lists or tables deeper than a section can be saved."]);
  });

  it("goes in as ever with eight levels, which a save takes", async () => {
    const { editor } = make(nest(21, "c"));
    caret(editor, at);
    pasteInto(editor, { html: "<ul></ul>", slice: [nest(8, "p")] });
    await over();
    expect(JSON.stringify(editor.getJSON())).toContain('"p' + "i".repeat(7) + '"');
    expect(jsonDepthOk(editor.getJSON())).toBe(true);
    expect(said).toEqual([]);
  });
});

describe("an ordinary edit that would nest lists deeper than a section can be saved", () => {
  /** `deep` lists inside each other, one line in each, the caret at the end of the last. */
  const lines = (deep: number) => {
    const nest = (left: number): JSONContent => ({
      type: "bulletList", content: [{ type: "listItem", content: [para(text(left > 1 ? "line" : "last")), ...(left > 1 ? [nest(left - 1)] : [])] }],
    });
    const made = make(nest(deep));
    caret(made.editor, "last");
    return made.editor;
  };

  it("is not let in, and is said: Enter and Tab under a line 29 lists deep", () => {
    const editor = lines(29);
    editor.commands.splitListItem("listItem");
    const before = editor.getJSON();
    editor.commands.sinkListItem("listItem");
    expect(jsonDepthOk(editor.getJSON())).toBe(true);
    expect(editor.getJSON()).toEqual(before);
    expect(said).toEqual(["Nothing was changed: here it would nest lists or tables deeper than a section can be saved."]);
  });

  it("goes in as ever one list higher", () => {
    const editor = lines(28);
    editor.commands.splitListItem("listItem");
    const before = editor.getJSON();
    editor.commands.sinkListItem("listItem");
    expect(editor.getJSON()).not.toEqual(before);
    expect(said).toEqual([]);
  });

  it("can still be made in a text that is too deep already, so that the writer can mend it", () => {
    const editor = lines(31);
    editor.commands.insertContentAt(editor.state.selection.from, { type: "text", text: "!" });
    expect(JSON.stringify(editor.getJSON())).toContain('"last!"');
    expect(said).toEqual([]);
  });
});

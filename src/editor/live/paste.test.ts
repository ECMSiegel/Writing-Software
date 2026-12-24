import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Editor, type JSONContent } from "@tiptap/core";
import { Fragment, Slice } from "@tiptap/pm/model";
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
const { dropPendingReport, isPasteTransaction, isPlainPaste, part } = await import("./paste");

const text = (words: string, marks?: JSONContent["marks"]) => ({ type: "text", text: words, ...(marks && { marks }) });
const mark = (id: string) => ({ type: "footnoteReference", attrs: { id } });
const para = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const cell = (type: string, attrs: object, ...content: JSONContent[]): JSONContent => ({ type, attrs: { ...attrs }, content: [para(...content)] });
const table = (...rows: JSONContent[][]): JSONContent => ({ type: "table", content: rows.map((content) => ({ type: "tableRow", content })) });
/** The tables of tables.test.ts: no cells can be pasted at H0, beside a cell that spans 49 rows. */
const stuckTables = [table(
  ["F0", "F1", "F2"].map((t) => cell("tableHeader", {}, text(t))),
  ["f0", "f1", "f2"].map((t) => cell("tableCell", {}, text(t))),
), table(
  [cell("tableHeader", {}, text("H0")), cell("tableHeader", { rowspan: 49 }, text("H1"))],
  ...Array.from({ length: 48 }, (_, i) => [cell("tableCell", {}, text(`r${i + 1}`))]),
  [cell("tableCell", {}, text("L0")), cell("tableCell", {}, text("L1"))],
)];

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
    actionCtxRef: { current: { notify: (words: string) => said.push(words) } as unknown as AppContext },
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
      at((p) => !!p.props.transformPasted),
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
    for (const [select, slice, depth] of [["words", address, 1], ["all", address, 1], ["all", address, 0], ["words", item, 3], ["cells", address, 1]] as const) {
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

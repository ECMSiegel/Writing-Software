import { afterEach, describe, expect, it, vi } from "vitest";
import { Editor, type JSONContent } from "@tiptap/core";
import { undo } from "@tiptap/pm/history";
import type { Transaction } from "@tiptap/pm/state";
import { documentExtensions } from "../editor/extensions";
import type { ImageInserter } from "../editor/media";
import { insertPastedImages, pastedImageFiles } from "./pasteImages";

const fileOf = (name: string, type: string, size = 10) => ({ name, type, size }) as File;
const png = fileOf("image.png", "image/png");
const jpg = fileOf("photo.jpg", "image/jpeg");
const clip = (files: File[], items?: File[]) =>
  ({ files, items: (items ?? files).map((file) => ({ kind: "file", getAsFile: () => file })) }) as unknown as DataTransfer;

describe("pastedImageFiles", () => {
  it("takes PNG and JPEG and counts the other pictures", () => {
    const gif = fileOf("a.gif", "image/gif");
    const others = [gif, fileOf("a.webp", "image/webp"), fileOf("a.tiff", "image/tiff"), fileOf("a.HEIC", "")];
    expect(pastedImageFiles(clip([png, ...others, jpg]))).toEqual({ files: [png, jpg], refused: 4 });
  });
  it("refuses a picture over 25 MB and takes one of exactly 25 MB", () => {
    const most = fileOf("most.png", "image/png", 25 * 1024 * 1024);
    const more = fileOf("more.png", "image/png", 25 * 1024 * 1024 + 1);
    expect(pastedImageFiles(clip([most, more]))).toEqual({ files: [most], refused: 1 });
  });
  it("says nothing of files that are no pictures", () => {
    expect(pastedImageFiles(clip([fileOf("paper.pdf", "application/pdf")]))).toEqual({ files: [], refused: 0 });
  });
  it("reads the items when there is no file list, and each file only once", () => {
    expect(pastedImageFiles(clip([], [png]))).toEqual({ files: [png], refused: 0 });
    expect(pastedImageFiles(clip([png], [png]))).toEqual({ files: [png], refused: 0 });
    expect(pastedImageFiles({ getData: () => "" } as unknown as DataTransfer)).toEqual({ files: [], refused: 0 });
  });
});

const editors: Editor[] = [];
afterEach(() => { for (const editor of editors.splice(0)) editor.destroy(); });

const p = (text = ""): JSONContent => (text ? { type: "paragraph", content: [{ type: "text", text }] } : { type: "paragraph" });
function make(...content: JSONContent[]) {
  const editor = new Editor({ element: null, content: { type: "doc", content }, extensions: documentExtensions() });
  editor.view.updateState(editor.state.reconfigure({ plugins: editor.extensionManager.plugins }));
  editors.push(editor);
  return editor;
}
const attrs = (letter: string) => ({ assetId: letter.repeat(64), alt: "", width: 60, height: 40 });
const store: ImageInserter = async (file) => attrs(file === png ? "a" : "b");
/** The words and pictures of the text, in order, empty paragraphs left out. */
const shape = (editor: Editor) =>
  editor.state.doc.content.content.flatMap((node) => (node.type.name === "image" ? [`[${node.attrs.assetId[0]}]`] : node.textContent || []));
const caret = (editor: Editor) => {
  const { $from, empty } = editor.state.selection;
  return { empty, inText: $from.parent.isTextblock };
};
const paste = (editor: Editor, more: Partial<Parameters<typeof insertPastedImages>[0]> = {}) =>
  insertPastedImages({ editor, files: [png], refused: 0, store, stillThere: () => true, onInsert: () => {}, ...more });
const back = (editor: Editor) => undo(editor.state, editor.view.dispatch);

describe("insertPastedImages", () => {
  for (const [where, content, at] of [
    ["an empty section", [p()], 1],
    ["the end of a line", [p("Above.")], 7],
    ["the middle of a line", [p("Above.")], 3],
    ["between two lines", [p("One."), p("Two.")], 5],
  ] as const)
    it(`in ${where}: the caret stays in text, and one Undo takes the picture`, async () => {
      const editor = make(...content);
      editor.commands.setTextSelection(at);
      const before = editor.getJSON();
      expect(await paste(editor)).toBeNull();
      expect(shape(editor)).toContain("[a]");
      expect(caret(editor)).toEqual({ empty: true, inText: true });
      back(editor);
      expect(editor.getJSON()).toEqual(before);
    });

  const list = (text?: string): JSONContent => ({ type: "bulletList", content: [{ type: "listItem", content: [p(text)] }] });
  const table: JSONContent = { type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", content: [p("cell")] }] }] };
  const inside: [string, JSONContent][] = [
    ["a list line", list("line")],
    ["an empty list line", list()],
    ["a table cell", table],
    ["a code block", { type: "codeBlock", content: [{ type: "text", text: "code" }] }],
  ];
  for (const [where, content] of inside)
    it(`in ${where}: the picture lands, the words stay, the next letter does not replace it`, async () => {
      const editor = make(content, p("After."));
      editor.commands.setTextSelection(editor.state.doc.firstChild!.nodeSize - (content.type === "table" ? 4 : content.type === "bulletList" ? 3 : 1));
      const before = editor.getJSON();
      expect(await paste(editor)).toBeNull();
      editor.state.doc.check();
      editor.view.dispatch(editor.state.tr.insertText("x"));
      const pictures: string[] = [];
      editor.state.doc.descendants((node) => void (node.type.name === "image" && pictures.push(node.attrs.assetId)));
      expect(pictures).toHaveLength(1);
      expect(editor.state.doc.textContent.replace("x", "")).toBe(editor.schema.nodeFromJSON(before).textContent);
      back(editor);
      back(editor);
      expect(editor.getJSON()).toEqual(before);
    });

  it("puts two pictures in, in their order, as one step marked as a paste", async () => {
    const editor = make(p("Above."));
    editor.commands.setTextSelection(7);
    const seen: Transaction[] = [];
    expect(await paste(editor, { files: [png, jpg], onInsert: (tr) => seen.push(tr) })).toBeNull();
    expect(shape(editor)).toEqual(["Above.", "[a]", "[b]"]);
    expect(seen).toHaveLength(1);
    expect(seen[0].getMeta("uiEvent")).toBe("paste");
    back(editor);
    expect(shape(editor)).toEqual(["Above."]);
  });

  it("is its own step after words typed just before it, in the middle of a line too", async () => {
    const editor = make(p("Above."));
    editor.commands.setTextSelection(3);
    editor.view.dispatch(editor.state.tr.insertText("new"));
    await paste(editor);
    back(editor);
    expect(shape(editor)).toEqual(["Abnewove."]);
  });

  it("is its own step before words typed at once after it", async () => {
    const editor = make(p("Above."));
    editor.commands.setTextSelection(7);
    await paste(editor);
    editor.view.dispatch(editor.state.tr.insertText("quick"));
    back(editor);
    expect(shape(editor)).toEqual(["Above.", "[a]"]);
    back(editor);
    expect(shape(editor)).toEqual(["Above."]);
  });

  it("replaces the words that were selected when it was pasted", async () => {
    const editor = make(p("Old words."));
    editor.commands.selectAll();
    await paste(editor);
    expect(shape(editor)).toEqual(["[a]"]);
  });

  it("keeps words typed, and words selected, while the file was being stored, and typing is its own step", async () => {
    const editor = make(p());
    let done!: () => void;
    const slow: ImageInserter = () => new Promise((resolve) => { done = () => resolve(attrs("a")); });
    const going = paste(editor, { store: slow });
    editor.view.dispatch(editor.state.tr.insertText("meanwhile"));
    editor.commands.selectAll();
    done();
    expect(await going).toBeNull();
    expect(shape(editor)).toEqual(["meanwhile", "[a]"]);
    back(editor);
    expect(shape(editor)).toEqual(["meanwhile"]);
  });

  it("inserts nothing, and says so, when the writer is no longer there", async () => {
    const editor = make(p("Above."));
    let there = true;
    const going = paste(editor, { files: [png, jpg], stillThere: () => there });
    there = false;
    expect(await going).toBe("Nothing was pasted. 2 pictures couldn't come along.");
    expect(shape(editor)).toEqual(["Above."]);
  });

  it("counts a file that cannot be stored with those refused", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const some: ImageInserter = async (file) => {
      if (file === jpg) throw new Error("full");
      return attrs("a");
    };
    const editor = make(p());
    expect(await paste(editor, { files: [png, jpg], refused: 1, store: some })).toBe("Pasted. 2 pictures couldn't come along.");
    expect(shape(editor)).toEqual(["[a]"]);
    const empty = make(p("Kept."));
    expect(await paste(empty, { files: [jpg], store: some })).toBe("Nothing was pasted. 1 picture couldn't come along.");
    expect(shape(empty)).toEqual(["Kept."]);
    vi.restoreAllMocks();
  });
});

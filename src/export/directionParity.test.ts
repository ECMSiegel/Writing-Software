import { Editor } from "@tiptap/core";
import { expect, it } from "vitest";
import { documentExtensions } from "../editor/extensions";
import { ParagraphDirection } from "../editor/paragraphDirection";
import { newProject } from "../model";
import { exportDocx } from "./docx";
import { exportPdf } from "./pdf";
import { typstData } from "./typst/data";
import { wordParts } from "./wordParts";

it("display direction leaves Word paragraphs and Typst data unchanged", async () => {
  const lines = ["שלום עולם", "مرحبا بالعالم", "Hello world"];
  const content = {
    type: "doc",
    content: lines.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })),
  };
  const project = newProject("Direction check");
  project.entries[0].title = "";
  const render = async (enabled: boolean) => {
    const extensions = documentExtensions();
    const editor = new Editor({
      element: null,
      extensions: enabled ? [...extensions, ParagraphDirection] : extensions,
      content,
    });
    try {
      editor.view.updateState(editor.state.reconfigure({ plugins: editor.extensionManager.plugins }));
      const section = { ...project.entries[0], content: editor.getJSON() };
      const input = { ...project, entries: [section] };
      const word = await exportDocx(input);
      const { document, styles } = await wordParts(word);
      const { data } = typstData(input, new Map(), {
        body: "Times New Roman", mono: "Courier New", runFamily: () => null,
      });
      if (enabled) {
        await expect(exportPdf(input)).rejects.toThrow("choose Typst under PDF engine");
      }
      return { section, document, styles, data };
    } finally {
      editor.destroy();
    }
  };
  const before = await render(false);
  const after = await render(true);
  expect(after).toEqual(before);
  for (const line of lines) expect(after.document).toContain(line);
  expect(after.data.blocks).toEqual(expect.arrayContaining([
    expect.objectContaining({ lang: "he", dir: "rtl" }),
    expect.objectContaining({ lang: "ar", dir: "rtl" }),
    expect.objectContaining({ lang: "en", dir: "ltr" }),
  ]));
});

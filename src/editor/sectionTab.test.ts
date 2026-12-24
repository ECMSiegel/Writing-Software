import { afterEach, describe, expect, it } from "vitest";
import type { Editor } from "@tiptap/core";
import { editorSettings, type StoredDocumentSettings } from "../research/documentSettingsDefaults";
import { defaultPageLayout, paperGeometry } from "./formatting";
import { parseInches } from "./indent";
import { pageVars } from "./pageVars";
import { createSectionEditor, type SectionPorts } from "./useSectionEditor";

// Tab in the real section editor, for what a project may have stored: it starts from the indent the page draws.

const editors: Editor[] = [];
afterEach(() => editors.splice(0).forEach((editor) => editor.destroy()));

function open(settings: StoredDocumentSettings | undefined) {
  const content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "First words." }] }] };
  const noop = () => {};
  const ports = {
    onEdit: noop,
    focusModeRef: { current: false }, proseCheckRef: { current: false },
    itemRef: { current: { id: "e", kind: "section", title: "One", content, text: "", updatedAt: "", origin: null } },
    analysisRevisionRef: { current: { entryId: "e", revision: 0 } }, dismissedIssuesRef: { current: new Set<string>() },
    settingsRef: { current: settings }, shortcutsRef: { current: {} }, actionCtxRef: { current: {} }, writerRootRef: { current: null },
    setTableMenuAt: noop, setProseIssues: noop, setProsePage: noop, setProsePending: noop, setProseUnavailable: noop, setTick: noop,
  } as unknown as SectionPorts;
  const editor = createSectionEditor(content, "Writing editor, One", () => ports);
  editors.push(editor);
  editor.commands.setTextSelection(1);
  return editor;
}

/** Gives the key to the editor's handlers in the order the browser would: its own first, then the extensions'. */
function press(editor: Editor, shiftKey = false) {
  const event = { key: "Tab", keyCode: 9, shiftKey, ctrlKey: false, altKey: false, metaKey: false, preventDefault() {}, stopPropagation() {} };
  const handlers = [editor.options.editorProps, ...editor.extensionManager.plugins.map((plugin) => plugin.props)].map((props) => props.handleKeyDown);
  handlers.some((handle) => (handle as ((view: unknown, event: unknown) => boolean | void) | undefined)?.(editor.view, event));
}

const pageIndent = (settings: StoredDocumentSettings | undefined) =>
  parseInches(
    String(
      (pageVars({
        layout: defaultPageLayout, geometry: paperGeometry(defaultPageLayout), defaultFont: "", defaultSize: 12, defaultLine: 1,
        editorLook: editorSettings(settings), shownTopGap: 0, sheets: 1, fitScale: 1, documentSettings: settings,
      } as unknown as Parameters<typeof pageVars>[0]) as Record<string, unknown>)["--document-indent"],
    ),
  );

describe("Tab at the start of a paragraph", () => {
  it.each([
    [undefined, 0.5],
    [{ pageNumbers: false }, 0.5],
    [{ firstLineIndent: false }, 0],
    [{ paragraphLook: "space" }, 0],
    [{ paragraphLook: "space", firstLineIndent: true }, 0],
    [{ paragraphLook: "indent", firstLineIndent: false }, 0.5],
  ] as [StoredDocumentSettings | undefined, number][])("%j: each Tab moves the words half an inch, each Shift+Tab back, down to none", (settings, start) => {
    const editor = open(settings);
    const left = () => {
      const { firstLineIndent, indentLeft } = editor.getAttributes("paragraph");
      return (firstLineIndent == null ? pageIndent(settings) : parseInches(firstLineIndent)) + parseInches(indentLeft);
    };
    const seen = [left()];
    press(editor); seen.push(left());
    // From no indent, the first Tab moves the first line only.
    if (!start) expect(parseInches(editor.getAttributes("paragraph").indentLeft)).toBe(0);
    press(editor); seen.push(left());
    expect(seen).toEqual([start, start + 0.5, start + 1]);
    while (seen.at(-1)! > 0 && seen.length < 10) { press(editor, true); seen.push(left()); }
    expect(seen.slice(3)).toEqual(Array.from({ length: (start + 1) * 2 }, (_, i) => start + 0.5 - i * 0.5));
  });

  it("a screenplay's Tab moves through its styles whatever typeface it prints in; no other project's does", () => {
    for (const [settings, screenplay] of [
      [{ font: "mono" }, true],
      [{ font: "serif", screenFont: "mono" }, true],
      [{ font: "mono", screenFont: "serif" }, false],
      [undefined, false],
    ] as [StoredDocumentSettings | undefined, boolean][]) {
      const editor = open(settings);
      press(editor);
      expect(editor.getAttributes("paragraph").paragraphStyle ?? null, JSON.stringify(settings)).toBe(screenplay ? "scene" : null);
    }
  });
});

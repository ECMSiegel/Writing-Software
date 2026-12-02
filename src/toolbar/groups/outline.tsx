import { useEffect, useState } from "react";
import type { Editor } from "@tiptap/react";
import { ListTree } from "lucide-react";
import { headingsOf } from "../../editor/headings";
import { defineToolbarGroup } from "../core";

function HeadingsList({ editor, done }: { editor: Editor; done: () => void }) {
  const [headings, setHeadings] = useState(() => headingsOf(editor.state.doc));
  useEffect(() => {
    const refresh = () => setHeadings(headingsOf(editor.state.doc));
    editor.on("update", refresh);
    return () => {
      editor.off("update", refresh);
    };
  }, [editor]);
  const go = (pos: number) => {
    const node = editor.state.doc.nodeAt(pos);
    if (!node) return;
    editor.chain().focus().setTextSelection({ from: pos + 1, to: pos + node.nodeSize - 1 }).scrollIntoView().run();
    done();
  };
  return (
    <div className="toolbar-popover-body panel headings-panel" role="group" aria-label="Headings">
      {headings.length === 0 && <span className="toolbar-field-title">No headings yet.</span>}
      {headings.map((heading, index) => (
        <button
          key={`${heading.pos}-${index}`}
          type="button"
          className="row"
          style={{ textAlign: "start" }}
          onClick={() => go(heading.pos)}
        >
          <span className={heading.level === 2 ? "row-label indent" : "row-label"}>{heading.text}</span>
        </button>
      ))}
    </div>
  );
}

defineToolbarGroup({
  id: "outline",
  order: 125,
  overflowRank: 0.1,
  render: (t) => t.panel("outline", "Headings", ListTree, <HeadingsList editor={t.editor} done={() => t.setPanel(null)} />),
});

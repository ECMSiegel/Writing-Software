import type { Editor } from "@tiptap/react";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import type { Mapping } from "@tiptap/pm/transform";
import { closeHistory } from "@tiptap/pm/history";
import type { Node as PMNode } from "@tiptap/pm/model";
import { useEffect, useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import type { AppContext } from "../actions/context";
import { editsHeld } from "../app/saveGate";
import type { ToolbarPanel } from "../toolbar/registry";
import type { FormatBarProps } from "./FormatBar";

type PictureInsertDeps = {
  editorRef: MutableRefObject<Editor | null>;
  actionCtx: AppContext;
  onInsertImage: FormatBarProps["onInsertImage"];
  panel: ToolbarPanel | null;
  setPanel: Dispatch<SetStateAction<ToolbarPanel | null>>;
};

/** The toolbar's picture insert and its alt-text popover: the picked file, the text typed for it, and what Save writes. */
export function usePictureInsert({ editorRef, actionCtx, onInsertImage, panel, setPanel }: PictureInsertDeps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const altInputRef = useRef<HTMLInputElement>(null);
  const imageButtonRef = useRef<HTMLButtonElement>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [altText, setAltText] = useState("");
  const [isInsertingImage, setIsInsertingImage] = useState(false);
  const [editingAlt, setEditingAlt] = useState(false);
  useEffect(() => {
    if (pendingFile || editingAlt) {
      altInputRef.current?.focus({ preventScroll: true });
    }
  }, [pendingFile, editingAlt]);

  // FX-21 (Decision 20): the picture the edit popover describes, pinned when it opens; Save writes there or nowhere.
  const altTarget = useRef<{ editor: Editor; pos: number; node: PMNode } | null>(null);
  // Set while the popover is shown inside More because Insert is folded there; closing More ends the edit.
  const altOpenedMore = useRef(false);
  const endAltEdit = () => {
    altTarget.current = null;
    setEditingAlt(false);
    if (altOpenedMore.current) {
      altOpenedMore.current = false;
      setPanel(null);
    }
  };
  useEffect(() => {
    if (!altOpenedMore.current || panel === "more") return;
    altOpenedMore.current = false;
    altTarget.current = null;
    setEditingAlt(false);
    setAltText("");
  }, [panel]);

  const handleFileChange = (files: File[]) => {
    const file = files[0];
    if (file && (file.type === "image/png" || file.type === "image/jpeg")) {
      setPendingFile(file);
      setAltText("");
    }
  };

  // The picked file being put in: a second Enter does not put it in again, and Cancel calls it off.
  const puttingIn = useRef<File | null>(null);
  const dropPendingFile = () => {
    setIsInsertingImage(false);
    setPendingFile(null);
    setAltText("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleCancelImage = () => {
    endAltEdit();
    puttingIn.current = null;
    dropPendingFile();
    editorRef.current?.chain().focus().run();
  };

  const handleCommitImage = async () => {
    const editor = editorRef.current;
    if (editingAlt && editor) {
      // Checked again just before acting: the pinned picture must still be at its place, unchanged; else nothing is written.
      const target = altTarget.current;
      const node = target?.editor === editor && target.pos <= editor.state.doc.content.size ? editor.state.doc.nodeAt(target.pos) : null;
      if (target && node?.type.name === "image" && node.eq(target.node)) {
        const alt = altText.trim();
        // The alt change is its own undo step, never folded into the typing before it.
        editor.chain().focus().command(({ tr }) => {
          closeHistory(tr);
          tr.setNodeMarkup(target.pos, undefined, { ...node.attrs, alt });
          return true;
        }).run();
      }
      endAltEdit();
      setAltText("");
      return;
    }
    const file = pendingFile;
    if (!file || !editor || puttingIn.current === file) return;
    puttingIn.current = file;
    const customAlt = altText.trim();
    setIsInsertingImage(true);
    const { doc, selection } = editor.state;
    try {
      const res = await onInsertImage?.(file);
      if (puttingIn.current !== file || !res?.assetId) return;
      // Its section was closed meanwhile, or the project takes no change now: the picture has no place to go.
      if (editsHeld() || editor.isDestroyed || !editor.view.dom.isConnected) actionCtx.notify?.("The picture was not inserted.");
      else {
        // Words picked out while the file was being stored are not what the picture was to replace: they stay.
        const now = editor.state;
        if (now.doc !== doc || !now.selection.eq(selection)) editor.commands.setTextSelection(now.selection.to);
        // The writer may be in another section, the other pane or a box by now: the picture goes in here, the keyboard stays there.
        const at = document.activeElement;
        const free = !at || at === document.body || at === editor.view.dom || !!altInputRef.current?.closest(".popover")?.contains(at);
        const stays = editorRef.current !== editor || !free;
        const chain = stays ? editor.chain() : editor.chain().focus();
        let through: Mapping | undefined;
        chain.insertImage({
          assetId: res.assetId, alt: customAlt || res.alt,
          width: res.width, height: res.height,
        }).command(({ tr }) => {
          through = tr.mapping;
          return true;
        }).run();
        // Left selected behind the writer's back, alone or with what is round it, the picture would be written over when
        // they come back and type. A step of its own: in an empty section the line below the picture is there only now.
        if (stays && through) {
          const { tr } = editor.state;
          const [from, to] = [now.selection.from, now.selection.to].map((pos) => tr.doc.resolve(through!.map(pos, -1)));
          editor.view.dispatch(tr.setSelection(TextSelection.between(from, to)));
        }
      }
    } finally {
      if (puttingIn.current === file) dropPendingFile();
    }
  };
  const startAltEdit = (insertFolded: boolean) => {
    const ed = editorRef.current;
    const sel = ed?.state.selection;
    if (!ed || !(sel instanceof NodeSelection) || sel.node.type.name !== "image") return;
    altTarget.current = { editor: ed, pos: sel.from, node: sel.node };
    setAltText(String(sel.node.attrs.alt ?? ""));
    setEditingAlt(true);
    // With Insert folded into More, the popover can only show inside More's panel: open it there.
    if (insertFolded) {
      altOpenedMore.current = true;
      setPanel("more");
    }
  };
  return {
    fileInputRef, altInputRef, imageButtonRef, pendingFile, editingAlt, altText, setAltText, isInsertingImage,
    handleFileChange, handleCancelImage, handleCommitImage, startAltEdit,
  };
}

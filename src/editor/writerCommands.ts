import type { Editor } from "@tiptap/react";
import { useEffect, useRef, type MutableRefObject } from "react";
import { paragraphRange } from "./paragraphTarget";
import { createCommentAnchor } from "./commentAnchors";
import { showDraft } from "../comments/CommentLayer";
import { beginDraft, getCommentView, setCommentView } from "../comments/commentViewStore";
import type { AppContext, WriterCommands } from "../actions/context";
import type { PageLayout } from "./formatting";
import type { Entry } from "../model";

export type WriterCommandDeps = {
  editor: Editor;
  appContext: AppContext;
  layout: PageLayout;
  setLayout: (patch: Partial<PageLayout>) => void;
  focusMode: boolean;
  onLink: (current: string, apply: (url: string) => void) => void;
  callbacksRef: MutableRefObject<{
    onToggleFocusMode?: () => void;
    onToggleProseCheck?: () => void;
    onExtract: (editor: Editor) => void;
  }>;
  itemRef: MutableRefObject<Entry>;
  /** Filled in by FormatBar: opens its alt-text popover for the selected picture. */
  editImageAltRef: MutableRefObject<(() => void) | null>;
  focusToolbarNow: () => void;
};

/** What actions can run in one open writer. Made on every render of the shell. */
export function makeWriterCommands({
  editor, appContext, layout, setLayout, focusMode, onLink, callbacksRef, itemRef, editImageAltRef, focusToolbarNow,
}: WriterCommandDeps): WriterCommands {
  return {
    focusMode: () => callbacksRef.current.onToggleFocusMode?.(),
    focusToolbar: () => focusToolbarNow(),
    keepAsFragment: () => {
      const range = paragraphRange(editor.state);
      if (!range) return;
      if (editor.state.selection.empty) editor.commands.setTextSelection(range);
      callbacksRef.current.onExtract(editor);
    },
    // The same guards as the toolbar's Keep as fragment and Comment on selection buttons.
    canKeepAsFragment: () => itemRef.current.kind === "section" && paragraphRange(editor.state) !== null,
    canComment: () => paragraphRange(editor.state) !== null,
    comment: () => {
      const range = paragraphRange(editor.state);
      const project = appContext.project;
      if (!range || !project) return;
      const { draft } = getCommentView();
      if (draft?.text.trim()) {
        setCommentView(true);
        showDraft();
        const title = draft.entryId !== itemRef.current.id && project.entries.find((e) => e.id === draft.entryId)?.title;
        return appContext.notify(`Finish or cancel the comment you started ${title ? `in ${title} ` : ""}first.`);
      }
      if (editor.state.selection.empty) editor.commands.setTextSelection(range);
      const { from, to } = editor.state.selection;
      const anchor = createCommentAnchor(editor.state.doc, from, to, itemRef.current.contentRevision ?? 0);
      if (!anchor) return appContext.notify("Select words to comment on.");
      setCommentView(true);
      beginDraft({ projectId: project.id, entryId: itemRef.current.id, quote: editor.state.doc.textBetween(from, to, "\n"), anchor });
    },
    link: () =>
      onLink(editor.getAttributes("link").href ?? "", (url) =>
        editor.chain().focus().setLink({ href: url }).run(),
      ),
    zoomStep: (direction) => {
      const steps = [50, 75, 100, 125, 150];
      const next = direction > 0
        ? steps.find((n) => n > layout.zoom)
        : [...steps].reverse().find((n) => n < layout.zoom);
      if (next) setLayout({ zoom: next });
    },
    togglePageView: () => setLayout({ mode: layout.mode === "pages" ? "continuous" : "pages" }),
    editImageAlt: () => editImageAltRef.current?.(),
    isPageView: () => layout.mode === "pages",
    isFocusMode: () => focusMode,
  };
}

/** Hands the app this writer's commands while it has an editor on screen, null when it leaves. */
export function useWriterHandUp(
  editor: Editor | null,
  actionCtxRef: MutableRefObject<AppContext>,
  onWriterCommands?: (commands: WriterCommands | null) => void,
): void {
  // Stable hand-up object: each call reads the latest commands through actionCtxRef.
  const handUp = useRef<WriterCommands>({
    focusMode: () => actionCtxRef.current.writer?.focusMode(),
    focusToolbar: () => actionCtxRef.current.writer?.focusToolbar(),
    keepAsFragment: () => actionCtxRef.current.writer?.keepAsFragment(),
    canKeepAsFragment: () => !!actionCtxRef.current.writer?.canKeepAsFragment(),
    canComment: () => !!actionCtxRef.current.writer?.canComment(),
    link: () => actionCtxRef.current.writer?.link(),
    comment: () => actionCtxRef.current.writer?.comment(),
    zoomStep: (d) => actionCtxRef.current.writer?.zoomStep(d),
    togglePageView: () => actionCtxRef.current.writer?.togglePageView(),
    editImageAlt: () => actionCtxRef.current.writer?.editImageAlt(),
    isPageView: () => actionCtxRef.current.writer?.isPageView() ?? false,
    isFocusMode: () => actionCtxRef.current.writer?.isFocusMode() ?? false,
  });
  useEffect(() => {
    if (!editor) return;
    onWriterCommands?.(handUp.current);
    return () => onWriterCommands?.(null);
  }, [editor, onWriterCommands]);
}

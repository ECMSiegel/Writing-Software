import { flushSync } from "react-dom";
import { useEffect, useRef } from "react";
import type { Editor } from "@tiptap/core";
import { allActions, getAction, runAction } from "../../actions/registry";
import type { AppContext } from "../../actions/context";
import { buildMenuModel, createMenuSender, MENU_REFRESH, observeMenuEditor } from "../../actions/menuModel";
import { capabilities } from "../../web/capabilities";
import { defineOverlay } from "../overlays";
import { onMenuClick, setAppMenu } from "../../native/menu";
import { whileMounted } from "../whileMounted";
import { inTextField } from "../../undo/undoKeys";
import { noteInput } from "../../inputMode";
import { useShortcutOverrides } from "../../shortcuts/store";
import { dialogUp } from "../dialogUp";
import { onFramesChange } from "../ProjectDialogs";
import { RECENT_CHANGED } from "../recent";
import { editsHeld, noteRefusedEdit } from "../saveGate";

function MenuBridge({ ctx }: { ctx: AppContext }) {
  const shortcuts = useShortcutOverrides();
  const currentContext = useRef(ctx);
  currentContext.current = ctx;
  // One sender for the life of the bridge: it skips a model equal to the last one it sent.
  const sender = useRef<ReturnType<typeof createMenuSender> | undefined>(undefined);
  sender.current ??= createMenuSender(setAppMenu);
  const requestRefresh = useRef<() => void>(() => {});
  useEffect(() => {
    let observed: Editor | null = null;
    let detachEditor: (() => void) | undefined;
    let poll: number | undefined;
    let frame: number | null = null;
    const refresh = () => {
      sender.current!(buildMenuModel(allActions(), currentContext.current));
    };
    const scheduleRefresh = () => {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = null;
        refresh();
      });
    };
    requestRefresh.current = scheduleRefresh;
    const attachCurrentEditor = () => {
      const editor = currentContext.current.editor ?? null;
      if (editor === observed) return;
      detachEditor?.();
      observed = editor;
      detachEditor = editor
        ? observeMenuEditor(editor, scheduleRefresh)
        : undefined;
      scheduleRefresh();
    };
    const editorStateChanged = () => {
      attachCurrentEditor();
      scheduleRefresh();
    };

    // The writer registers its editor ref without rendering App. Catch that mount, then follow
    // transactions so native menu state tracks selection and formatting changes.
    let attempts = 0;
    const findEditor = () => {
      attachCurrentEditor();
      if (!observed && currentContext.current.project && attempts++ < 100)
        poll = window.setTimeout(findEditor, 50);
    };
    document.addEventListener("focusin", editorStateChanged);
    document.addEventListener("selectionchange", editorStateChanged);
    document.addEventListener(RECENT_CHANGED, scheduleRefresh);
    // MN-10: a writer's Page view or Focus mode changed (its check mark), however it was changed.
    document.addEventListener(MENU_REFRESH, scheduleRefresh);
    // A dialog greys what does not run behind it, also one that App knows nothing of.
    const stopFrames = onFramesChange(scheduleRefresh);
    findEditor();

    return () => {
      stopFrames();
      document.removeEventListener("focusin", editorStateChanged);
      document.removeEventListener("selectionchange", editorStateChanged);
      document.removeEventListener(RECENT_CHANGED, scheduleRefresh);
      document.removeEventListener(MENU_REFRESH, scheduleRefresh);
      if (poll !== undefined) window.clearTimeout(poll);
      if (frame !== null) cancelAnimationFrame(frame);
      detachEditor?.();
      requestRefresh.current = () => {};
    };
  }, [shortcuts]);
  // Every App render may change what is enabled: rebuild the (cheap) model, but the native menu
  // is only touched when the model really differs.
  useEffect(() => requestRefresh.current());
  useEffect(() => {
    return whileMounted(onMenuClick((id) => {
      // A menu bar command counts as a key, clicked or typed: the page gets no keydown for a Mac accelerator.
      noteInput("key");
      const ctx = currentContext.current;
      if (editsHeld() && (getAction(id)?.changesWriting || id === "system.cut" || id === "system.paste")) {
        noteRefusedEdit();
        return;
      }
      if (id === "edit.undo" || id === "redo") return historyClick(id, ctx);
      // Finish the editor hand-off before WebKit delivers the next keystroke.
      if (id === "view.scrollThroughSections") flushSync(() => runAction(id, ctx));
      else runAction(id, ctx);
      // A menu item that changes what the menu shows (a check mark) is drawn again at once.
      requestRefresh.current();
    }));
  }, []);
  return null;
}

/**
 * Edit > Undo and Redo. WebKit's own history of the page can replay another section's changes, so only a text field
 * asks WebKit to manage its input; behind a dialog nothing is taken back.
 */
export function historyClick(id: "edit.undo" | "redo", ctx: AppContext): void {
  const focus = document.activeElement;
  if (inTextField(focus)) document.execCommand(id === "redo" ? "redo" : "undo");
  else if (dialogUp() || focus?.closest('[role="dialog"]') && !focus.closest(".writing-surface, [data-toolbar-panel]")) return;
  else if (id === "redo") ctx.performRedo();
  else ctx.performUndo();
}

defineOverlay({ id: "menuBridge", render: (ctx) => (capabilities.menuBar() ? <MenuBridge ctx={ctx} /> : null) });

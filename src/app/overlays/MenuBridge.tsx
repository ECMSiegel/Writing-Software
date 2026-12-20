import { flushSync } from "react-dom";
import { useEffect, useRef } from "react";
import type { Editor } from "@tiptap/core";
import { allActions, runAction } from "../../actions/registry";
import type { AppContext } from "../../actions/context";
import { buildMenuModel, createMenuSender, MENU_REFRESH, observeMenuEditor } from "../../actions/menuModel";
import { defineOverlay } from "../overlays";
import { onMenuClick, setAppMenu } from "../../native/menu";
import { useShortcutOverrides } from "../../shortcuts/store";
import { RECENT_CHANGED } from "../recent";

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
    findEditor();

    return () => {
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
    let stop: (() => void) | undefined;
    let cancelled = false;
    void onMenuClick((id) => {
      // AppKit's webview-wide history can replay a different section's DOM edits.
      // Only ordinary form fields should ask WebKit to manage their own input.
      const ctx = currentContext.current;
      const focus = document.activeElement;
      if (id === "edit.undo" || id === "redo") {
        if (focus?.matches("input, textarea") || (focus instanceof HTMLElement && focus.isContentEditable && !focus.closest(".writing-surface"))) {
          document.execCommand(id === "redo" ? "redo" : "undo");
          return;
        }
        if (focus?.closest(".writing-surface") && !ctx.editor?.view.dom.contains(focus)) return;
        if (focus?.closest('[role="dialog"]') && !focus.closest(".writing-surface")) return;
      }
      // Finish the editor hand-off before WebKit delivers the next keystroke.
      if (id === "view.scrollThroughSections") flushSync(() => runAction(id, ctx));
      else runAction(id, ctx);
      // A menu item that changes what the menu shows (a check mark) is drawn again at once.
      requestRefresh.current();
    }).then(
      (unlisten) => {
        if (cancelled) unlisten();
        else stop = unlisten;
      },
    );
    return () => {
      cancelled = true;
      stop?.();
    };
  }, []);
  return null;
}

defineOverlay({ id: "menuBridge", render: (ctx) => <MenuBridge ctx={ctx} /> });

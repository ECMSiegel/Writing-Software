import { useEffect, useRef, useState } from "react";
import { CaseSensitive, ChevronDown, ChevronUp, ArrowLeftRight, Replace, ReplaceAll, WholeWord, X } from "lucide-react";
import type { Editor } from "@tiptap/react";
import { getAction, runAction } from "../actions/registry";
import { getShortcutOverrides, resolveChord } from "../shortcuts/store";
import { composingKey } from "../components/boxKeys";
import { closeFind, findNext, findPrevious, getFind, replaceCurrent, setFind, setReplacement } from "./find";
import "./find.css";

/** The find and replace bar over the open section. It reads the find plugin's state and changes it only through find.ts. */
export function FindBar({ editor }: { editor: Editor }) {
  const [, render] = useState(0);
  const queryRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  const find = getFind(editor);
  useEffect(() => {
    const update = () => render((n) => n + 1);
    editor.on("transaction", update);
    return () => { editor.off("transaction", update); };
  }, [editor]);
  useEffect(() => {
    if (find.open) { queryRef.current?.focus(); queryRef.current?.select(); }
  }, [find.open, find.nonce]);
  useEffect(() => {
    if (find.open && find.replace) replaceRef.current?.focus();
  }, [find.open, find.replace]);
  useEffect(() => {
    if (!find.open) return;
    const closeOn = (event: KeyboardEvent) => {
      event.preventDefault();
      closeFind(editor);
      editor.view.focus();
    };
    const isLost = (target: Element | null) => target === document.body || target === document.documentElement;
    // Focus fell out of an open dialog (a click on its backdrop): that Escape is the dialog's.
    const dialogOwns = (target: Element | null) => isLost(target) && !!document.querySelector('[role="dialog"][aria-modal="true"]');
    // Capture phase, only for this bar's own editor or lost focus: prosemirror-view marks
    // every Escape in the editor as handled (preventDefault) before a bubble listener sees it.
    const onCapture = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
      const target = event.target as Element | null;
      if (!isLost(target) && !(target && editor.view.dom.contains(target))) return;
      if (dialogOwns(target)) return;
      if (target?.closest?.('[role="dialog"], [role="menu"], .find-bar, input, textarea, select')) return;
      closeOn(event);
    };
    // Bubble phase for every other target, after its own Escape handler had its turn.
    const onBubble = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const target = event.target as Element | null;
      if (dialogOwns(target)) return;
      if (target?.closest?.('[role="dialog"], [role="menu"], [role="listbox"], .find-bar, .ProseMirror, input, textarea, select')) return;
      // An unpinned sidebar's own Escape hides it: one press, one thing. The next Escape (focus then
      // sits on its edge button, outside .sidebar) closes the bar.
      if (target?.closest?.(".sidebar-shell.is-overlay .sidebar")) return;
      closeOn(event);
    };
    document.addEventListener("keydown", onCapture, true);
    document.addEventListener("keydown", onBubble);
    return () => {
      document.removeEventListener("keydown", onCapture, true);
      document.removeEventListener("keydown", onBubble);
    };
  }, [editor, find.open]);
  if (!find.open) return null;

  const close = () => { closeFind(editor); editor.view.focus(); };
  const ctx = { editor } as Parameters<typeof runAction>[1];
  const label = (id: string) => getAction(id)?.label ?? "";
  const icon = (id: string, Icon: typeof X, extra: { pressed?: boolean; disabled?: boolean } = {}) => (
    <button type="button" className="toolbar-icon icon-grow" title={label(id)} aria-label={label(id)} aria-pressed={extra.pressed} disabled={extra.disabled}
      onMouseDown={(e) => e.preventDefault()} onClick={() => runAction(id, ctx)}><Icon size={16} aria-hidden="true" /></button>
  );
  const none = find.matches.length === 0;
  const count = find.query === "" ? "" : find.matches.length === 0 ? "No matches" : `${find.current + 1} of ${find.matches.length}`;
  const keys = (event: React.KeyboardEvent) => {
    if (composingKey(event)) return;
    if (event.key === "Escape") { event.preventDefault(); close(); return; }
    const pressed = resolveChord(event.nativeEvent, getShortcutOverrides());
    if (pressed === "edit.findNext") { event.preventDefault(); findNext(editor); }
    else if (pressed === "edit.findPrevious") { event.preventDefault(); findPrevious(editor); }
  };
  return (
    <div className="find-bar stack gap-0" role="search" aria-label="Find in this section" onKeyDown={keys}>
      <div className="bar bar-compact bar-main work-column">
        <input
          ref={queryRef}
          type="text"
          className="toolbar-input find-input"
          aria-label="Find"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder="Find"
          value={find.query}
          onChange={(e) => setFind(editor, { query: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !composingKey(e)) { e.preventDefault(); if (e.shiftKey) findPrevious(editor); else findNext(editor); }
          }}
        />
        <span className="find-count" role="status" aria-live="polite">{count}</span>
        {icon("edit.findMatchCase", CaseSensitive, { pressed: find.caseSensitive })}
        {icon("edit.findWholeWord", WholeWord, { pressed: find.wholeWord })}
        {icon("edit.findPrevious", ChevronUp, { disabled: none })}
        {icon("edit.findNext", ChevronDown, { disabled: none })}
        {icon("edit.findShowReplace", ArrowLeftRight, { pressed: find.replace })}
        {icon("edit.findClose", X)}
      </div>
      {find.replace && (
        <div className="bar bar-compact bar-main work-column">
          <input
            ref={replaceRef}
            type="text"
            className="toolbar-input find-input"
            aria-label="Replace with"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="Replace with"
            value={find.replacement}
            onChange={(e) => setReplacement(editor, e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !composingKey(e)) { e.preventDefault(); replaceCurrent(editor, find.replacement); } }}
          />
          {icon("edit.replaceOne", Replace, { disabled: none })}
          {icon("edit.replaceAll", ReplaceAll, { disabled: none })}
        </div>
      )}
    </div>
  );
}

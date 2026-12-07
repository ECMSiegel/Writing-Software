import { useEffect, useRef, useState } from "react";
import { CaseSensitive, ChevronDown, ChevronUp, ArrowLeftRight, Replace, ReplaceAll, WholeWord, X } from "lucide-react";
import type { Editor } from "@tiptap/react";
import { getAction, runAction } from "../actions/registry";
import { getShortcutOverrides, resolveChord } from "../shortcuts/store";
import { clearReplaceAllPending, closeFind, findNext, findPrevious, getFind, replaceCurrent, setFind, setReplacement } from "./find";
import "./find.css";

/** The find and replace bar over the open section. It reads the find plugin's state and changes it only through find.ts. */
export function FindBar({ editor }: { editor: Editor }) {
  const [, render] = useState(0);
  const queryRef = useRef<HTMLInputElement>(null);
  const find = getFind(editor);
  useEffect(() => {
    const update = () => render((n) => n + 1);
    editor.on("transaction", update);
    return () => { editor.off("transaction", update); };
  }, [editor]);
  useEffect(() => {
    if (find.open) { queryRef.current?.focus(); queryRef.current?.select(); }
  }, [find.open, find.nonce]);
  if (!find.open) return null;

  const close = () => { closeFind(editor); editor.view.focus(); };
  const ctx = { editor } as Parameters<typeof runAction>[1];
  const label = (id: string) => getAction(id)?.label ?? "";
  const icon = (id: string, Icon: typeof X, extra: { pressed?: boolean; disabled?: boolean } = {}) => (
    <button type="button" className="toolbar-icon icon-grow" title={label(id)} aria-label={label(id)} aria-pressed={extra.pressed} disabled={extra.disabled}
      onClick={() => runAction(id, ctx)}><Icon size={16} aria-hidden="true" /></button>
  );
  const none = find.matches.length === 0;
  const count = find.query === "" ? "" : find.matches.length === 0 ? "No matches" : `${find.current + 1} of ${find.matches.length}`;
  const keys = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") { event.preventDefault(); close(); return; }
    const pressed = resolveChord(event.nativeEvent, getShortcutOverrides());
    if (pressed === "edit.findNext") { event.preventDefault(); findNext(editor); }
    else if (pressed === "edit.findPrevious") { event.preventDefault(); findPrevious(editor); }
  };
  return (
    <div className="find-bar stack gap-0" role="search" aria-label="Find in this section" onKeyDown={keys}>
      <div className="bar bar-compact bar-main">
        <input
          ref={queryRef}
          type="text"
          className="toolbar-input find-input"
          aria-label="Find"
          placeholder="Find"
          value={find.query}
          onChange={(e) => { clearReplaceAllPending(); setFind(editor, { query: e.target.value }); }}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); if (e.shiftKey) findPrevious(editor); else findNext(editor); }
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
        <div className="bar bar-compact bar-main">
          <input
            type="text"
            className="toolbar-input find-input"
            aria-label="Replace with"
            placeholder="Replace with"
            value={find.replacement}
            onChange={(e) => { clearReplaceAllPending(); setReplacement(editor, e.target.value); }}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); replaceCurrent(editor, find.replacement); } }}
          />
          {icon("edit.replaceOne", Replace, { disabled: none })}
          {icon("edit.replaceAll", ReplaceAll, { disabled: none })}
        </div>
      )}
    </div>
  );
}

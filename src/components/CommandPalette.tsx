import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { animatesNow } from "../inputMode";
import { spacePx, usePresence } from "../motion";
import { foldWords, matchTier } from "../search/match";
import "./command-palette.css";
import { watchScrollFade } from "./scrollFade";
import { inTextField } from "../undo/undoKeys";
import type { PaletteOrigin } from "../actions/core";

// Shape follows the command palette pattern (search combobox driving a
// grouped listbox, active option named by aria-activedescendant) seen in the
// BoardUI catalogue's command-palette component (MIT), read for behaviour
// ideas only; no code, Tailwind or React Aria was copied or installed.

export type PaletteCommand = {
  id: string;
  label: string;
  group: string;
  /** Right-aligned chord text, already formatted by the caller (formatChord). */
  hint?: string;
  /** Everyday words that also find it ("margin"); see src/search/words.ts. */
  words?: string[];
  run: (origin: PaletteOrigin) => void;
};

export type CommandPaletteProps = {
  open: boolean;
  commands: PaletteCommand[];
  onClose: () => void;
};

/**
 * A command is listed when every typed word starts a word of its label, group or words (matchTier). A go-to
 * row is named by the writer, whose language may glue words together ("Ch03", a Chinese title, the Hebrew
 * "the"), so there each typed word may stand anywhere inside a word of the title. `typed` is the search's words.
 */
function listed(c: PaletteCommand, query: string, typed: string[]): boolean {
  if (!c.id.startsWith("entry:") || !typed.length) return matchTier(query, [c.label, c.group, ...(c.words ?? [])]) > 0;
  const title = foldWords(c.label.replace(/^Go to /, ""));
  const around = foldWords("Go to " + c.group);
  return typed.every((word) => title.some((name) => name.includes(word)) || around.some((name) => name.startsWith(word)));
}

/** Groups keep first-seen order; an empty search lists every command. */
export function groupCommands(commands: PaletteCommand[], query: string): { group: string; items: PaletteCommand[] }[] {
  const groups: { group: string; items: PaletteCommand[] }[] = [];
  const typed = [...new Set(foldWords(query))];
  for (const c of commands) {
    if (!listed(c, query, typed)) continue;
    let g = groups.find((x) => x.group === c.group);
    if (!g) groups.push((g = { group: c.group, items: [] }));
    g.items.push(c);
  }
  return groups;
}

export function CommandPalette({ open, commands, onClose }: CommandPaletteProps) {
  const uid = useId();
  const listId = `${uid}-list`;
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const caret = useRef<Range | null>(null);

  // The palette arrives 180 ms `out` and leaves 120 ms `in`, opacity and transform, 8 px up; the
  // answer is asked for each opening and closing (a pointer works it, a key and Reduce Motion
  // do not). The centring is `translate` in the CSS, so the animation's transform never meets it.
  const { mounted, closing } = usePresence(
    open,
    root,
    () => ({ opacity: 0, transform: `translateY(${-spacePx(2)}px)` }),
    { showSpeed: "base", showEasing: "out", hideSpeed: "fast", hideEasing: "in", animate: animatesNow },
  );

  const groups = useMemo(() => groupCommands(commands, query), [commands, query]);
  const flat = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const optionId = (i: number) => `${uid}-opt-${i}`;
  const activeIndex = flat.length ? Math.min(active, flat.length - 1) : -1;

  // Open: remember what had focus (before moving it), reset, and focus the field. The element
  // is in the same render as `open`, so the caret lands in the box in this layout pass.
  useLayoutEffect(() => {
    if (!open) return;
    const prev = document.activeElement;
    opener.current = prev instanceof HTMLElement && prev !== document.body ? prev : null;
    // Focusing the field drops the editor's selection; keep it to put the caret back.
    const sel = window.getSelection();
    caret.current = sel && sel.rangeCount && opener.current?.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
    setQuery("");
    setActive(0);
    input.current?.focus();
  }, [open]);

  // Close: focus goes back once (Enter/Escape already did it) and stays put while the leave fades.
  useEffect(() => {
    if (open) return;
    restoreFocus();
  }, [open]);

  useEffect(() => {
    if (activeIndex < 0) return;
    // The first row goes back to the very top, its group heading included ("nearest" would stop at the row itself).
    if (activeIndex === 0 && list.current) { list.current.scrollTop = 0; return; }
    document.getElementById(optionId(activeIndex))?.scrollIntoView?.({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex, uid]);

  function restoreFocus() {
    const el = opener.current;
    opener.current = null;
    // If focus already moved on (a dialog opened, or the user clicked elsewhere), leave it there.
    const now = document.activeElement;
    const moved = now && now !== document.body && !root.current?.contains(now);
    const range = caret.current;
    caret.current = null;
    if (el && el.isConnected && !moved) {
      // preventScroll: macOS WebKit scrolled the editor to its top when it was focused again (FP44).
      el.focus({ preventScroll: true });
      if (range && range.startContainer.isConnected) {
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
    }
  }

  // A press outside the panel closes it (the press itself still lands where it was aimed).
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (e.target instanceof Node && !root.current?.contains(e.target)) finish();
    };
    window.addEventListener("pointerdown", onDown, true);
    return () => window.removeEventListener("pointerdown", onDown, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Focus first, then close, then run: a command that moves focus itself wins.
  function finish(command?: PaletteCommand) {
    const el = opener.current;
    const origin: PaletteOrigin = { openedFromTextField: inTextField(el), openerConnected: !el || el.isConnected };
    restoreFocus();
    onClose();
    command?.run(origin);
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(); }
    else if (e.key === "Tab") e.preventDefault(); // the field is the only stop; options are reached by arrows
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!flat.length) return;
      setActive((activeIndex + (e.key === "ArrowDown" ? 1 : -1) + flat.length) % flat.length);
    } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (activeIndex >= 0) finish(flat[activeIndex]);
    }
  }

  // The list exists only while the palette is mounted.
  useEffect(() => (mounted && list.current ? watchScrollFade(list.current) : undefined), [mounted]);
  if (!mounted) return null;

  let index = -1;
  return (
    <div
      ref={root}
      className="command-palette"
      role="dialog"
      aria-label="Command palette"
      inert={closing || undefined}
      aria-hidden={closing || undefined}
      onKeyDown={onKeyDown}
    >
      <input
        ref={input}
        className="command-palette-input bar"
        type="text"
        role="combobox"
        aria-label="Search commands"
        aria-expanded="true"
        aria-controls={listId}
        aria-activedescendant={activeIndex >= 0 ? optionId(activeIndex) : undefined}
        aria-autocomplete="list"
        autoComplete="off"
        spellCheck={false}
        placeholder="Type a command"
        value={query}
        onChange={(e) => { setQuery(e.target.value); setActive(0); }}
      />
      <div ref={list} id={listId} className="command-palette-list menu" role="listbox" aria-label="Commands">
        {groups.map((g, gi) => (
          <div key={g.group} role="group" aria-labelledby={`${uid}-g-${gi}`} className="command-palette-group">
            <div id={`${uid}-g-${gi}`} className="command-palette-heading">{g.group}</div>
            {g.items.map((c) => {
              const i = ++index;
              return (
                <div
                  key={c.id}
                  id={optionId(i)}
                  role="option"
                  aria-selected={i === activeIndex}
                  className={`command-palette-option row${i === activeIndex ? " is-highlighted" : ""} emph-row`}
                  onMouseMove={() => { if (i !== activeIndex) setActive(i); }}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => finish(c)}
                >
                  <span className="command-palette-label row-label emph-label">{c.label}</span>
                  {c.hint ? <span className="command-palette-hint row-trail">{c.hint}</span> : null}
                </div>
              );
            })}
          </div>
        ))}
        {!flat.length ? <div className="command-palette-empty" role="status">No matching commands</div> : null}
      </div>
    </div>
  );
}

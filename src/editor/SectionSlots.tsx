import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type Dispatch, type RefObject, type SetStateAction } from "react";
import type { Editor } from "@tiptap/react";
import type { Entry } from "../model";
import { SectionBody, type SectionBodyProps } from "./SectionBody";
import { addBody, dropBody, setBody, type BodyMap } from "./bodyRegistry";
import { SectionPlaceholder } from "./SectionPlaceholder";
import { useSectionWindow } from "./useSectionWindow";
import type { ScrollAnchor } from "./scrollAnchor";

/** The three writes that change one section or its notes, bound to one mount (SC-7 makes them). */
export type SectionWrite = Pick<SectionBodyProps, "onEdit" | "onFootnoteTextChange" | "onFootnoteDelete">;
/** One attachment of one section's body: its writes and lifecycle signals, valid while `isLive()`. */
export type SectionBinding = {
  mount: number;
  write: SectionWrite;
  onEditorReady: (editor: Editor | null) => void;
  onPageStatus: (status: { current: number; total: number }) => void;
  revoke: () => void;
  isLive: () => boolean;
  onFocus: () => void;
};
/** The mode's input to one pane's shell (SC-6); absent means one body, exactly as W0-S. */
export type ScrollProps = {
  entries: Entry[];
  caretId: string;
  viewId: string;
  onCaret: (id: string) => void;
  onViewSection: (id: string, progress: number, page: { current: number; total: number }) => void;
  bindSection: (entry: Entry) => SectionBinding;
  /** SC-8: ids kept live besides the caret's (a reveal in progress, SC-23); empty until then. */
  keep: ReadonlySet<string>;
  /** SC-8: called after each change of the live set with its ids, in order. */
  onLive: (ids: string[]) => void;
  /** SC-23: the pane's scroller, handed up while the sections are drawn (null when they go). */
  onScroller: (api: ScrollerApi | null) => void;
  /** SC-9: the pane keeper of section editors out of view (the body parks on leaving, resumes on return); absent off the mode. */
  history?: import("./sectionHistory").SectionHistoryPort;
};
/** The pane's scroller in the mode (SC-23 makes `scrollToTop`, its only scroll besides SC-8's correction; SC-12 adds
 *  `scrollBy` for an arrow's caret, and an arrow's reveal does not pin its section). */
export type ScrollerApi = {
  scrollToTop(id: string, pin?: boolean): void;
  scrollBy(delta: number): void;
  /** SC-12: makes a section live before it returns (its editor registered), for an arrow crossing into it. */
  mount(id: string): void;
  anchor(): ScrollAnchor | null;
  restoreAnchor(anchor: ScrollAnchor): void;
  /** SC-10b: the sections drawn in the view now, each with its top against the view's top and whether its text reaches into it. */
  inView(): (ScrollAnchor & { text: boolean })[];
};

/** What every body shares; each slot adds its own entry, label, paper, writes and hand-ups. */
export type SlotBase = Omit<
  SectionBodyProps,
  "item" | "editorLabel" | "paperRef" | "onEdit" | "onFootnoteTextChange" | "onFootnoteDelete" | "onEditorReady"
  | "onEditor" | "onSheets" | "onOverlongFootnote"
>;
type SlotsProps = {
  scroll: ScrollProps;
  /** The pane's scroller (`.writer-scroll`): the window measures and anchors against it. */
  scroller: RefObject<HTMLDivElement | null>;
  base: SlotBase;
  setBodies: Dispatch<SetStateAction<BodyMap>>;
  isActive: (id: string) => boolean;
  /** Focus or a pointer press inside a slot: the shell makes it the active body before any key runs. */
  onSlot: (id: string, binding: SectionBinding | null) => void;
};

/**
 * In the mode: one `.section-slot` per section, in order (SD3: the gap is the stack's). Sections near the view hold
 * their own body; the rest a place-holder at the section's measured height (SC-8, `useSectionWindow`).
 */
export function SectionSlots({ scroll, scroller, ...rest }: SlotsProps) {
  const { live, heightOf, slotRef, noteEditor, scrollToTop, scrollBy, mountNow, captureAnchor, restoreAnchor, inView } = useSectionWindow({
    entries: scroll.entries, caretId: scroll.caretId, keep: scroll.keep, onLive: scroll.onLive, scroller,
    layout: rest.base.layout, geometry: rest.base.geometry, fitScale: rest.base.fitScale, paperStyle: rest.base.paperStyle,
  });
  const onScroller = scroll.onScroller;
  useEffect(() => {
    onScroller({ scrollToTop, scrollBy, mount: mountNow, anchor: captureAnchor, restoreAnchor, inView });
    return () => onScroller(null);
  }, [onScroller, scrollToTop, scrollBy, mountNow, captureAnchor, restoreAnchor, inView]);
  return (
    <div className="section-scroll stack gap-6">
      {scroll.entries.map((entry, index) => (
        <SectionSlot key={entry.id} entry={entry} first={index === 0} scroll={scroll} scroller={scroller} {...rest}
          live={live.has(entry.id)} height={heightOf(entry)} slotRef={slotRef(entry.id)} noteEditor={noteEditor} />
      ))}
    </div>
  );
}

type SlotOwn = {
  entry: Entry;
  first: boolean;
  live: boolean;
  height: number;
  slotRef: (el: HTMLDivElement | null) => void;
  noteEditor: (id: string, editor: Editor | null) => void;
};
function SectionSlot({ entry, first, scroll, base, setBodies, isActive, onSlot, live, height, slotRef, noteEditor }: SlotsProps & SlotOwn) {
  const id = entry.id;
  const bindRef = useRef(scroll.bindSection);
  bindRef.current = scroll.bindSection;
  const entryRef = useRef(entry);
  entryRef.current = entry;
  const paperRef = useRef<HTMLDivElement>(null);
  const [binding, setBinding] = useState<SectionBinding | null>(null);
  const [counted, setCounted] = useState<number | null>(null);
  // Bound in committed setup, before the body (and so its editor) exists; each run is its own attachment, and its
  // cleanup touches only that attachment (an effect replay or a late cleanup cannot reach a successor).
  // A place-holder is never bound (SC-8): leaving the live set runs this cleanup, and the body unmounts.
  useLayoutEffect(() => {
    if (!live) return;
    const own = bindRef.current(entryRef.current);
    setBodies((map) => addBody(map, id, own.mount));
    setBinding(own);
    return () => {
      own.revoke();
      setBodies((map) => dropBody(map, id, own.mount));
      setBinding((now) => (now === own ? null : now));
    };
  }, [id, setBodies, live]);
  // Hand-ups fixed to this attachment: none looks up a successor through a shared ref.
  const hands = useMemo(() => binding && {
    onEditor: (editor: Editor | null) => {
      noteEditor(id, editor);
      setBodies((map) => setBody(map, id, { mount: binding.mount, editor }));
    },
    onSheets: (sheets: number) => setBodies((map) => setBody(map, id, { mount: binding.mount, sheets })),
    onOverlong: (overlong: boolean) => setBodies((map) => setBody(map, id, { mount: binding.mount, overlong })),
    onCounted: () => setCounted(binding.mount),
  }, [binding, id, setBodies, noteEditor]);
  // Prose check reports only from the active body (SD6): every body gets setters that pass through only then.
  const prose = useMemo(() => {
    const only = <T,>(set: Dispatch<SetStateAction<T>>) => (value: SetStateAction<T>) => { if (isActive(id)) set(value); };
    return { ...base.prose, setIssues: only(base.prose.setIssues), setPending: only(base.prose.setPending),
      setUnavailable: only(base.prose.setUnavailable), setPage: only(base.prose.setPage) };
  }, [base.prose, id, isActive]);
  const active = isActive(id);
  // SC-14: Focus mode brightens the configured unit in the caret's body only; every other body is dimmed whole by
  // its slot (`data-dimmed`), so no text is dimmed twice.
  const dimmed = base.focusMode && !active;
  // A body taking a place-holder's place keeps that height until it has counted its pages (SC-23, SC-10c): bodies
  // mounted together attach their text one after another, and a layout read in between drew the later ones empty, so
  // the browser clamped the scroll position near the end; and in Page view a body is drawn one sheet tall until its
  // count, frames later, which moved the text below it. The count's commit releases it, with the body's own height in
  // it. In continuous view a body has its height at once: it is released in its mount commit, before it is painted.
  const hold = !!(live && binding && hands) && counted !== binding.mount;
  useLayoutEffect(() => {
    if (hold && binding && base.layout.mode !== "pages") setCounted(binding.mount);
  }, [hold, binding, base.layout.mode]);
  return (
    <div className={hold ? "section-slot measured-block" : "section-slot"} data-entry={id} ref={slotRef} data-dimmed={dimmed ? "" : undefined}
      style={hold ? ({ "--measured-height": `${Math.max(0, height)}px` } as CSSProperties) : undefined}
      // A place-holder has no body: a press on it leaves the active body as it is.
      onFocusCapture={() => { if (binding) onSlot(id, binding); }}
      onPointerDownCapture={() => { if (binding) onSlot(id, binding); }}>
      {live && binding && hands ? (
        <SectionBody
          key={binding.mount}
          {...base}
          item={entry}
          editorLabel={`Writing editor, ${entry.title || "Untitled section"}`}
          paperRef={paperRef}
          // SD4: in continuous view the top gap is above the first section only; its handle is the first body's.
          paperStyle={first || base.layout.mode === "pages" ? base.paperStyle : ({ ...base.paperStyle, "--page-top-gap": "0px" } as CSSProperties)}
          ruler={{ ...base.ruler, shown: first && base.ruler.shown && !dimmed, sideShown: base.ruler.sideShown && !dimmed }}
          focusMode={base.focusMode && active}
          proseCheck={active && base.proseCheck}
          prose={prose}
          onPageCountChange={active ? base.onPageCountChange : undefined}
          onEdit={binding.write.onEdit}
          onFootnoteTextChange={binding.write.onFootnoteTextChange}
          onFootnoteDelete={binding.write.onFootnoteDelete}
          onEditorReady={binding.onEditorReady}
          onEditor={hands.onEditor}
          onSheets={hands.onSheets}
          onOverlongFootnote={hands.onOverlong}
          onCounted={hands.onCounted}
        />
      ) : (
        <SectionPlaceholder height={height} />
      )}
    </div>
  );
}

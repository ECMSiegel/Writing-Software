import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import type { Editor } from "@tiptap/react";
import { NodeSelection } from "@tiptap/pm/state";
import type { ScrollAnchor } from "../editor/scrollAnchor";
import type { Entry, Project } from "../model";
import type { Split } from "../split";
import type { ScrollerApi, ScrollProps, SectionBinding } from "../editor/WriterShell";
import { createReveal, type RevealCaret } from "../editor/reveal";
import { caretIntoView, crossInto } from "../editor/sectionCrossing";
import { caretLine, drawnIn, focusMounted, followCaret, placeCaret, recordPlace, visibleLine } from "../editor/restorePlace";
import { applyArrival } from "../editor/arrival";
import { capturePlace, placeMemory, type Place } from "../editor/placeMemory";
import { scrollSections, scrollState, scrollWanted, type ScrollState } from "./sectionScroll";
import { keyboardMoved } from "./useDocumentSetup";
import { bindSection, createMounts, type MountToken } from "./mountRegistry";
import type { WriterBridge } from "./writerBridge";
import { createSectionHistoryKeeper, evictionsFor, showsContent, type SectionHistoryKeeper, type SectionHistoryPort, type SectionKey } from "../editor/sectionHistory";

type PageStatus = { current: number; total: number };

/** What App hands the mode (SC-7): its values, its write path and its setters. App only wires this hook. */
export type SectionScrollInput = {
  project: Project | null;
  item: Entry | undefined;
  settingsOpen: boolean;
  writing: boolean;
  preview: boolean;
  split: Split | null;
  splitOn: boolean;
  editorEpoch: number;
  bridge: WriterBridge;
  registerEditor: (id: string, editor: Editor | null, token?: MountToken) => void;
  /** App's registered editor of each shown section (T1078: the one a switch of the setting reads and hands on). */
  editors: MutableRefObject<Record<string, Editor | null>>;
  setActive: (id: string) => void;
  setPageStatus: Dispatch<SetStateAction<Record<string, PageStatus>>>;
  /** SC-9: App's hold on the open project's keeper, set here; App's `mutate` and `remountEditors` call it. */
  kept: MutableRefObject<KeptHistory | null>;
};

/** The section to show after a structural edit. A view request leaves the caret alone. */
type StructurePlace = "view" | "start" | "keep";
type StructureRequest = { projectId: string; id: string; place: StructurePlace };

/** SC-9: what App tells the open project's keeper. Each does nothing while no section editor has been kept. */
export type KeptHistory = {
  /** A change not made in an editor (`mutate` without an edit): the sections it changed or removed lose their kept editor. */
  changed(before: Project, after: Project): void;
  /** An editor's own edit of a section: any kept editor of that section is out of date (only a body off the mode edits one). */
  edited(entryId: string): void;
  /** Every editor remounted under `epoch`: kept editors whose document is still the saved one move to it, the rest go. */
  remounted(epoch: number): void;
  /** The whole project restored: every kept editor goes. */
  restored(): void;
};

/**
 * The mode's state for App's values: SC-5's table with the one entry pane counted, and "on" only when the caret's
 * section is one of the scrolled sections (a section left out of the project's order has no slot, so the ordinary
 * writer shows it).
 */
export function paneScrollState(input: {
  project: Project | null;
  item: Entry | undefined;
  writing: boolean;
  preview: boolean;
  split: Split | null;
  splitOn: boolean;
}, sections: Entry[]): ScrollState {
  const { project, item, split, splitOn } = input;
  const writingPanes = splitOn && split ? split.panes.filter((pane) => pane.kind === "entry").length : item ? 1 : 0;
  const state = scrollState({
    wanted: scrollWanted(project),
    writing: input.writing && !!item,
    preview: input.preview,
    writingPanes,
    activeKind: item?.kind,
  });
  return state === "on" && !sections.some((e) => e.id === item?.id) ? "inactive" : state;
}

/** Runs a jump's action (it selects a passage) and keeps that passage visible in the same turn as its section reveal.
 *  The editor's own scroll to it is taken back and made by the window's own `scrollBy` (SC-12), so the window's
 *  anchor, and SC-23b's hold while the view is still moving, keep the passage where it lands. */
function showJumpSelection(editor: Editor, run: () => void, scrollBy: ((delta: number) => void) | undefined): void {
  const { view } = editor;
  const scroller = view.dom.closest<HTMLElement>(".writer-scroll");
  const before = scroller?.scrollTop ?? 0;
  run();
  if (!scroller || !scrollBy) return;
  if (scroller.scrollTop !== before) scroller.scrollTop = before;
  const selection = view.state.selection;
  const node = selection instanceof NodeSelection ? view.nodeDOM(selection.from) : null;
  const rect = node instanceof Element ? node.getBoundingClientRect() : view.coordsAtPos(selection.from);
  const bounds = scroller.getBoundingClientRect();
  if (rect.top < bounds.top) scrollBy(rect.top - bounds.top - 5);
  // Leave room for the Find bar to appear above the scroller in the next commit.
  else if (rect.bottom > bounds.bottom - bounds.height * 0.1) scrollBy(rect.bottom - (bounds.top + bounds.height / 2));
}

/** SC-13: what a deletion does to the caret's section and the viewed one; null outside the mode. */
export type RemovalPlan = { caret: string; view: string; caretRemoved: boolean; viewRemoved: boolean; nextCaret: string | null; nextView: string | null } | null;

/** A5: the mode as it was left: the section whose line was being read, the caret's, and their places then. */
type Left = {
  viewId: string; caretId: string; places: [string, Place][];
  /** The two sections' places as the first key, press or wheel in the panes found them. */
  met?: Map<string, Omit<Place, "content">>;
};

/** T1078: where the caret was when the setting switched the mode on or off, read from the editor that was drawn. */
type Carry = { projectId: string; id: string; from: number; to: number; focus: boolean; previousHost: HTMLElement; lineOffset?: number };
/** Gives `editor` the carried selection (clamped to its document) and, if the old editor had it, the focus: now, or when Document setup closes. */
function applyCarry(editor: Editor, c: Carry) {
  const size = editor.state.doc.content.size;
  editor.commands.setTextSelection({ from: Math.min(c.from, size), to: Math.min(c.to, size) });
  keyboardMoved(c.previousHost, editor.view.dom);
  if (c.focus) focusMounted(editor);
}

export function showPassage(editor: Editor, range: { from: number; to: number }) {
  editor.commands.setTextSelection(range);
  focusMounted(editor);
  // The footer reports the page at the middle of the scroller.
  followCaret(editor, { lineOffset: 0.5 });
}

/**
 * "Scroll through sections" in the one writing pane (SC-7): the state, and when it is "on" the shell's `scroll`
 * props, whose `bindSection` opens one mount per attachment of a section body and binds that section's writes,
 * editor registration, page status and focus to it. One set of mounts per open project, all revoked when it closes.
 */
export function useSectionScroll(input: SectionScrollInput) {
  const { project, item, editorEpoch, bridge, registerEditor, setPageStatus, kept } = input;
  // SC-15: App's caret setter (beside a PDF it also moves the split's pane) is new each render; the hook's stays the same,
  // since the reveal and the entering effect below depend on it.
  const setActiveNow = useRef(input.setActive);
  setActiveNow.current = input.setActive;
  const setActive = useCallback((id: string) => setActiveNow.current(id), []);
  const projectId = project?.id ?? "";
  const sections = useMemo(() => (project ? scrollSections(project) : []), [project]);
  const state = paneScrollState(input, sections);
  // One registry per open project, keyed on its id alone; the epoch is read live through the bridge's ref.
  const mounts = useMemo(() => createMounts(() => bridge.editorEpochRef.current), [projectId]);
  useEffect(() => () => mounts.revokeAll(), [mounts]);
  // SC-9: one keeper per open project, made only when the first section editor is kept (never off the mode); every kept
  // editor is destroyed when the project closes or another opens. The pane's port is bound to the epoch it was drawn under.
  const box = useMemo(() => ({ projectId, keeper: null as SectionHistoryKeeper | null, closed: false }), [projectId]);
  useEffect(() => {
    box.closed = false; // re-armed after StrictMode's replayed cleanup
    return () => {
      box.closed = true;
      box.keeper?.dispose();
      box.keeper = null;
    };
  }, [box]);
  const history = useMemo<SectionHistoryPort>(() => {
    const key = (entryId: string) => ({ projectId: box.projectId, entryId, epoch: editorEpoch });
    // The section as the open project holds it now (App's one copy, which every write reaches in the same call).
    const open = bridge.current;
    const saved = (k: SectionKey) =>
      (open.current?.id === k.projectId ? open.current.entries.find((e) => e.id === k.entryId)?.content : undefined) ?? null;
    const keeper = () => (box.closed ? null : (box.keeper ??= createSectionHistoryKeeper(() => bridge.editorEpochRef.current, saved)));
    return {
      resume: (entryId, content) => box.keeper?.resume(key(entryId), content) ?? null,
      lend: (entryId, editor) => keeper()?.lend(key(entryId), editor),
      park: (entryId, editor) => {
        const k = keeper();
        if (k) return k.handBack(key(entryId), editor) === null;
        editor.destroy(); // the project has closed
        return false;
      },
    };
  }, [box, editorEpoch, bridge.editorEpochRef, bridge.current]);
  const savedDoc = (entryId: string, editor: Editor) => {
    const entry = bridge.current.current?.entries.find((e) => e.id === entryId);
    return !!entry && bridge.current.current?.id === box.projectId && showsContent(editor, entry.content);
  };
  kept.current = {
    changed: (before, after) => {
      if (!box.keeper || before.id !== box.projectId) return;
      for (const id of evictionsFor(before, after)) box.keeper.outsideChange(before.id, id);
    },
    edited: (entryId) => box.keeper?.forget({ projectId: box.projectId, entryId }),
    remounted: (epoch) => box.keeper?.rekey(box.projectId, epoch, savedDoc),
    restored: () => box.keeper?.forgetAll(),
  };
  // The latest binding of each section, so the pane's page status reaches the caret section's live mount.
  const bindings = useRef(new Map<string, SectionBinding>());
  // SC-11: the viewed section and its page (they change per section or page). The progress through it is never App
  // state: useWriteProgress paints it on the sidebar line (T1059 ruling 1).
  const [view, setView] = useState<{ projectId: string; id: string; page: PageStatus } | null>(null);
  const onViewSection = useCallback((id: string, _progress: number, page: PageStatus) => {
    setView((prev) => prev?.projectId === projectId && prev.id === id &&
      prev.page.current === page.current && prev.page.total === page.total
      ? prev : { projectId, id, page });
  }, [projectId]);
  const caretId = item?.id ?? "";
  const { settingsOpen } = input;
  // A mode switch replaces the editor behind Settings. The dialog cannot
  // restore its old DOM range, so focus the editor holding the carried selection.
  const settingsMode = useRef<ScrollState | null>(null);
  useLayoutEffect(() => {
    if (settingsOpen) {
      settingsMode.current ??= state;
      return;
    }
    const previous = settingsMode.current;
    settingsMode.current = null;
    const editor = input.editors.current[caretId];
    if (previous && previous !== state && editor && !editor.isDestroyed && editor.view.dom.isConnected) {
      editor.view.focus();
      followCaret(editor);
    }
  }, [settingsOpen, state, caretId, input.editors]);

  const shownView = state === "on" && view?.projectId === projectId && sections.some((e) => e.id === view.id) ? view : null;
  const viewId = shownView?.id ?? caretId;
  const viewPage = shownView?.page ?? { current: 1, total: 1 };
  const caret = useRef(caretId);
  caret.current = caretId;
  // SC-8: the ids kept live besides the caret's (SC-23's reveal fills it), and the shell's last live set.
  const [keep, setKeep] = useState<ReadonlySet<string>>(() => new Set());
  const keepNow = useRef(keep);
  keepNow.current = keep;
  const live = useRef<string[]>([]);
  const onLive = useCallback((ids: string[]) => { live.current = ids; }, []);
  const liveIds = useCallback(() => live.current, []);
  // SC-23: bring a named section into view. Its lookups read the latest values; each body's editor and the pane's
  // scroller are registration signals that retry a waiting request.
  const now = useRef({ projectId, sections, state });
  now.current = { projectId, sections, state };
  const epochRef = bridge.editorEpochRef;
  const scroller = useRef<ScrollerApi | null>(null);
  const pendingAnchor = useRef<{ projectId: string; anchor: ScrollAnchor; drawn: ScrollAnchor[]; shown: string[] } | null>(null);
  // SC-10b: the sections that were in view stay live (in `keep`) from the replacement window's first commit until the
  // anchor is restored, so no painted frame shows their place-holders. Only the ids added here are released. The anchor
  // is the first section whose text reaches into the view: a new body is drawn one sheet tall until its pages are
  // counted, so the text of any other section than the anchor's could be drawn in the wrong place meanwhile.
  const releaseShown = useCallback((ids: string[]) => {
    if (ids.length) setKeep((prev) => (ids.some((id) => prev.has(id)) ? new Set([...prev].filter((k) => !ids.includes(k))) : prev));
  }, []);
  // A shell remount replaces the window as well as its bodies. Save its current
  // anchor before raising the epoch and hand it to the replacement window.
  const preserveAnchor = useCallback(() => {
    if (now.current.state !== "on" || pendingAnchor.current) return;
    const drawn = scroller.current?.inView() ?? [];
    const anchor = drawn.find((s) => s.text) ?? scroller.current?.anchor();
    if (!anchor) return;
    const shown = drawn.map((s) => s.id).filter((id) => !keepNow.current.has(id));
    pendingAnchor.current = { projectId: now.current.projectId, anchor, drawn, shown };
    if (shown.length) setKeep((prev) => new Set([...prev, ...shown]));
  }, []);
  const ready = useRef(new Map<string, { editor: Editor; binding: SectionBinding }>());
  const pin = useRef(true); // SC-12: whether the pending reveal pins its section (an arrow's does not)
  const quiet = useRef(false); // T1078: the pending reveal leaves the focus where it is (the setting switched from Settings)
  // T1078: a carried caret waiting for its section's editor. It takes the selection and focus the moment that editor is
  // drawn, so letters typed right after the switch land there; the reveal's wait for the layout only scrolls to it.
  const pendingCarry = useRef<Carry | null>(null);
  const takeCarry = useCallback((id: string, editor: Editor) => {
    const c = pendingCarry.current;
    if (c?.id !== id || c.projectId !== now.current.projectId || editor.isDestroyed || !drawnIn(editor)) return;
    pendingCarry.current = null;
    applyCarry(editor, c);
  }, []);
  // SC-13: a placement the writer asked for (a reveal, or the view moved after a deletion) wins over SC-10's restore of
  // the view after a remount: the saved anchor is dropped, and the sections it kept live are released first.
  const dropAnchor = useCallback(() => {
    if (pendingAnchor.current) releaseShown(pendingAnchor.current.shown);
    pendingAnchor.current = null;
  }, [releaseShown]);
  const coming = useRef<{ projectId: string; end(): void } | null>(null);
  /**
   * A5: puts `viewId`'s line and `caretId`'s caret and keyboard back: in the task that asked where the editors can be
   * drawn in it (before the next key arrives), else each in the first frame that has its section's editor.
   */
  const bringBack = useCallback((id: string, viewId: string, caretId: string) => {
    coming.current?.end();
    dropAnchor();
    const editorOf = (entryId: string) => {
      const r = ready.current.get(entryId);
      return r && r.binding.isLive() && !r.editor.isDestroyed && drawnIn(r.editor) ? r.editor : null;
    };
    // As it is now: the section's tracker may note the view as it stands while this waits.
    const kept = capturePlace(id, viewId);
    let lined = false, placed = false, frame = 0, frames = 0;
    const line = () => {
      const api = scroller.current;
      api?.mount(viewId);
      const editor = editorOf(viewId);
      if (!api || !editor) return false;
      api.scrollToTop(viewId); // where it stays if it has no place, or its text has changed
      // "At the top" from a pane beside is that pane's top, not the manuscript's.
      if (kept) placeMemory.set(id, viewId, kept.atTop && viewId !== now.current.sections[0]?.id ? { ...kept, atTop: false } : kept);
      applyArrival(editor, { projectId: id, entryId: viewId, from: "open", focus: viewId === caretId && !placed },
        { scrollBy: api.scrollBy, only: viewId === caretId ? undefined : "line" });
      placed ||= viewId === caretId;
      return true;
    };
    const mine = { projectId: id, end: () => { cancelAnimationFrame(frame); coming.current = null; } };
    const step = () => {
      if (coming.current !== mine) return;
      if (now.current.state !== "on" || now.current.projectId !== id) return mine.end();
      lined ||= line();
      const editor = placed ? null : editorOf(caretId);
      if (editor) {
        placed = true;
        applyArrival(editor, { projectId: id, entryId: caretId, from: "open", focus: true }, { only: "caret" });
      }
      if ((lined && placed) || ++frames > 60) mine.end();
      else frame = requestAnimationFrame(step);
    };
    coming.current = mine;
    // Not from inside an effect: `mount` draws at once, which React refuses there.
    queueMicrotask(step);
  }, [dropAnchor]);
  const [structureRequest, setStructureRequest] = useState<StructureRequest | null>(null);
  const afterStructure = useCallback((id: string, place: StructurePlace) => {
    if (now.current.state === "on" && id) setStructureRequest({ projectId: now.current.projectId, id, place });
  }, []);
  // SC-13: a reorder keeps the view: its anchor is taken before the new order renders and put back before it is painted
  // (by the next commit, whatever it changed, so an order left as it was leaves no anchor behind).
  const reorderAnchor = useRef<ScrollAnchor | null>(null);
  const holdView = useCallback(() => {
    reorderAnchor.current = now.current.state === "on" ? scroller.current?.anchor() ?? null : null;
  }, []);
  useLayoutEffect(() => {
    const a = reorderAnchor.current;
    if (!a) return;
    reorderAnchor.current = null;
    if (now.current.state === "on" && now.current.sections.some((e) => e.id === a.id)) scroller.current?.restoreAnchor(a);
  });
  const afterReveal = useRef<{ id: string; run: (editor: Editor) => void; layoutReady: boolean } | null>(null);
  const reveal = useMemo(() => createReveal<Editor>({
    projectId: () => now.current.projectId,
    epoch: () => epochRef.current,
    has: (id) => now.current.sections.some((e) => e.id === id),
    makeLive: (id) => setKeep((prev) => (prev.has(id) ? prev : new Set([...prev, id]))),
    release: (id) => setKeep((prev) => (prev.has(id) ? new Set([...prev].filter((k) => k !== id)) : prev)),
    editor: (id) => {
      if (afterReveal.current?.id === id && !afterReveal.current.layoutReady) return null;
      const r = ready.current.get(id);
      return r && r.binding.isLive() && !r.editor.isDestroyed && drawnIn(r.editor) ? r.editor : null;
    },
    scroller: () => scroller.current && { scrollToTop: (id) => scroller.current?.scrollToTop(id, pin.current) },
    place: (editor, caret) => {
      placeCaret(editor, caret, !quiet.current);
      // SC-12: a tall section's end lies below its top; the window's own scroll brings the caret's line into view.
      if (caret === "end" && scroller.current) caretIntoView(editor, scroller.current.scrollBy);
    },
    onCaret: (id) => setActive(id),
  }), [epochRef, setActive]);
  const finishAction = useCallback((id: string) => {
    const action = afterReveal.current;
    if (!action || action.id !== id) return;
    afterReveal.current = null;
    const editor = ready.current.get(id)?.editor;
    if (editor && !editor.isDestroyed) showJumpSelection(editor, () => action.run(editor), scroller.current?.scrollBy);
  }, []);
  const retry = useCallback(() => {
    const pending = reveal.pending();
    if (pending && reveal.tryFinish(pending.request)) finishAction(pending.id);
  }, [reveal, finishAction]);
  const onScroller = useCallback((api: ScrollerApi | null) => {
    scroller.current = api;
    if (!api) return;
    const saved = pendingAnchor.current;
    if (saved) requestAnimationFrame(() => {
      if (pendingAnchor.current !== saved) return; // dropped by a placement, which released its ids (SC-13)
      releaseShown(saved.shown);
      if (scroller.current !== api) return;
      pendingAnchor.current = null;
      // The first of them still in the project (a merge or a deletion can remove the chosen one).
      const a = [saved.anchor, ...saved.drawn].find((c) => now.current.sections.some((e) => e.id === c.id));
      if (a && now.current.state === "on" && now.current.projectId === saved.projectId) api.restoreAnchor(a);
    });
    retry();
  }, [retry, releaseShown]);
  const revealSection = useCallback((id: string, caret: RevealCaret, jump = true, after?: (editor: Editor) => void, focus = true) => {
    if (now.current.state !== "on" || !now.current.sections.some((e) => e.id === id)) return;
    dropAnchor();
    coming.current?.end();
    pin.current = jump;
    quiet.current = !focus;
    // SC-16 ruling 1: the same section asked again without an action (a sidebar row after its find, the reveal on
    // entering the mode) keeps the waiting action and takes only the new caret.
    const kept = !after && afterReveal.current?.id === id ? afterReveal.current : null;
    const action = after ? { id, run: after, layoutReady: false } : null;
    afterReveal.current = action ?? kept;
    reveal.start(id, caret, now.current.projectId);
    if (kept && !reveal.pending()) finishAction(id); // a kept action whose section was ready finishes now
    if (!action) return;
    // Pagination can change the target's height after its editor mounts. Wait for
    // two equal measurements before revealing and selecting in one turn, at most 30 frames: the writer is not kept waiting.
    let previous = -1;
    let stable = 0;
    let tries = 0;
    const measure = () => {
      if (afterReveal.current !== action) return;
      if (!reveal.pending()) { afterReveal.current = null; return; }
      const r = ready.current.get(id);
      const slot = r && r.binding.isLive() && !r.editor.isDestroyed && drawnIn(r.editor)
        ? r.editor.view.dom.closest(".section-slot") : null;
      if (slot) {
        const height = slot.getBoundingClientRect().height;
        stable = Math.abs(height - previous) < 0.5 ? stable + 1 : 0;
        previous = height;
        if (stable >= 2 || ++tries >= 30) {
          action.layoutReady = true;
          retry();
          return;
        }
      }
      requestAnimationFrame(measure);
    };
    requestAnimationFrame(measure);
  }, [reveal, retry, finishAction, dropAnchor]);
  /** A5: an ordinary open ("start") of a section visited this session goes back to the line and caret it was left at;
   *  any other is exactly `revealSection`. */
  const openSection = useCallback((id: string, caret: RevealCaret) => {
    const { projectId, sections, state } = now.current;
    if (caret !== "start" || state !== "on" || !capturePlace(projectId, id) || !sections.some((e) => e.id === id))
      return revealSection(id, caret);
    reveal.cancel("superseded");
    afterReveal.current = null;
    setActive(id);
    bringBack(projectId, id, id);
  }, [reveal, revealSection, bringBack, setActive]);
  /** SC-12: an arrow at a section's edge carries the caret to its neighbour in manuscript order, as in one manuscript
   *  (T1060 ruling 2): into a drawn neighbour at once, unless it is far out of view; then, or when it is not loaded, by
   *  a reveal, which does not pin the section as a jump would (SC-11b). */
  const onEdge = useCallback((id: string, direction: "previous" | "next") => {
    const list = now.current.sections;
    const index = list.findIndex((e) => e.id === id);
    const target = index < 0 ? undefined : list[index + (direction === "next" ? 1 : -1)];
    if (!target) return;
    const caret = direction === "next" ? "start" : "end";
    const api = scroller.current;
    // T1060: a neighbour that is not live is made live now, so the whole crossing is over before the key's handler
    // returns and the next key meets the neighbour. The writer moving the caret also ends a remount's pending restore
    // (SC-10), which would otherwise put the view back over the crossing.
    api?.mount(target.id);
    dropAnchor();
    const r = ready.current.get(target.id);
    if (r && api && r.binding.isLive() && !r.editor.isDestroyed && drawnIn(r.editor) &&
      crossInto(r.editor, caret, api.scrollBy, ready.current.get(id)?.editor ?? null)) {
      reveal.cancel("superseded");
      setActive(target.id);
    } else revealSection(target.id, caret, false);
  }, [reveal, revealSection, setActive, dropAnchor]);
  // Structural edits can create or remove the target in this commit. Wait for the new slots and epoch before placing it.
  useEffect(() => {
    if (!structureRequest) return;
    setStructureRequest(null);
    if (state !== "on" || structureRequest.projectId !== projectId || !sections.some((e) => e.id === structureRequest.id)) return;
    dropAnchor();
    if (structureRequest.place === "view") scroller.current?.scrollToTop(structureRequest.id);
    else revealSection(structureRequest.id, structureRequest.place);
  }, [structureRequest, state, projectId, sections, editorEpoch, revealSection, dropAnchor]);
  // Cancelled (its pin released) on a project switch, a remount of every editor, leaving the mode, or its deletion.
  useEffect(() => () => { reveal.cancel("project"); }, [reveal, projectId]);
  // SC-16 ruling 4: a jump still waiting when every editor remounts is asked again of the new editors, with its action.
  const carried = useRef<{ id: string; caret: RevealCaret; after: (editor: Editor) => void } | null>(null);
  useEffect(() => {
    const jump = carried.current;
    carried.current = null;
    if (jump) revealSection(jump.id, jump.caret, true, jump.after);
    return () => {
      const pending = reveal.pending();
      const action = afterReveal.current;
      carried.current = pending && action?.id === pending.id ? { id: pending.id, caret: pending.caret, after: action.run } : null;
      reveal.cancel("epoch");
    };
  }, [reveal, editorEpoch, revealSection]);
  useEffect(() => {
    if (state !== "on") {
      reveal.cancel("mode");
      dropAnchor();
      pendingCarry.current = null;
    }
  }, [reveal, state, dropAnchor]);
  useEffect(() => {
    const pending = reveal.pending();
    if (pending && !sections.some((e) => e.id === pending.id)) reveal.cancel("deleted");
  }, [reveal, sections]);
  // SC-15: entering the mode (a pause ending, a project opening, returning from Comments/fragment/version)
  // puts back the line and the caret it was left with (A5); a project not yet left, or the setting turning on, brings
  // the caret's section to the top of the view (T1078 carries the line there) and keeps its selection (SD10).
  const wasOn = useRef<{ projectId: string; on: boolean }>({ projectId: "", on: false });
  // T1078: the setting switched the mode on or off (Settings, the View menu, the palette, a key). In this render the old
  // editor of the caret's section is still drawn: its selection, and whether it had the focus, go to the new one.
  const carry = useRef<Carry | null>(null);
  // The same editor can mount in a new host. Keep its undo stack only for
  // the section leaving scroll mode, until this ordinary writer closes.
  const retained = useRef<{ projectId: string; id: string; epoch: typeof editorEpoch } | null>(null);
  if (state !== "off" || !input.writing || input.preview || input.splitOn ||
      retained.current?.projectId !== projectId || retained.current.id !== caretId || retained.current.epoch !== editorEpoch)
    retained.current = null;
  const wanted = scrollWanted(project);
  const lastSwitch = useRef({ projectId, wanted, on: state === "on" });
  // A5: by project, until quit. On leaving the mode, or the project, while the shell is still drawn, the reader's place
  // is noted: the line being read (the caret's while it is on screen, else the first text in view) and the caret's.
  const left = useRef(new Map<string, Left>());
  const drawn = useRef<{ projectId: string; caretId: string } | null>(null);
  const leave = (was: { projectId: string; caretId: string }) => {
    if (coming.current) return; // a place still on its way back: the one noted before stands
    const api = scroller.current;
    const editorOf = (id: string) => {
      const editor = ready.current.get(id)?.editor;
      return editor && !editor.isDestroyed && drawnIn(editor) ? editor : null;
    };
    const own = editorOf(was.caretId);
    const box = own?.view.dom.closest<HTMLElement>(".writer-scroll");
    if (!api || !own || !box) return;
    const inView = api.inView();
    const viewId = box.scrollTop < 1 ? inView[0]?.id : caretLine(own, box) !== null ? was.caretId : (inView.find((s) => s.text) ?? api.anchor())?.id;
    if (!viewId) return;
    const places: Left["places"] = [];
    for (const id of new Set([viewId, was.caretId])) {
      const editor = editorOf(id);
      // The caret's own section, out of view, keeps the line it was read at.
      if (editor && (id === viewId || caretLine(editor, box) !== null)) places.push([id, recordPlace(was.projectId, id, editor)]);
    }
    left.current.set(was.projectId, { viewId, caretId: was.caretId, places });
  };
  // Switched off beside a second pane, the ordinary writer's work makes it stale once that is the only one.
  if (state === "off" && input.writing && !input.splitOn) left.current.delete(projectId);
  if (drawn.current && (state !== "on" || drawn.current.projectId !== projectId)) {
    // Switched off, the setting carries the caret by itself (T1078), and the ordinary writer's work makes this stale.
    if (drawn.current.projectId === projectId && lastSwitch.current.wanted !== wanted) left.current.delete(projectId);
    else leave(drawn.current);
  }
  drawn.current = state === "on" ? { projectId, caretId } : null;
  // What the reader does in the panes meanwhile (a scroll, a caret) is newer than what was noted on leaving. What the
  // panes themselves did on opening is not: so the places are read just before the first input.
  useEffect(() => {
    if (state !== "paused") return;
    const input = new AbortController();
    const meet = () => {
      const back = left.current.get(projectId);
      if (back) back.met ??= new Map([back.viewId, back.caretId].flatMap((id) => {
        const place = capturePlace(projectId, id);
        return place ? [[id, { sel: place.sel, line: place.line, atTop: place.atTop }] as const] : [];
      }));
    };
    for (const type of ["wheel", "pointerdown", "keydown", "touchstart"]) window.addEventListener(type, meet, { capture: true, passive: true, signal: input.signal });
    return () => input.abort();
  }, [state, projectId]);
  if (lastSwitch.current.projectId === projectId && lastSwitch.current.wanted !== wanted && lastSwitch.current.on !== (state === "on")) {
    const old = input.editors.current[caretId];
    carry.current = old && !old.isDestroyed && drawnIn(old)
      ? { projectId, id: caretId, from: old.state.selection.from, to: old.state.selection.to, focus: old.view.hasFocus(), previousHost: old.view.dom,
          lineOffset: wanted ? undefined : visibleLine(old) } : null;
  }
  if (!wanted && carry.current && !input.splitOn && input.writing && !input.preview)
    retained.current = { projectId, id: caretId, epoch: editorEpoch };
  lastSwitch.current = { projectId, wanted, on: state === "on" };
  // Leaving: the ordinary writer's editor of that section, once App has it, takes the selection, in view.
  const editors = input.editors;
  useLayoutEffect(() => {
    const c = carry.current;
    if (state === "on" || c?.projectId !== projectId) return;
    carry.current = null;
    let frame = 0;
    let tries = 0;
    let stop: (() => void) | undefined;
    let done = false;
    // A key pressed before the next frame would reach the page, not the writer: hand on first, then let it through.
    const early = new AbortController();
    const ready = () => {
      const e = editors.current[c.id];
      return e && !e.isDestroyed && drawnIn(e) && e.view.dom !== c.previousHost ? e : null;
    };
    const handOn = () => {
      if (done) return;
      const e = ready();
      if (!e) {
        if (++tries < 60) frame = requestAnimationFrame(handOn);
        else early.abort();
        return;
      }
      done = true;
      early.abort();
      cancelAnimationFrame(frame);
      applyCarry(e, c);
      stop = followCaret(e, { lineOffset: c.lineOffset, schedule: (step) => { frame = requestAnimationFrame(step); } });
    };
    if (c.focus) window.addEventListener("keydown", () => { if (document.activeElement === document.body) handOn(); },
      { capture: true, signal: early.signal });
    handOn();
    return () => { early.abort(); stop?.(); cancelAnimationFrame(frame); };
  }, [state, projectId, editors]);
  useEffect(() => {
    const on = state === "on";
    const entered = on && (!wasOn.current.on || wasOn.current.projectId !== projectId);
    wasOn.current = { projectId, on };
    const sw = entered && carry.current?.projectId === projectId && carry.current.id === caret.current ? carry.current : null;
    if (entered) carry.current = null;
    // A jump already waiting (a row, a link) brings its own section in; it is never overridden here (ruling 1).
    if (entered && caret.current && !reveal.pending() && coming.current?.projectId !== projectId) {
      const back = left.current.get(projectId);
      if (sw) { // T1078
        pendingCarry.current = sw;
        const r = ready.current.get(sw.id);
        if (r?.binding.isLive()) takeCarry(sw.id, r.editor);
        revealSection(caret.current, "keep", true, (editor) => takeCarry(sw.id, editor), sw.focus);
      } else if (back) {
        const moved = (id: string) => {
          const [a, b] = [back.met?.get(id), capturePlace(projectId, id)];
          return !!a && !!b && (a.sel.from !== b.sel.from || a.sel.to !== b.sel.to ||
            (!(a.atTop && b.atTop) && (a.line.pos !== b.line.pos || Math.abs(a.line.y - b.line.y) > 0.02)));
        };
        // The two places as they were left, unless the reader moved or the text changed there since: a pane beside notes
        // its own, which near a section's edge sits elsewhere on the screen.
        for (const [id, was] of back.places) {
          const since = capturePlace(projectId, id);
          if (moved(id)) continue;
          if (!since || (since.sel.from === was.sel.from && since.sel.to === was.sel.to && JSON.stringify(since.content) === JSON.stringify(was.content)))
            placeMemory.set(projectId, id, was);
        }
        // The caret has gone to another section meanwhile (a pane closed), or its own was read or written in: that one.
        const view = back.caretId === caret.current && !moved(caret.current) && now.current.sections.some((e) => e.id === back.viewId) ? back.viewId : caret.current;
        bringBack(projectId, view, caret.current);
      } else revealSection(caret.current, "keep");
    }
    return () => {
      wasOn.current = { projectId: "", on: false };
    };
  }, [state, projectId, reveal, revealSection, takeCarry, bringBack]);
  const scrollProps: ScrollProps | undefined = state !== "on" ? undefined : {
    entries: sections,
    caretId,
    viewId,
    onCaret: (id) => setActive(id),
    onEdge,
    onViewSection,
    keep,
    onLive,
    onScroller,
    history,
    bindSection: (entry) => {
      const binding = bindSection({
        mounts,
        bridge,
        projectId,
        mountEpoch: editorEpoch,
        registerEditor,
        setPageStatus: (id, s) =>
          setPageStatus((prev) => (prev[id]?.current === s.current && prev[id]?.total === s.total ? prev : { ...prev, [id]: s })),
        onCaret: (id) => setActive(id),
      }, entry);
      bindings.current.set(entry.id, binding);
      return {
        ...binding,
        onEditorReady: (editor) => {
          binding.onEditorReady(editor);
          if (!editor) {
            if (ready.current.get(entry.id)?.binding === binding) ready.current.delete(entry.id);
          } else if (binding.isLive()) {
            ready.current.set(entry.id, { editor, binding });
            takeCarry(entry.id, editor);
            retry();
          }
        },
      };
    },
  };
  /** The pane's page status (the shell measures the caret's body): written through that section's live mount only. */
  const paneStatus = (s: PageStatus) => bindings.current.get(caret.current)?.onPageStatus(s);
  /** SC-13: before a deletion, the caret's section and the viewed one (the top bar's), each with the section to go to:
   *  the next in sidebar order that survives, skipping the whole selection, else the previous. */
  const planRemoval = (removed: ReadonlySet<string>): RemovalPlan => {
    if (state !== "on") return null;
    const ids = sections.map((e) => e.id);
    const neighbor = (id: string) => {
      const at = ids.indexOf(id);
      return ids.slice(at + 1).find((x) => !removed.has(x)) ?? ids.slice(0, at).reverse().find((x) => !removed.has(x)) ?? null;
    };
    return { caret: caretId, view: viewId, caretRemoved: removed.has(caretId), viewRemoved: removed.has(viewId),
      nextCaret: removed.has(caretId) ? neighbor(caretId) : null, nextView: removed.has(viewId) ? neighbor(viewId) : null };
  };
  // The deletion that moved the caret or the view, so that its Undo shows the restored section again.
  const removal = useRef<{ projectId: string; revision: number; id: string; place: "view" | "start" } | null>(null);
  /** After the deletion `p`: the caret goes to its next section (true: App leaves the caret alone), or the view does. */
  const finishRemoval = (plan: RemovalPlan, p: Project) => {
    if (plan?.caretRemoved && plan.nextCaret) {
      removal.current = { projectId: p.id, revision: p.revision, id: plan.caret, place: "start" };
      setActive(plan.nextCaret);
      afterStructure(plan.nextCaret, "start");
      return true;
    }
    if (plan?.viewRemoved && plan.nextView) {
      removal.current = { projectId: p.id, revision: p.revision, id: plan.view, place: "view" };
      afterStructure(plan.nextView, "view");
    }
    return false;
  };
  /** Whether an undo of `p` undoes that deletion (nothing changed since): no editor then holds text to reload. */
  const undoesRemoval = (p: Project) => removal.current?.projectId === p.id && removal.current.revision === p.revision;
  const afterUndo = (restored: Project | null) => {
    const r = removal.current;
    if (!r || restored?.id !== r.projectId || restored.revision !== r.revision + 1 || !restored.entries.some((e) => e.id === r.id)) return;
    removal.current = null;
    afterStructure(r.id, r.place);
  };
  return { state, viewId, viewPage, scrollProps, pausedHistory: state === "paused" || retained.current ? history : undefined, paneStatus, liveIds, revealSection, openSection, preserveAnchor, afterStructure, planRemoval,
    finishRemoval, undoesRemoval, afterUndo, holdView };
}

/**
 * SC-8 and SC-19 only: counts App's real project mutations and save enqueues into `window.__scCounts` in a
 * `VITE_SC_TRIAL=1` build. An ordinary build compiles it to nothing.
 */
export function countForTrial(kind: "mutate" | "enqueue"): void {
  if (import.meta.env.VITE_SC_TRIAL !== "1") return;
  const counts = ((window as unknown as { __scCounts?: Record<string, number> }).__scCounts ??= { mutate: 0, enqueue: 0 });
  counts[kind] += 1;
}

import { memo, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import type { Editor } from "@tiptap/react";
import { useOptionalAppContext, type AppContext } from "../actions/context";
import { CARD_SLIM } from "../app/workspaceFit";
import { CheckboxListRow } from "../components/CheckboxListRow";
import { CARD_MIN, drawnBox, FLOAT_GAP } from "../components/floating";
import { createCommentAnchor } from "../editor/commentAnchors";
import { forget } from "../editor/commentMemory";
import { drawnIn, focusMounted, followCaret } from "../editor/restorePlace";
import { animatesNow } from "../inputMode";
import type { Annotation, Project } from "../model";
import { play, slideFrom, spacePx } from "../motion";
import { addComment, COMMENT_LABELS, deleteComment, editComment, putBackComment, reattachComment, setResolved } from "../organization/commentOps";
import { focusMode } from "../settings/defs/writing";
import { readSetting, useSetting } from "../settings/store";
import { CommentCard, commentName, MeasureCards, type CommentActions, type CommentCardProps } from "./CommentCard";
import { commentHighlightsKey } from "./commentHighlights";
import { commentsInOrder, commentsOfDeletedSections, resolvedCount } from "./commentOrder";
import {
  askFocus, carryDraft, clearForProject, draftAnchorIn, editOf, endDraft, getCommentView, keepAsItStands, selectComment, setDraftPlace,
  setDraftText, setEdit, setDeletedOpen, setHereCount, setShowResolved, takenAway, useCommentView, type CommentDraft,
} from "./commentViewStore";
import { DeletedComments } from "./DeletedComments";
import { SingleCard, useChosenCard, type WordsBox } from "./SingleCard";
import { useCommentPositions } from "./useCommentPositions";
import { placeCards, visibleCards } from "./visibleCards";

type Editors = Record<string, Editor | null>;
type Card = CommentCardProps & { want: number | undefined };

const NONE: Annotation[] = [];
/** The draft that has had the keyboard: it is not taken from the text again when its section comes back. */
let begun: string | null = null;
/** The draft is asked for: its card takes the keyboard again, at once or when its section is next on screen. */
export function showDraft() {
  begun = null;
  setDraftText(getCommentView().draft?.text ?? ""); // a new object, so the layer draws
}

/**
 * In Focus mode the cards go with their highlights, all but the chosen one (asked for is asked for). One that is being
 * edited stays, ticked or not, until it is saved or cancelled.
 */
function hasCard({ id, resolved }: Pick<Annotation, "id" | "resolved">, asked = getCommentView().selectedId === id): boolean {
  const { edits, showResolved } = getCommentView();
  return editOf(edits, id) !== undefined || ((!readSetting(focusMode) || asked) && (showResolved || !resolved));
}

/** The deleted sections have one card: one of them asked for brings it with all of them. */
function deletedCards(project: Project, selectedId: string | null): Annotation[] {
  const lost = commentsOfDeletedSections(project, true);
  const asked = lost.some((c) => c.id === selectedId);
  return lost.filter((c) => hasCard(c, asked));
}

/** The line of a draft that has no section left. */
const ORPHAN = "Its section was deleted. Select words, then press Attach to selection.";

const draftCard = (draft: CommentDraft, act: CommentActions) => ({
  id: draft.id, name: commentName(draft.quote), mode: "draft" as const, text: draft.text, createdAt: draft.createdAt, resolved: false,
  chosen: false, act, top: 0,
});

/**
 * A comment that a restore or an Undo took away while words were being typed in it: it stands at the top of the pane,
 * with those words, until they are saved (the comment comes back) or cancelled (K8.2).
 */
const takenCard = (was: Annotation, act: CommentActions): Card => ({
  id: was.id, name: commentName(was.quote), mode: "draft", text: editOf(getCommentView().edits, was.id) ?? "", createdAt: was.createdAt,
  resolved: was.resolved, quote: was.quote, line: "This comment was removed. Save puts it back.", chosen: false, attach: false, act,
  top: 0, held: true, want: undefined,
});

/** The store holds this project's cards, and knows each comment that is open for Edit as it stands. */
function useOwnCards(project: Project | null) {
  const projectId = project?.id;
  useEffect(() => {
    if (projectId) clearForProject(projectId);
  }, [projectId]);
  useLayoutEffect(() => {
    if (project) keepAsItStands(project.id, project.annotations);
  });
}

/** Gives the keyboard to the card or row that is waiting for it, once it is drawn: its text box, or itself. */
function useCardKeyboard(layerRef: RefObject<HTMLDivElement | null>, focusNext: RefObject<string | null>, ask: { id: string } | null) {
  useLayoutEffect(() => {
    // A command asked for a card (C13): it takes the keyboard once it is drawn, and is brought into view.
    const wanted = ask && cardOf(layerRef.current, ask.id);
    if (wanted) {
      focusNext.current = ask.id;
      wanted.scrollIntoView({ block: "nearest" });
      askFocus(null);
    }
    const el = focusNext.current && cardOf(layerRef.current, focusNext.current);
    if (!el || el.closest("[inert]")) return; // a card that is closing cannot take it: the next one does
    focusNext.current = null;
    const box = el.querySelector("textarea");
    (box ?? el).focus({ preventScroll: true });
    if (box) el.scrollIntoView({ block: "nearest" });
    box?.setSelectionRange(box.value.length, box.value.length);
  });
}

/** Why a comment is not beside its words; undefined: it is. `at` null: its section is here and holds its words no more. */
function lineOf({ quote, anchor }: Annotation, at: number | null | undefined): string | undefined {
  if (!quote) return "On the whole section";
  if (anchor?.status === "ambiguous") return "More than one passage matches";
  return anchor?.status === "attached" && !anchor.lost && at !== null ? undefined : "Its words were deleted";
}

/**
 * The comment cards beside the page (C8, K8): each level with its words, under "Show resolved" and the one card for
 * deleted sections. Where the column does not fit, one card at a time under its words (C12). Mounted in every mode:
 * with nothing to draw it still carries the unsaved comment (K8.2).
 */
export const CommentLayer = memo(function CommentLayer({ editors, viewportRef, layoutKey, viewedId }: {
  editors: Editors;
  viewportRef: RefObject<HTMLDivElement | null>;
  layoutKey: string;
  /** Scroll through sections only: the section the footer and the top bar name. */
  viewedId?: string;
}) {
  const ctx = useOptionalAppContext();
  const { selectedId, draft, edits, showResolved, cardsMode, ask } = useCommentView();
  const [focused] = useSetting(focusMode);
  const project = ctx?.project ?? null;
  const layerRef = useRef<HTMLDivElement>(null);
  const fixedRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [, redraw] = useReducer((n: number) => n + 1, 0);

  const projectId = project?.id;
  useOwnCards(project);
  useEffect(() => {
    const offs = Object.entries(editors).map(([id, editor]) => {
      const carry = ({ transaction }: { transaction: Parameters<typeof carryDraft>[1] }) => carryDraft(id, transaction);
      editor?.on("transaction", carry);
      return () => editor?.off("transaction", carry);
    });
    return () => offs.forEach((off) => off());
  }, [editors]);

  // One pane shows a section, so the draft has one card. Its section deleted: the pane that is being written in.
  const column = cardsMode === "wide" || cardsMode === "slim";
  const single = cardsMode === "single";
  const activeHere = (ctx?.activeEntryId ?? "") in editors;
  // The footer's "n comments here" (C13): told by the one pane whose footer can show it, and taken back with it.
  const counted = viewedId ?? ctx?.activeEntryId;
  const here = project?.annotations?.filter((a) => a.entryId === counted && !a.resolved).length ?? 0;
  useEffect(() => {
    if (viewedId !== undefined || activeHere) setHereCount(here);
  });
  useEffect(() => () => setHereCount(0), []);
  const orphan = !!draft && !!project && !project.entries.some((e) => e.id === draft.entryId);
  const draftHere = !!draft && draft.projectId === projectId && (column || single)
    && (orphan ? column || activeHere : draft.entryId in editors);
  // Like a draft without its section: in the column, or on the one card of the pane that is being written in.
  const taken = project && (column || (single && activeHere)) ? takenAway(project.id, project.annotations) : NONE;
  // One card at a time: the chosen comment of this pane, or the card of the deleted sections when it is one of those.
  const picked = single ? selectedId : null;
  const [comments, deleted] = useMemo(() => {
    if (!project || !(column || single)) return [NONE, NONE];
    const all = commentsInOrder(project, true).filter((c) => hasCard(c));
    const gone = deletedCards(project, selectedId);
    if (column) return [all, gone];
    return [all.filter((c) => c.id === picked && c.entryId in editors), activeHere && gone.some((c) => c.id === picked) ? gone : NONE];
  }, [project, column, single, selectedId, activeHere, editors, showResolved, focused, Object.keys(edits).join()]);
  // One card in the whole window: while a pane has the chosen comment on its card, another pane's draft waits.
  const chosenShows = useChosenCard(comments.length || deleted.length ? picked : null);
  // Once it has had a card the layer stays, so that one closes as every popover does.
  const had = useRef(false);
  if (single && (draftHere || taken.length || comments.length || deleted.length)) had.current = true;
  const on = !!project && (column || (single && had.current));
  const places = useCommentPositions({ on, editors, comments, viewportRef, layerRef, layoutKey });

  const now = useRef<{ ctx: AppContext | null; editors: Editors }>({ ctx, editors });
  now.current = { ctx, editors };
  /** The card or row that gets the keyboard once it is drawn: its text box, or itself. */
  const focusNext = useRef<string | null>(null);
  const act = useMemo(() => actions(now, layerRef, focusNext), []);
  // A new comment is the card that shows, and takes the keyboard (K8.2): nothing else stays chosen over it.
  useLayoutEffect(() => {
    if (!draftHere || begun === draft.id) return;
    begun = focusNext.current = draft.id;
    selectComment(null);
  });
  // One left open for Edit is chosen again once nothing else is, as the draft shows again: typed words stay in sight.
  useLayoutEffect(() => {
    if (!single || selectedId || draft) return;
    const left = project?.annotations?.find((c) => editOf(edits, c.id) !== undefined
      && (c.entryId in editors || (activeHere && !project.entries.some((e) => e.id === c.entryId))));
    if (left) selectComment(left.id);
  });
  // A comment of a deleted section, chosen on its own, shows the card unfolded.
  useLayoutEffect(() => {
    if (single && deleted.length) setDeletedOpen(true);
  }, [picked, deleted.length > 0]);

  // What each card shows, and the height it had when it last showed that.
  const heights = useRef(new Map<string, number>());
  const scroll = useRef({ top: 0, height: 0 });
  const [fixedHeight, setFixedHeight] = useState(0);
  const gap = useMemo(() => spacePx(2), []);
  const width = cardsMode === "wide" ? CARD_MIN : CARD_SLIM;
  const keyOf = (c: CommentCardProps) => [width, c.id, c.mode, c.chosen, c.attach, c.line, c.mode === "view" && c.text].join("\n");
  const heightOf = (c: CommentCardProps) => heights.current.get(keyOf(c)) ?? 0;

  const nameOf = (id: string) => project?.entries.find((e) => e.id === id)?.title ?? "";
  const cards: Card[] = [];
  if (on && places) {
    // The first line of the pane that is free, counted from the top of the column.
    const pane = scroll.current.top - places.top;
    const onScreen = (id: string) => {
      const s = places.sections.get(id);
      return !!s && s.bottom > pane && s.top < pane + scroll.current.height;
    };
    for (const c of comments) {
      const at = places.tops.get(c.id);
      const line = lineOf(c, at);
      const chosen = c.id === selectedId;
      const want = (line ? places.sections.get(c.entryId)?.top : at) ?? undefined;
      const held = chosen && !!line;
      if (want === undefined && !held) continue;
      const typed = editOf(edits, c.id);
      cards.push({
        id: c.id, name: commentName(c.quote), mode: typed === undefined ? "view" : "edit", text: typed ?? c.text, createdAt: c.createdAt, resolved: c.resolved,
        line: held && !onScreen(c.entryId) ? `${line} -- ${nameOf(c.entryId)}` : line, chosen, attach: chosen && !!line && !!c.quote, act, top: 0, held, want,
        quote: line && c.quote, // its words are not beside it to be read
      });
    }
    if (draftHere && !(single && chosenShows)) {
      const editor = editors[draft.entryId];
      const lost = !orphan && !(editor && !editor.isDestroyed && draftAnchorIn(draft, editor.state.doc));
      const want = orphan ? undefined : places.tops.get(draft.id) ?? undefined;
      if (orphan || want !== undefined) cards.push({
        ...draftCard(draft, act),
        line: orphan ? ORPHAN : lost ? "Its words are gone. Select words, then press Attach to selection." : undefined,
        attach: orphan || lost, held: orphan, want,
      });
    }
    // After the draft: with one card at a time, a new comment is the one that shows.
    if (!(single && chosenShows)) cards.push(...taken.map((was) => takenCard(was, act)));
  }
  // One card at a time: the deleted sections' card, or the chosen comment, or else the draft. The column is then empty.
  const [first] = single ? cards.splice(0) : [];
  const one = deleted.length ? undefined : first;
  const unmeasured = cards.filter((c) => !heights.current.has(keyOf(c)));

  // The fixed controls first, then what is held at the top of the pane, then the cards beside their words (K8.6).
  const floor = fixedHeight && fixedHeight + gap;
  const top = (places?.strip ?? 0) + gap;
  let heldHeight = 0;
  for (const c of cards.filter((c) => c.held)) {
    c.top = top + heldHeight;
    heldHeight += heightOf(c) + gap;
  }
  const beside = cards.filter((c) => !c.held);
  const heldTop = Math.max(scroll.current.top - (places?.top ?? 0) + top, floor);
  const level = draftHere && !orphan ? draft.id : selectedId;
  const tops = placeCards(beside.map((c) => ({ id: c.id, want: c.want!, height: heightOf(c) })), level, gap, floor,
    heldHeight ? { top: heldTop, height: heldHeight - gap } : null);
  for (const c of beside) c.top = tops[c.id];
  const laid = beside.map((c) => ({ id: c.id, top: c.top, height: heightOf(c) }));
  const inView = () => visibleCards(laid, scroll.current.top - (places?.top ?? 0), scroll.current.height);
  const near = inView();
  const keyed = layerRef.current?.contains(document.activeElement) ? document.activeElement!.closest<HTMLElement>("[data-comment]")?.dataset.comment ?? "" : null;
  const drawn = cards.filter((c) => c.held || c.mode !== "view" || c.chosen || c.id === keyed || near.has(c.id));
  // The gap under the lowest card is room for its focus ring.
  // With one card at a time the layer reaches the page's end, so a card without words can stay in the pane.
  const end = single ? places?.bottom ?? 0 : gap + Math.max(floor, ...laid.map((c) => c.top + c.height), ...(heldHeight ? [places!.bottom - gap, heldTop + heldHeight - gap] : []));

  const drawing = useRef({ near, inView, held: false, drawn, keyOf });
  drawing.current = { near, inView, held: heldHeight > 0, drawn, keyOf };

  useLayoutEffect(() => {
    const scroller = layerRef.current?.parentElement; // `.writer-scroll`
    if (!on || !scroller) return;
    let frame = 0;
    const read = () => { scroll.current = { top: scroller.scrollTop, height: scroller.clientHeight }; };
    // A scroll compares numbers; it draws only when other cards come near, or while a card is held in the pane.
    const follow = () => {
      frame = 0;
      read();
      const { near, inView, held } = drawing.current;
      const next = inView();
      if (held || next.size !== near.size || [...next].some((id) => !near.has(id))) redraw();
    };
    const onScroll = () => { frame ||= requestAnimationFrame(follow); };
    read();
    redraw();
    scroller.classList.add("has-comment-cards");
    scroller.addEventListener("scroll", onScroll, { passive: true });
    const resize = new ResizeObserver(onScroll);
    resize.observe(scroller);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      scroller.removeEventListener("scroll", onScroll);
      scroller.classList.remove("has-comment-cards");
    };
  }, [on]);

  // Heights: of new cards from the box out of sight, of the fixed controls and of drawn cards as they are.
  useLayoutEffect(() => {
    const box = measureRef.current;
    if (!box) return;
    unmeasured.forEach((c, i) => heights.current.set(keyOf(c), box.children[i].getBoundingClientRect().height));
    redraw();
  });
  const sizes = useRef<ResizeObserver>(undefined);
  useLayoutEffect(() => {
    sizes.current = new ResizeObserver(() => {
      setFixedHeight(fixedRef.current?.offsetHeight ?? 0);
      const { drawn, keyOf } = drawing.current;
      const real = new Map(drawn.flatMap((c) => {
        const el = cardOf(layerRef.current, c.id);
        return el ? [[keyOf(c), { height: el.getBoundingClientRect().height, typed: c.mode !== "view" }] as const] : [];
      }));
      const other = [...real].filter(([key, { height }]) => Math.abs((heights.current.get(key) ?? height) - height) >= 0.5);
      if (!other.length) return;
      // A text box was dragged taller. Any other card: another font or size, and nothing measured before is true.
      if (!other.every(([, { typed }]) => typed)) heights.current.clear();
      for (const [key, { height }] of real) heights.current.set(key, height);
      redraw();
    });
    return () => sizes.current!.disconnect();
  }, []);
  const resolved = project && column && !focused ? resolvedCount(project) : 0;
  const fixed = !!places && column && (resolved > 0 || deleted.length > 0);
  const drawnIds = drawn.map((c) => c.id).join();
  useLayoutEffect(() => {
    setFixedHeight(fixedRef.current?.offsetHeight ?? 0);
    sizes.current!.disconnect();
    for (const el of layerRef.current?.children ?? []) if (el !== measureRef.current) sizes.current!.observe(el);
  }, [drawnIds, fixed]);

  // After a click a new card fades in and the cards a choice moves slide; after a key, or while typing, neither.
  const was = useRef<{ level: string | null; tops: Map<string, number> }>({ level: null, tops: new Map() });
  useLayoutEffect(() => {
    if (unmeasured.length) return;
    const before = was.current;
    was.current = { level, tops: new Map(cards.map((c) => [c.id, c.held ? NaN : c.top])) };
    if (!animatesNow()) return;
    for (const c of drawn) {
      const el = cardOf(layerRef.current, c.id);
      const from = before.tops.get(c.id);
      if (!el) continue;
      if (from === undefined) play(el, [{ opacity: 0 }, { opacity: 1 }], { speed: "fast", easing: "out" });
      else if (before.level !== level && Math.abs(from - c.top) >= 1) {
        const { x, y, width, height } = el.getBoundingClientRect();
        slideFrom(el, new DOMRect(x, y + from - c.top, width, height), { speed: "base" });
      }
    }
  });
  useCardKeyboard(layerRef, focusNext, ask);
  // The card with the keyboard has gone and no other took it: back to the text. A closing popover is gone already.
  // Not when the column gave way to the one card or came back: the same card has it again, or the next letter typed
  // would go into the manuscript.
  useLayoutEffect(() => {
    if (keyed === null || !(document.activeElement === document.body || document.activeElement?.closest(".popover[inert]"))) return;
    if (![first, ...drawn, ...deleted].some((c) => c?.id === keyed)) return toText(ctx?.editor);
    focusNext.current = keyed;
    redraw();
  });

  /** Escape on a card: nothing stays chosen, and the keyboard goes back to the text, at the card's words. */
  const leaveCard = (id: string | undefined) => {
    selectComment(null);
    for (const editor of Object.values(editors)) {
      const words = editor && !editor.isDestroyed && commentHighlightsKey.getState(editor.state)?.find((mark) => mark.id === id);
      if (!words) continue;
      focusMounted(editor);
      const { from, to } = editor.state.selection;
      if (from < words.from || to > words.to) editor.chain().setTextSelection(words.from).scrollIntoView().run();
      return;
    }
    const entryId = project?.annotations?.find((a) => a.id === id)?.entryId;
    toText((entryId && editors[entryId]) || ctx?.editor);
  };

  // The words of the one card, measured when it or the page changes, never for a scroll (K8.1).
  const showing = single && places ? one?.id ?? (deleted.length ? picked : null) : null;
  const [at, setAt] = useState<{ id: string; box: WordsBox } | null>(null);
  useLayoutEffect(() => {
    const scroller = layerRef.current?.parentElement;
    if (!showing || !scroller) return;
    const box = one && !one.line ? wordsBox(editors, showing, scroller, places!.top) : null;
    const next = { id: showing, box };
    if (JSON.stringify(next) !== JSON.stringify(at)) setAt(next);
  });
  const open = !!showing && at?.id === showing;
  // What it showed last, for while it closes.
  const last = useRef<{ box: WordsBox; dismiss?: () => void; escape: () => void; content: ReactNode }>({ box: null, escape: () => {}, content: null });
  if (open) {
    const id = one?.id ?? picked!;
    const writing = one ? one.mode !== "view" : editOf(edits, id) !== undefined;
    const { want: _want, ...card } = one ?? ({} as Card);
    last.current = {
      box: at.box,
      // A plain chosen card only: not while words are asked for, or something is typed (K8.2).
      // Two presses are not ones outside: on the chosen words, where the click would only open the card again, and in a
      // dialog over the page, where the palette's "Next comment" must still know which card this was.
      dismiss: one && !writing && !one.attach ? () => {
        if (!(window.event?.target as Element | undefined)?.closest?.('.comment-hl-selected:not(.comment-hl-draft), [role="dialog"]')) selectComment(null);
      } : undefined,
      escape: () => {
        if (writing) return act.cancel(id); // as in its text box
        leaveCard(id);
      },
      content: one ? <CommentCard key={id} {...card} held={false} /> : <DeletedComments comments={deleted} act={act} />,
    };
  }

  if (!on) return null;
  return (
    <div
      ref={layerRef}
      className={"comment-layer measured-block stack gap-2" + (single ? " is-single" : "")}
      role="complementary"
      aria-label="Comments"
      onKeyDown={(event) => {
        // A text box has its own Escape (it never gets here); a letter being composed keeps it.
        if (event.key !== "Escape" || event.defaultPrevented || event.nativeEvent.isComposing || event.keyCode === 229) return;
        event.preventDefault();
        event.stopPropagation();
        leaveCard((event.target as Element).closest<HTMLElement>("[data-comment]")?.dataset.comment);
      }}
      style={{ "--measured-top": `${places?.top ?? 0}px`, "--measured-left": `${places ? places.right + FLOAT_GAP : 0}px`, "--measured-width": `${width}px`, "--measured-height": `${end}px`, "--measured-pane": `${scroll.current.height - top - gap}px` } as CSSProperties}
    >
      {fixed && (
        <div ref={fixedRef} className="stack gap-2">
          {resolved > 0 && (
            <div role="list"><CheckboxListRow grip="none" label={`Show resolved (${resolved})`} checked={showResolved} onChange={setShowResolved} /></div>
          )}
          {deleted.length > 0 && <DeletedComments comments={deleted} act={act} />}
        </div>
      )}
      {single && <SingleCard open={open} box={last.current.box} top={top} onDismiss={last.current.dismiss} onEscape={last.current.escape}>{last.current.content}</SingleCard>}
      {drawn.map(({ want: _want, ...card }) => <CommentCard key={card.id} {...card} />)}
      {unmeasured.length > 0 && <MeasureCards boxRef={measureRef} cards={unmeasured} />}
    </div>
  );
});

/**
 * The words of a comment or of the draft as a box in the scrolled content, under the column's top; null: not found, or
 * so many lines that neither under nor over them is there sure to be room for a card.
 */
function wordsBox(editors: Editors, id: string, scroller: HTMLElement, columnTop: number): WordsBox {
  const { draft } = getCommentView();
  for (const [entryId, editor] of Object.entries(editors)) {
    if (!editor || editor.isDestroyed || !drawnIn(editor)) continue;
    const words = draft?.id === id
      ? (draft.entryId === entryId ? draft.anchor : undefined)
      : commentHighlightsKey.getState(editor.state)?.find((mark) => mark.id === id);
    if (!words) continue;
    const size = editor.state.doc.content.size;
    const a = editor.view.coordsAtPos(Math.min(words.from, size)), b = editor.view.coordsAtPos(Math.min(words.to, size), -1);
    const at = drawnBox(editor.view.dom, { left: Math.min(a.left, b.left), right: Math.max(a.right, b.right), top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom) });
    if (at.bottom - at.top > scroller.clientHeight / 3) return null;
    const pane = scroller.getBoundingClientRect();
    const left = at.left - pane.left + scroller.scrollLeft;
    return {
      left, top: at.top - pane.top + scroller.scrollTop - columnTop, width: at.right - at.left, height: at.bottom - at.top,
      // It starts where the words do if it fits from there; else it ends where they do, and the Popover moves it inside.
      end: left + CARD_SLIM + FLOAT_GAP > scroller.scrollLeft + scroller.clientWidth,
    };
  }
  return null;
}

const cardOf = (layer: HTMLElement | null, id: string) => {
  const own = `[data-comment="${CSS.escape(id)}"]`; // an id comes from a file: a quote in it is only a letter
  return layer?.querySelector<HTMLElement>(`:scope > ${own}, :scope > :not(.comment-measure) ${own}`) ?? null;
};

const toText = (editor: Editor | null | undefined) => {
  if (editor && !editor.isDestroyed) focusMounted(editor);
};

function actions(
  now: RefObject<{ ctx: AppContext | null; editors: Editors }>,
  layer: RefObject<HTMLElement | null>,
  focusNext: RefObject<string | null>,
): CommentActions {
  const draftOf = (id: string) => {
    const { draft } = getCommentView();
    return draft?.id === id ? draft : null;
  };
  const change = (label: string, edit: Parameters<AppContext["mutate"]>[0]) => now.current.ctx?.mutate(edit, { label, undo: true, discrete: true }) ?? null;
  /** A card goes: the keyboard, if it was on it, goes to the next one, or to the one before. */
  const leave = (id: string) => {
    const all = [...(layer.current?.querySelectorAll<HTMLElement>("[data-comment]") ?? [])];
    const at = all.findIndex((el) => el.dataset.comment === id);
    if (all[at]?.contains(document.activeElement)) focusNext.current = (all[at + 1] ?? all[at - 1])?.dataset.comment ?? null;
  };
  const savedOf = (id: string) => now.current.ctx?.project?.annotations?.find((a) => a.id === id);
  const takenOf = (id: string) => {
    const p = now.current.ctx?.project;
    return p ? takenAway(p.id, p.annotations).find((a) => a.id === id) : undefined;
  };
  const close = (id: string) => {
    const saved = savedOf(id);
    setEdit(id, undefined);
    if (saved && hasCard(saved)) focusNext.current = id;
    else leave(id);
  };
  return {
    choose: selectComment,
    tick(id, resolved) {
      if (!hasCard({ id, resolved })) leave(id);
      change(resolved ? COMMENT_LABELS.resolve : COMMENT_LABELS.reopen, (p) => setResolved(p, id, resolved));
      if (getCommentView().selectedId === id) selectComment(null);
    },
    remove(id) {
      leave(id);
      const stepId = change(COMMENT_LABELS.delete, (p) => deleteComment(p, id));
      if (stepId !== null) now.current.ctx?.notifyUndo("Comment deleted.", stepId);
      if (getCommentView().selectedId === id) selectComment(null);
    },
    type(id, text) {
      if (draftOf(id)) return setDraftText(text ?? "");
      if (text === null) focusNext.current = id;
      setEdit(id, text);
    },
    save(id) {
      const draft = draftOf(id);
      const old = savedOf(id)?.text;
      const text = draft ? draft.text : editOf(getCommentView().edits, id) ?? old;
      if (!text?.trim()) return;
      const taken = draft ? undefined : takenOf(id);
      if (taken) {
        // It comes back under the words that are typed. A change that was refused leaves them in the card.
        if (change(COMMENT_LABELS.add, (p) => putBackComment(p, { ...taken, text })) === null) return;
        setEdit(id, undefined);
        focusNext.current = id;
        selectComment(id);
        return;
      }
      if (!draft) {
        if (old === text || change(COMMENT_LABELS.edit, (p) => editComment(p, id, text)) !== null) close(id);
        return;
      }
      const { entryId, quote } = draft;
      const editor = now.current.editors[entryId];
      const anchor = editor && draftAnchorIn(draft, editor.state.doc);
      if (!anchor) return; // the card says what to do
      // A change that was refused (edits are held) leaves the text where it is.
      if (change(COMMENT_LABELS.add, (p) => addComment(p, { id, entryId, quote, text, anchor: { ...anchor, entryRevision: revisionOf(p, entryId) } })) === null) return;
      endDraft();
      toText(editor);
    },
    cancel(id) {
      const draft = draftOf(id);
      if (!draft) {
        const gone = !savedOf(id);
        close(id);
        // Taken away and now dropped: nothing of it is left, so the keyboard goes to the text, as after a draft.
        if (gone && !focusNext.current) toText(now.current.ctx?.editor);
        return;
      }
      endDraft();
      toText(now.current.editors[draft.entryId]);
    },
    attach(id) {
      const { ctx, editors } = now.current;
      const { project, editor } = ctx ?? {};
      if (!project || !editor) return;
      const entryId = Object.keys(editors).find((key) => editors[key] === editor) ?? ctx!.activeEntryId;
      const { from, to } = editor.state.selection;
      const quote = editor.state.doc.textBetween(from, to, "\n");
      const anchor = entryId && createCommentAnchor(editor.state.doc, from, to, revisionOf(project, entryId));
      if (!anchor) return;
      if (draftOf(id)) {
        setDraftPlace({ entryId, quote, anchor });
        focusNext.current = id;
        return;
      }
      const step = change(COMMENT_LABELS.attach, (p) => {
        // The writer chose new words: what was remembered of the old ones goes (K7.2), unless a hold refused the change.
        const old = p.annotations?.find((a) => a.id === id)?.entryId;
        if (old) forget(p.id, old, id);
        return reattachComment(p, id, entryId, quote, { ...anchor, entryRevision: revisionOf(p, entryId) });
      });
      // Its card stands beside the words now: they may have been scrolled away since they were chosen.
      if (step !== null) followCaret(editor);
    },
    hasWords() {
      const editor = now.current.ctx?.editor;
      if (!editor || editor.isDestroyed) return false;
      const { doc, selection } = editor.state;
      return !!doc.textBetween(selection.from, selection.to, "\n"); // a picture alone has none
    },
  };
}

const revisionOf = (p: NonNullable<AppContext["project"]>, entryId: string) => p.entries.find((e) => e.id === entryId)?.contentRevision ?? 0;

/**
 * No section is left (K8.2, K8.4): no page to stand beside, so what comment view holds stands under the button that
 * makes one -- the card of the deleted sections, the unsaved comment, and what was typed for a comment taken away.
 */
export function CommentsWithoutPage() {
  const ctx = useOptionalAppContext();
  const { on, selectedId, draft, showResolved, ask } = useCommentView();
  const [focused] = useSetting(focusMode);
  const project = ctx?.project ?? null;
  const layerRef = useRef<HTMLDivElement>(null);
  const focusNext = useRef<string | null>(null);
  const now = useRef<{ ctx: AppContext | null; editors: Editors }>({ ctx, editors: {} });
  now.current = { ctx, editors: {} };
  const act = useMemo(() => actions(now, layerRef, focusNext), []);
  useOwnCards(project);
  useCardKeyboard(layerRef, focusNext, ask);
  if (!project || !on) return null;
  const deleted = deletedCards(project, selectedId);
  const resolved = focused ? 0 : resolvedCount(project);
  const orphan = draft?.projectId === project.id && !project.entries.some((e) => e.id === draft.entryId) ? draft : null;
  const cards = [
    ...(orphan ? [{ ...draftCard(orphan, act), line: ORPHAN, attach: true }] : []),
    ...takenAway(project.id, project.annotations).map((was) => takenCard(was, act)),
  ];
  return (
    <div ref={layerRef} className="comments-alone panel choice-list gap-2" role="complementary" aria-label="Comments" style={{ "--measured-width": `${CARD_MIN}px` } as CSSProperties}>
      {resolved > 0 && (
        <div role="list"><CheckboxListRow grip="none" label={`Show resolved (${resolved})`} checked={showResolved} onChange={setShowResolved} /></div>
      )}
      {deleted.length > 0 && <DeletedComments comments={deleted} act={act} />}
      {cards.map((card) => <CommentCard key={card.id} {...card} held={false} />)}
    </div>
  );
}

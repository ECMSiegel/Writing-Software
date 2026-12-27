// Mouse and key handlers of page view: clicking a spacer, right-clicking in a table cell,
// Up/Down across a page gap, Backspace/Delete across a page break.
import { Selection, TextSelection, type EditorState } from "@tiptap/pm/state";
import type { ResolvedPos } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import { reportsUnzoomedRects, totalZoom } from "../components/floating";
import { paginationKey } from "./pageState";
import { copiedRows } from "./pageSpacers";

/** Click on a spacer: above the page's lower edge = end of that page, else the next page's start. */
export function clickSpacer(view: EditorView, event: MouseEvent) {
  const spacer = (event.target as Element | null)?.closest?.(".page-spacer");
  if (!(spacer instanceof HTMLElement) || !view.dom.contains(spacer))
    return false;
  const boundary =
    paginationKey.getState(view.state)?.boundaries[Number(spacer.dataset.index)];
  if (!boundary) return false;
  const rect = spacer.getBoundingClientRect();
  // clientY is drawn px. Native WebKit reports rects inside the zoomed page in drawn / zoom
  // (OF7), so bring the spacer's top and height to drawn px first (Chromium: scale is 1).
  const scale = reportsUnzoomedRects() ? totalZoom(spacer) : 1;
  const rectTop = rect.top * scale;
  const rectHeight = rect.height * scale;
  const height = parseFloat(spacer.style.height) || rect.height || 1;
  const local = (event.clientY - rectTop) * (height / (rectHeight || height));
  const before = local < Number(spacer.dataset.split);
  // Inside a paragraph the page's last line ends at the same position the next
  // page's first line starts, and the caret there is drawn on the next page;
  // one character back keeps it on the page that was clicked.
  const $pos = view.state.doc.resolve(
    before && boundary.inline ? Math.max(boundary.pos - 1, view.state.doc.resolve(boundary.pos).start()) : boundary.pos,
  );
  const target = Selection.near($pos, before ? -1 : 1);
  const selection =
    event.shiftKey && target instanceof TextSelection
      ? TextSelection.create(
          view.state.doc,
          view.state.selection.anchor,
          target.head,
        )
      : target;
  event.preventDefault();
  view.focus();
  view.dispatch(view.state.tr.setSelection(selection).scrollIntoView());
  return true;
}

/**
 * A press on the drawn copy of a table's header row (RP-11): the caret goes into the real header cell of that column, at
 * the same place in its words. WebKit otherwise puts its caret in the copy, and what is typed there goes nowhere.
 */
export function clickHeaderCopy(view: EditorView, event: MouseEvent) {
  if (event.button !== 0) return false;
  for (const row of view.dom.querySelectorAll<HTMLElement>("tr.page-repeat")) {
    // The copy takes no pointer, so the press is found by its box (drawn px, as in clickSpacer).
    const scale = reportsUnzoomedRects() ? totalZoom(row) : 1;
    const holds = (el: Element) => {
      const r = el.getBoundingClientRect();
      return event.clientX >= r.left * scale && event.clientX < r.right * scale && event.clientY >= r.top * scale && event.clientY < r.bottom * scale;
    };
    const at = Array.from(row.children).findIndex(holds);
    const source = at < 0 ? undefined : (copiedRows.get(row)?.()?.children[at] as HTMLElement | undefined);
    if (!source) continue;
    // The place in the copy's words: the copy takes the pointer for this one look.
    const { pointerEvents, userSelect } = row.style;
    row.style.pointerEvents = "auto";
    row.style.userSelect = "text";
    const range = document.caretRangeFromPoint?.(event.clientX, event.clientY);
    Object.assign(row.style, { pointerEvents, userSelect });
    // The same place in the real cell, which the copy was made from node by node.
    const path: number[] = [];
    let node: Node | null = range?.startContainer ?? null;
    for (; node && node !== row.children[at]; node = node.parentNode) path.unshift(Array.prototype.indexOf.call(node.parentNode?.childNodes ?? [], node));
    let target: Node | undefined = node ? source : undefined;
    for (const i of path) target = target?.childNodes[i];
    const pos = target && range && path.length ? view.posAtDOM(target, range.startOffset) : view.posAtDOM(source, source.childNodes.length);
    const head = Selection.near(view.state.doc.resolve(pos), -1);
    const selection = event.shiftKey && head instanceof TextSelection
      ? TextSelection.create(view.state.doc, view.state.selection.anchor, head.head)
      : head;
    event.preventDefault();
    view.focus();
    view.dispatch(view.state.tr.setSelection(selection));
    return true;
  }
  return false;
}

/** Where a table right-click lands. Under native WebKit zoom, posAtCoords compares unzoomed block
 * rects with drawn px and answers "after the table" (OF7), so when it misses the cell the clicked
 * cell's own start is used. Chromium and zoom 1 keep the old rule (posAtCoords, else the cell). */
export function menuPositionInCell(view: EditorView, cell: Element, x: number, y: number, inCell: ($pos: ResolvedPos) => boolean): number {
  const at = view.posAtCoords({ left: x, top: y })?.pos;
  if (at == null) return view.posAtDOM(cell, 0);
  if (reportsUnzoomedRects() && totalZoom(cell) !== 1 && !inCell(view.state.doc.resolve(at))) return view.posAtDOM(cell, 0);
  return at;
}

/**
 * Client rectangle of the character after `pos`, if it is text. At a mark or
 * spacer boundary the DOM position is between elements, so the first text
 * after it (outside widgets and atoms) is used.
 */
export function charRect(view: EditorView, pos: number) {
  let { node, offset } = view.domAtPos(pos, 1);
  if (node.nodeType !== Node.TEXT_NODE || offset >= (node as Text).data.length) {
    const block = view.domAtPos(view.state.doc.resolve(pos).start()).node;
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    const start = node.nodeType === Node.TEXT_NODE ? node : node.childNodes[offset] ?? null;
    let text: Node | null = null;
    if (start) {
      walker.currentNode = start;
      text = start.nodeType === Node.TEXT_NODE && start !== node ? start : walker.nextNode();
    } else if (node !== block) {
      walker.currentNode = node;
      text = walker.nextNode();
      while (text && node.contains(text)) text = walker.nextNode();
    }
    while (text && text.parentElement?.closest('[contenteditable="false"]'))
      text = walker.nextNode();
    if (!text || !(text as Text).data.length) return null;
    node = text;
    offset = 0;
  }
  const range = document.createRange();
  range.setStart(node, offset);
  range.setEnd(node, offset + 1);
  const rects = range.getClientRects();
  return rects[rects.length - 1] ?? null;
}

const isModifier = (key: string) => key === "Shift" || key === "Control" || key === "Alt" || key === "Meta";
const plainVertical = (event: KeyboardEvent) =>
  (event.key === "ArrowUp" || event.key === "ArrowDown") && !event.altKey && !event.metaKey && !event.ctrlKey;

/**
 * The goal column after a key. A vertical key keeps the column of the first vertical key of a run
 * (`previous`) unless the selection was changed by something else; any other key, and a vertical key
 * with Alt, Meta or Control held (`modified`), forgets it (a bare modifier key does not).
 */
export function nextGoal(previous: number | null, key: string, selectionChanged: boolean, x: number, modified = false): number | null {
  if (isModifier(key)) return previous;
  if ((key !== "ArrowUp" && key !== "ArrowDown") || modified) return null;
  return selectionChanged || previous === null ? x : previous;
}

/**
 * Each view's goal column (`x`, the column its run of Up/Down keys started at). `expectMove`: the last
 * key was a plain or Shift vertical key and its one selection move (the browser's or arrowAcrossGap's)
 * has not arrived yet; `changed`: the selection changed in some other way since the last key.
 */
type Goal = { x: number | null; expectMove: boolean; changed: boolean; event: KeyboardEvent | null };
const goalX = new WeakMap<EditorView, Goal>();

function goalOf(view: EditorView): Goal {
  const known = goalX.get(view);
  if (known) return known;
  const goal: Goal = { x: null, expectMove: false, changed: false, event: null };
  goalX.set(view, goal);
  view.dom.addEventListener("mousedown", () => { goal.x = null; goal.expectMove = false; }, true);
  // Keys a plugin that runs earlier consumes never reach the key handlers below. Plain Up/Down are
  // left to arrowAcrossGap, which runs after ProseMirror has read a pending selection change (a click).
  view.dom.addEventListener("keydown", (event) => { if (!plainVertical(event)) noteKey(view, event); }, true);
  return goal;
}

/** The goal after a key, worked out once per key event (the capture listener and arrowAcrossGap call it). */
function noteKey(view: EditorView, event: KeyboardEvent) {
  const goal = goalOf(view);
  if (goal.event === event) return goal;
  goal.event = event;
  const modified = event.altKey || event.metaKey || event.ctrlKey;
  const vertical = plainVertical(event);
  const x = vertical && (goal.changed || goal.x === null) ? view.coordsAtPos(view.state.selection.head).left : 0;
  goal.x = nextGoal(goal.x, event.key, goal.changed, x, modified);
  if (isModifier(event.key)) return goal;
  goal.changed = false;
  goal.expectMove = vertical;
  return goal;
}

/** Plugin view update: a selection change other than the one move a vertical key makes forgets the column. */
export function noteSelection(view: EditorView, prev: EditorState) {
  const goal = goalX.get(view);
  if (!goal || view.state.selection.eq(prev.selection)) return;
  if (goal.expectMove) goal.expectMove = false;
  else goal.changed = true;
}

/**
 * Up or Down from a line next to a page gap moves to the nearest line across
 * the gap. WebKit's own line movement skips page 1's last line when it moves
 * up from page 2's first line, so the plugin moves the caret itself there.
 * Down onto a blank line between two soft line breaks is made here too, wherever it stands.
 */
export function arrowAcrossGap(view: EditorView, event: KeyboardEvent) {
  const up = event.key === "ArrowUp";
  const column = noteKey(view, event).x;
  if ((!up && event.key !== "ArrowDown") || event.altKey || event.metaKey || event.ctrlKey) return false;
  const { selection, doc } = view.state;
  if (!(selection instanceof TextSelection)) return false;
  // From the end of a line, ProseMirror passes every blank line between soft breaks below it, at a gap or not: step onto it here.
  const { $head } = selection;
  const isBreak = (i: number) => $head.parent.maybeChild(i)?.type.name === "hardBreak";
  if (!up && (selection.empty || event.shiftKey) && isBreak($head.index()) && isBreak($head.index() + 1)) {
    const blank = $head.pos + 1;
    view.dispatch(view.state.tr.setSelection(TextSelection.create(doc, event.shiftKey ? selection.anchor : blank, blank)).scrollIntoView());
    return true;
  }
  const caret = view.coordsAtPos(selection.head);
  const line = caret.bottom - caret.top;
  for (const spacer of view.dom.querySelectorAll<HTMLElement>(".page-spacer")) {
    // A break between table rows is not a gap between two blocks: the table plugin moves the caret
    // and the cell selection by document order (Shift+Down keeps the selection's start).
    if (spacer.tagName === "TR") continue;
    const rect = spacer.getBoundingClientRect();
    if (!rect.height) continue;
    const prev = spacer.dataset.inline ? null : spacer.previousElementSibling;
    // Bottom of the last line above the gap, top of the first line below it.
    const next = spacer.dataset.inline ? null : spacer.nextElementSibling;
    const above = prev instanceof HTMLElement ? prev.getBoundingClientRect().bottom : rect.top;
    const below = next instanceof HTMLElement ? next.getBoundingClientRect().top : rect.bottom;
    let y: number | null = null;
    if (up && caret.top >= below - 1 && caret.top - below < line) y = above - 2;
    else if (!up && caret.bottom <= above + 1 && above - caret.bottom < line) y = below + 2;
    if (y === null) continue;
    const found = view.posAtCoords({ left: column ?? caret.left, top: y });
    if (!found) return false;
    let pos = found.pos;
    // WebKit answers a blank Shift+Return line above the gap with the place past its break, which is drawn below.
    if (up && doc.resolve(pos).nodeBefore?.type.name === "hardBreak" && view.coordsAtPos(pos).top >= below - 1) pos -= 1;
    // Only the letters beside that position count: on a blank line charRect would answer with a later line's.
    const { nodeBefore, nodeAfter } = doc.resolve(pos);
    const end = nodeBefore?.isText && typeof view.domAtPos === "function" ? charRect(view, pos - 1) : null;
    const start = nodeAfter?.isText && typeof view.domAtPos === "function" ? charRect(view, pos) : null;
    const hit = end && start
      ? (Math.abs(y - (end.top + end.bottom) / 2) < Math.abs(y - (start.top + start.bottom) / 2) ? end : start)
      : end ?? start;
    if (hit) {
      y = (hit.top + hit.bottom) / 2;
      pos = view.posAtCoords({ left: column ?? caret.left, top: y })?.pos ?? pos;
    }
    const $found = doc.resolve(pos);
    if ($found.parent.inlineContent && pos > $found.start() && pos < $found.end()) {
      // A position where a line wraps (or a page breaks inside a paragraph) is
      // drawn at the start of the lower line; one character back when the
      // target is the upper line (the line of the character before it).
      const end = charRect(view, pos - 1);
      const start = charRect(view, pos);
      if (end && start && end.top !== start.top && Math.abs(y - (end.top + end.bottom) / 2) < Math.abs(y - (start.top + start.bottom) / 2))
        pos -= 1;
    }
    const $pos = doc.resolve(pos);
    const target =
      event.shiftKey && $pos.parent.inlineContent
        ? TextSelection.create(doc, selection.anchor, pos)
        : Selection.near($pos, up ? -1 : 1);
    view.dispatch(view.state.tr.setSelection(target).scrollIntoView());
    return true;
  }
  return false;
}

/**
 * Backspace at the start of the paragraph after a page break, or Delete at the
 * end of the one before it, removes the break (as in Word). ProseMirror would
 * first select the break node, which page view draws as nothing, so the caret
 * seemed to vanish. Page view only: continuous view draws the break. Also from the first
 * (last) paragraph of a quote or list item that follows (precedes) the break.
 */
export function deleteAcrossBreak(view: EditorView, event: KeyboardEvent) {
  const back = event.key === "Backspace";
  if ((!back && event.key !== "Delete") || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey)
    return false;
  if (!view.dom.closest(".is-paged")) return false;
  const { selection, doc } = view.state;
  if (!(selection instanceof TextSelection) || !selection.empty) return false;
  const $head = selection.$head;
  if (!$head.parent.isTextblock || $head.depth < 1) return false;
  if (back ? $head.parentOffset !== 0 : $head.parentOffset !== $head.parent.content.size)
    return false;
  // The textblock may be the first (last) child of a quote or list item: the break is a sibling of
  // the outermost such wrapper, so walk up while the node sits on that edge, down to the top level.
  let depth = $head.depth;
  while (depth > 1 && (back ? $head.index(depth - 1) === 0 : $head.index(depth - 1) === $head.node(depth - 1).childCount - 1))
    depth -= 1;
  const edge = back ? $head.before(depth) : $head.after(depth);
  const $edge = doc.resolve(edge);
  const node = back ? $edge.nodeBefore : $edge.nodeAfter;
  if (!node || node.type.name !== "pageBreak") return false;
  const from = back ? edge - node.nodeSize : edge;
  const goal = goalX.get(view);
  if (goal) goal.x = null; // Up/Down forget their column
  view.dispatch(view.state.tr.delete(from, from + node.nodeSize).scrollIntoView());
  return true;
}

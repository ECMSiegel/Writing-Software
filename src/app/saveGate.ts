import type { SaveQueue } from "../save-queue";

// "Is everything saved?" has one awaited answer. Whoever is about to reload, replace, remove or hand
// over the page does, in this order: hold edits, save everything, and go on only when the answer is `saved`.
// Every way out that does not reload or close the page calls the release.

export const STILL_TYPING = "Finish the letter you are typing, then try again.";
/** How long a hold waits for a letter that is being composed. */
const COMPOSE_WAIT_MS = 1_500;
/** The editor has a letter in the document up to 20 ms after it shows, or after its composition ends. */
const LETTER_LANDS_MS = 30;
/** The keys that change a text: one character (with Option too), an accent waiting for its letter, and these three. */
const TYPES = /^(.|Dead|Enter|Backspace|Delete)$/u;
/** The keys that change it with Cmd: paste, cut, a line break, and the two that erase. */
const TYPES_WITH_CMD = /^(v|x|enter|backspace|delete)$/;

export type SaveSource = {
  queue: Pick<SaveQueue, "settled">;
  /** Every open project, on screen or not. */
  open: () => { id: string; title: string }[];
  /** Told once after a hold, when changes were refused during it. */
  refused?: (count: number) => void;
};
let source: SaveSource | null = null;
export function registerSaveSource(next: SaveSource): () => void {
  source = next;
  return () => {
    if (source === next) source = null;
  };
}

/** Whether the project is open in a tab now. The stored list of tabs may be older: a full browser refuses a new one. */
export const isOpenInTab = (id: string): boolean => !!source?.open().some((p) => p.id === id);

export const NOT_SAVED_YET = "has changes that are not saved yet.";

/** Saves what is unsaved and says whether all of it is safe, or the ids of the projects (`unsaved`) that are not. It has no
 *  timeout: each caller shows its own wait. */
export async function saveEverything(): Promise<
  { saved: true; revisions: Record<string, number> } | { saved: false; message: string; unsaved: string[] }
> {
  // No editor, so nothing to save: the gate page.
  if (!source) return { saved: true, revisions: {} };
  const open = source.open();
  const answer = await source.queue.settled(open.map((p) => p.id));
  if (answer.ok) return { saved: true, revisions: answer.revisions };
  // One sentence for each project; the queue names what failed first.
  const said = new Map<string, string>();
  for (const { id, reason, error, title } of answer.problems) {
    if (said.has(id)) continue;
    const name = open.find((p) => p.id === id)?.title ?? title;
    const quoted = name ? `“${name}”` : "a project that is no longer open";
    said.set(
      id,
      reason === "failed"
        ? `Your writing in ${quoted} could not be saved: ${(error ?? "unknown error").replace(/\.$/, "")}.`
        : `${quoted[0].toUpperCase()}${quoted.slice(1)} ${NOT_SAVED_YET}`,
    );
  }
  return { saved: false, message: [...said.values()].join(" "), unsaved: [...said.keys()] };
}

type Target = { isConnected: boolean; tagName?: string } | null;
type Key = Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey">;
type Focusable = { focus(o?: object): void; blur?(): void; matches?(selector: string): boolean; isConnected: boolean };
export type GateDom = {
  root: () => { setAttribute(n: string, v: string): void; removeAttribute(n: string): void } | null;
  active: () => Focusable | null;
  /** Remembers what is selected in this element; the answer puts it back where it still can. */
  selection: (el: Focusable) => () => void;
  listen: (type: "compositionstart" | "compositionend" | "keydown", fn: (target: Target, key: Key) => void) => () => void;
};
const page: GateDom = {
  root: () => document.getElementById("root"),
  active: () => document.activeElement as HTMLElement | null,
  selection: (el) => {
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      const { selectionStart: from, selectionEnd: to, selectionDirection: way } = el;
      return () => {
        // Null: a kind of field that tells no selection and takes none.
        if (from !== null && (el.selectionStart !== from || el.selectionEnd !== to))
          el.setSelectionRange(from, to, way ?? undefined);
      };
    }
    const s = document.getSelection();
    if (!s) return () => {};
    const { anchorNode, anchorOffset, focusNode, focusOffset } = s;
    const there = (node: Node | null, at: number): node is Node =>
      !!node?.isConnected && at <= (node.nodeValue ?? node.childNodes).length;
    return () => {
      const same =
        s.anchorNode === anchorNode && s.anchorOffset === anchorOffset &&
        s.focusNode === focusNode && s.focusOffset === focusOffset;
      if (!same && there(anchorNode, anchorOffset) && there(focusNode, focusOffset))
        s.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset);
    };
  },
  listen: (type, fn) => {
    if (typeof document === "undefined") return () => {};
    const heard = (e: Event) => fn(e.target as Element | null, e as KeyboardEvent);
    document.addEventListener(type, heard, true);
    return () => document.removeEventListener(type, heard, true);
  },
};

let dom = page;
let unlisten: (() => void)[] = [];
let composing: Target = null;
/** Set from the end of a composition until its letter is in the document. */
let landing: ReturnType<typeof setTimeout> | undefined;
/** A waiting hold looks again when a composition starts or its letter has landed. */
const waiting = new Set<() => void>();
let holds = 0;
let refused = 0;
let focused: Focusable | null = null;
/** Puts back what was selected there, when it takes writing. */
let reselect: (() => void) | null = null;
/** What the hold took the focus from: a place that takes writing, and whether Tab indents in it. */
let writing = { any: false, tab: false };

// An element that has left the page ends no composition any more.
export const isComposing = () => !!composing?.isConnected;
const look = () => {
  for (const again of [...waiting]) again();
};
function watch(next: GateDom) {
  for (const off of unlisten) off();
  clearTimeout(landing);
  dom = next;
  composing = focused = reselect = null;
  landing = undefined;
  holds = refused = 0;
  waiting.clear();
  unlisten = [
    dom.listen("compositionstart", (target) => {
      clearTimeout(landing);
      landing = undefined;
      composing = target;
      look();
    }),
    dom.listen("compositionend", () => {
      composing = null;
      clearTimeout(landing);
      landing = setTimeout(() => {
        landing = undefined;
        look();
      }, LETTER_LANDS_MS);
    }),
    // The held page is inert, so a key that would have typed goes to the body and nowhere else: a refused edit too,
    // when the focus was in a place that takes writing. Only the writing editor takes Tab, which indents there.
    dom.listen("keydown", (target, { key, metaKey, ctrlKey }) => {
      if (!holds || !writing.any || target?.tagName !== "BODY" || ctrlKey) return;
      if (metaKey ? TYPES_WITH_CMD.test(key.toLowerCase()) : TYPES.test(key) || (writing.tab && key === "Tab"))
        noteRefusedEdit();
    }),
  ];
}
watch(page);
export const setGateDomForTesting = (next: GateDom | null): void => watch(next ?? page);

export const editsHeld = (): boolean => holds > 0;
export function noteRefusedEdit(): void {
  refused += 1;
}

function take(): () => void {
  if (!holds) {
    focused = dom.active();
    writing = { any: !!focused?.matches?.(":read-write"), tab: !!focused?.matches?.(".writing-surface") };
    reselect = focused && writing.any ? dom.selection(focused) : null;
    // Before anything is refused: a field that keeps its text when it loses focus (a rename) still gets it in.
    focused?.blur?.();
    dom.root()?.setAttribute("inert", "");
  }
  holds += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holds -= 1;
    if (holds) return;
    dom.root()?.removeAttribute("inert");
    const [back, select, count] = [focused, reselect, refused];
    focused = reselect = null;
    refused = 0;
    // Where the writer already is again, the caret is theirs.
    if (back?.isConnected && dom.active() !== back) {
      back.focus({ preventScroll: true });
      // At once: a browser may put the caret at the start, and the next letter would land there.
      select?.();
    }
    if (count) source?.refused?.(count);
  };
}

/**
 * Stops every change to the open projects until the release it answers with is called. It first rests, with the page
 * live, until a letter just typed or being composed is in the document; `null` means it was not in time
 * and nothing is held, now or later: say STILL_TYPING and stop.
 */
export async function holdEdits(): Promise<(() => void) | null> {
  const typing = () => isComposing() || landing !== undefined;
  if (!typing()) {
    // A letter just typed is on the screen before the editor has it: rest, with the page live, before the hold.
    await new Promise((landed) => setTimeout(landed, LETTER_LANDS_MS));
    if (!typing()) return take();
  }
  return new Promise((resolve) => {
    const from = performance.now();
    const answer = (hold: boolean) => {
      clearInterval(timer);
      waiting.delete(again);
      resolve(hold ? take() : null);
    };
    const again = () => {
      // A busy page can run a timer long after its time.
      if (performance.now() - from >= COMPOSE_WAIT_MS) answer(false);
      else if (!typing()) answer(true);
    };
    // Looked at in between too: no event tells that a composing element left the page.
    const timer = setInterval(again, LETTER_LANDS_MS);
    waiting.add(again);
  });
}

// For tests/save-gate.spec.ts: only when the page asked for it before it loaded.
if (typeof window !== "undefined" && (window as { __SAVE_GATE_TEST__?: unknown }).__SAVE_GATE_TEST__)
  (window as { __saveGate?: unknown }).__saveGate = { saveEverything, holdEdits, editsHeld };

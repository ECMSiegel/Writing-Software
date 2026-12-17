/** Where the caret goes in a revealed section: its start, its end, or the selection its editor already holds. */
export type RevealCaret = "start" | "end" | "keep";

/** One request, captured when it starts and checked again just before it acts. */
export type RevealRequest = { request: number; id: string; caret: RevealCaret; projectId: string; epoch: number };

/** Why a request ended without acting. */
export type RevealCancel = "superseded" | "deleted" | "mode" | "project" | "epoch";

export type RevealDeps<E> = {
  /** The open project's id and the live editor epoch, read at the moment of asking. */
  projectId: () => string;
  epoch: () => number;
  /** Whether `id` is still one of the mode's sections. */
  has: (id: string) => boolean;
  /** Keep `id` live (protected) until `release(id)`; each request releases only its own id. */
  makeLive: (id: string) => void;
  release: (id: string) => void;
  /** The mounted editor of `id`'s current live holder, looked up afresh each time; null while it has none. */
  editor: (id: string) => E | null;
  /** The pane's scroller, null until the shell hands it up (and after it unmounts). */
  scroller: () => { scrollToTop(id: string): void } | null;
  /** Puts the caret at the start, the end or the kept selection and focuses the editor without a native scroll. */
  place: (editor: E, caret: RevealCaret) => void;
  /** Makes `id` the caret's section. */
  onCaret: (id: string) => void;
};

/**
 * SC-23: bring a named section into view in "Scroll through sections", once. A request pins its section live, then
 * finishes as soon as both the section's editor and the scroller are registered: one scroll (the section's top to the
 * view's top), one placement, the caret moved, then the pin released (the caret's section is protected from then on).
 * A new request replaces the one before (releasing its pin). Every finish looks up the holder's editor and the
 * scroller afresh and checks the request's project, epoch and membership first; a stale request is cancelled and
 * a stale call (an older request number, or none pending) does nothing.
 */
export function createReveal<E>(deps: RevealDeps<E>) {
  let counter = 0;
  let current: RevealRequest | null = null;

  const cancel = (_reason: RevealCancel): boolean => {
    const req = current;
    if (!req) return false;
    current = null;
    deps.release(req.id);
    return true;
  };

  const tryFinish = (request: number): boolean => {
    const req = current;
    if (!req || req.request !== request) return false;
    const stale: RevealCancel | null =
      deps.projectId() !== req.projectId ? "project" : deps.epoch() !== req.epoch ? "epoch" : !deps.has(req.id) ? "deleted" : null;
    if (stale) {
      cancel(stale);
      return false;
    }
    const scroller = deps.scroller();
    const editor = deps.editor(req.id);
    if (!scroller || !editor) return false; // waits for the next registration
    current = null; // consumed before focus can come back into this object
    scroller.scrollToTop(req.id);
    deps.place(editor, req.caret);
    // The caret moves for this request only: a newer request started from inside the placement keeps its own.
    if (counter === req.request) deps.onCaret(req.id);
    deps.release(req.id);
    return true;
  };

  return {
    /** Starts a request for `id` in project `projectId` and tries it at once; returns its number. */
    start(id: string, caret: RevealCaret, projectId: string): number {
      cancel("superseded");
      const req: RevealRequest = { request: ++counter, id, caret, projectId, epoch: deps.epoch() };
      current = req;
      deps.makeLive(id);
      tryFinish(req.request);
      return req.request;
    },
    tryFinish,
    cancel,
    /** The request waiting for its editor or scroller, if any. */
    pending: (): RevealRequest | null => current,
  };
}

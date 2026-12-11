import type { Variant } from "./pageText";

/** A request to show a PDF at a page, optionally with a range of its text marked. Memory only, never saved. */
export type PdfJump = { holderId: string; page: number; mark?: { variant: Variant; start: number; end: number } };

const pending = new Map<string, PdfJump>();
const listeners = new Map<string, Set<() => void>>();

/** Asks the viewer of `jump.holderId` to go there: now if it is open, otherwise when it opens (`takePdfJump`). */
export function requestPdfJump(jump: PdfJump): void {
  pending.set(jump.holderId, jump);
  for (const listener of [...(listeners.get(jump.holderId) ?? [])]) listener();
}

/** The waiting request for a holder, once. */
export function takePdfJump(holderId: string): PdfJump | null {
  const jump = pending.get(holderId) ?? null;
  pending.delete(holderId);
  return jump;
}

/** Calls `listener` whenever a request for this holder arrives; the returned function stops it. */
export function subscribePdfJump(holderId: string, listener: () => void): () => void {
  let set = listeners.get(holderId);
  if (!set) listeners.set(holderId, (set = new Set()));
  set.add(listener);
  return () => {
    set.delete(listener);
    if (set.size === 0) listeners.delete(holderId);
  };
}

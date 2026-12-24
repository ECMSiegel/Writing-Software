// Whether Document setup is open, and where it was last asked to open. It takes the side panel's slot without
// changing what was asked for there (app/panelRequest.ts), so closing it gives that back as it was.
import { useLayoutEffect, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import type { SetupSection } from "../setup/DocumentSetupPanel";

/** `ask` goes up with every request, so the same one asked again is applied again. */
export type DocumentSetupState = { open: boolean; section?: SetupSection; field?: string; ask: number };

let state: DocumentSetupState = { open: false, ask: 0 };
/** What had the keyboard when setup was opened. */
let back: HTMLElement | null = null;
const listeners = new Set<() => void>();
const set = (next: DocumentSetupState) => {
  state = next;
  listeners.forEach((listener) => listener());
};
const focused = () => (typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null));

/** A writing editor was redrawn as another one (Scroll through sections, switched in setup or anywhere): the keyboard
 *  that was to go back to the first goes to the second. */
export function keyboardMoved(from: HTMLElement, to: HTMLElement) {
  if (back === from) back = to;
}

/** Opens setup, at a section and at a row's control when given; open already, it goes there. */
export function requestDocumentSetup(section?: SetupSection, field?: string) {
  const covers = !state.open && !field && !!focused()?.closest(".research-aside, .citation-card-float");
  if (!state.open) back = focused();
  set({ open: true, section, field, ask: state.ask + 1 });
  // The box that had the keyboard is out of sight now, and would leave it nowhere.
  if (covers) requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-label="Close Document setup"]')?.focus());
}

/** Closes setup. The keyboard goes back where it was, unless the writer has taken it elsewhere since. */
export function closeDocumentSetup(returnKeyboard = true) {
  if (!state.open) return;
  const at = focused();
  const held = returnKeyboard && typeof document !== "undefined" &&
    (!at || at === document.body || !!at.closest('[aria-label="Document setup"]'));
  if (!held) return set({ open: false, ask: state.ask });
  flushSync(() => set({ open: false, ask: state.ask }));
  if (back && back !== document.body && back.isConnected) back.focus({ preventScroll: true });
  // Opened by a click that gave nothing the keyboard (WebKit), or from something since gone: the icon.
  if (focused() === null || focused() === document.body) document.querySelector<HTMLElement>(".document-setup-button")?.focus({ preventScroll: true });
}

// A test asks for a row without moving the keyboard, which no control on screen can do (saveGate.ts, the same way).
if (typeof window !== "undefined" && (window as { __DOC_SETUP_TEST__?: unknown }).__DOC_SETUP_TEST__)
  (window as { __requestDocumentSetup?: unknown }).__requestDocumentSetup = requestDocumentSetup;

export const toggleDocumentSetup = () => (state.open ? closeDocumentSetup() : requestDocumentSetup());
export const isDocumentSetupOpen = () => state.open;

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** The setup state, for the project on screen: another project becoming the open one closes it. */
export function useDocumentSetup(project: string | undefined): DocumentSetupState {
  const now = useSyncExternalStore(subscribe, () => state);
  useLayoutEffect(() => () => closeDocumentSetup(false), [project]);
  return now;
}

// The one place that says whether the writer's latest input was a pointer or a key:
// a pointer may animate, a key never does. The Mac menu bar counts as a key (the page
// gets no keydown for a Mac accelerator). CSS reads it as `:root[data-input]`.
// No top-level window access: this module must import in Node.
import { prefersReducedMotion } from "./motion";

export type InputKind = "pointer" | "key";
export const POINTER_FRESH_MS = 1000;

let kind: InputKind = "key";
let at = 0;

function mark(): void {
  if (typeof document === "undefined") return;
  const { dataset } = document.documentElement;
  if (dataset.input !== kind) dataset.input = kind;
}

export function lastInput(): InputKind {
  return kind;
}

export function noteInput(next: InputKind): void {
  kind = next;
  at = performance.now();
  mark();
}

export function animatesNow(now = performance.now()): boolean {
  return kind === "pointer" && now - at < POINTER_FRESH_MS && !prefersReducedMotion();
}

export function installInputMode(): () => void {
  let seen: { x: number; y: number } | null = null;
  const pointer = (event: Event) => {
    const { screenX: x, screenY: y } = event as PointerEvent;
    seen = { x, y };
    noteInput("pointer");
  };
  const key = () => noteInput("key");
  // A move made by the layout shifting under a still pointer must not count. Movement
  // says so; where an engine reports none, the place on screen does.
  const move = (event: Event) => {
    const { movementX, movementY, screenX, screenY } = event as PointerEvent;
    if (movementX || movementY || (seen && (screenX !== seen.x || screenY !== seen.y))) pointer(event);
    else seen = { x: screenX, y: screenY };
  };
  const listeners = [["pointerdown", pointer], ["pointerup", pointer], ["keydown", key], ["pointermove", move]] as const;
  for (const [type, listener] of listeners) window.addEventListener(type, listener, { capture: true });
  mark();
  return () => {
    for (const [type, listener] of listeners) window.removeEventListener(type, listener, { capture: true });
  };
}

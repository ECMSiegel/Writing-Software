import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The hook is run by hand: `useEffect` keeps the effect and its dependencies, `useRef` is a plain box,
// and `window` is a small stand-in that records the listeners added and removed.
type Effect = { run: () => void | (() => void); deps: unknown[] };
let effects: Effect[] = [];
let refs: { current: unknown }[] = [];
let refAt = 0;
vi.mock("react", () => ({
  useEffect: (run: () => void | (() => void), deps: unknown[]) => { effects.push({ run, deps }); },
  useRef: (value: unknown) => (refs[refAt] ??= { current: value }, refs[refAt++]),
}));

import { useClearPicksOnEscape } from "./useClearPicksOnEscape";

type Listener = (event: unknown) => void;
// "window" holds the bubble listeners, "root" (document.documentElement) the capture ones.
let listeners: Map<string, Set<Listener>>;
const added: string[] = [];
const removed: string[] = [];
const place = (where: string, type: string) => `${where}:${type}`;

let mounted: { deps: unknown[]; cleanup: void | (() => void) } | null = null;

beforeEach(() => {
  effects = [];
  refs = [];
  mounted = null;
  listeners = new Map();
  added.length = 0;
  removed.length = 0;
  const target = (where: string) => ({
    addEventListener: (type: string, fn: Listener, capture?: boolean) => {
      const key = place(where, type) + (capture ? ":capture" : "");
      added.push(key);
      if (!listeners.has(key)) listeners.set(key, new Set());
      listeners.get(key)!.add(fn);
    },
    removeEventListener: (type: string, fn: Listener, capture?: boolean) => {
      const key = place(where, type) + (capture ? ":capture" : "");
      removed.push(key);
      listeners.get(key)?.delete(fn);
    },
  });
  vi.stubGlobal("window", target("window"));
  vi.stubGlobal("document", { documentElement: target("root") });
});
afterEach(() => vi.unstubAllGlobals());

/** One render of the hook, as React does it: the effect runs again (after the old cleanup) only when its dependencies changed. Returns the current cleanup. */
function render(count: number, clear: () => void) {
  effects = [];
  refAt = 0;
  useClearPicksOnEscape(count, clear);
  const next = effects[0];
  const same = mounted && JSON.stringify(mounted.deps) === JSON.stringify(next.deps);
  if (!same) {
    if (mounted && typeof mounted.cleanup === "function") mounted.cleanup();
    mounted = { deps: next.deps, cleanup: next.run() };
  }
  return mounted!.cleanup as (() => void) | undefined;
}

/** One key press as the browser delivers it: capture listeners, then (ProseMirror claims every Escape in the editor) bubble listeners. */
const press = (init: { key?: string; defaultPrevented?: boolean; inside?: string | null; editor?: boolean }) => {
  const inside = init.editor ? ".ProseMirror" : init.inside;
  const event = {
    key: init.key ?? "Escape",
    defaultPrevented: init.defaultPrevented ?? false,
    target: { closest: (selector: string) => (inside && selector.includes(inside) ? {} : null) },
  };
  for (const fn of listeners.get("root:keydown:capture") ?? []) fn(event);
  if (init.editor) event.defaultPrevented = true;
  for (const fn of listeners.get("window:keydown") ?? []) fn(event);
};

describe("useClearPicksOnEscape (ED-15)", () => {
  it("adds its keydown listeners (window, and the root's capture phase) only while something is picked, and removes them when the count returns to 0", () => {
    render(0, () => {});
    expect(added).toEqual([]);
    render(2, () => {});
    expect(added).toEqual(["window:keydown", "root:keydown:capture"]);
    render(3, () => {});
    expect(added).toHaveLength(2);
    render(0, () => {});
    expect(removed).toEqual(["window:keydown", "root:keydown:capture"]);
    expect(listeners.get("window:keydown")!.size).toBe(0);
    expect(listeners.get("root:keydown:capture")!.size).toBe(0);
  });

  it("clears the picks on Escape", () => {
    const clear = vi.fn();
    render(2, clear);
    press({});
    expect(clear).toHaveBeenCalledTimes(1);
  });

  it("ignores other keys", () => {
    const clear = vi.fn();
    render(2, clear);
    press({ key: "Enter" });
    press({ key: "a" });
    expect(clear).not.toHaveBeenCalled();
  });

  it("ignores an Escape that something already used (defaultPrevented)", () => {
    const clear = vi.fn();
    render(2, clear);
    press({ defaultPrevented: true });
    expect(clear).not.toHaveBeenCalled();
  });

  it("ignores an Escape inside a dialog, a menu, an input or a textarea", () => {
    const clear = vi.fn();
    render(2, clear);
    for (const inside of ['[role="dialog"]', '[role="menu"]', "input", "textarea"]) press({ inside });
    expect(clear).not.toHaveBeenCalled();
  });

  it("acts on an Escape in the editor even though ProseMirror has marked it handled by the time it bubbles (a contenteditable is not excluded)", () => {
    const clear = vi.fn();
    render(2, clear);
    press({ editor: true });
    expect(clear).toHaveBeenCalledTimes(1);
  });

  it("ignores an Escape in the editor that the Find bar already used before it reached the editor", () => {
    const clear = vi.fn();
    render(2, clear);
    press({ editor: true, defaultPrevented: true });
    expect(clear).not.toHaveBeenCalled();
  });

  it("calls the newest clear function without re-adding the listener", () => {
    const first = vi.fn();
    const second = vi.fn();
    render(2, first);
    render(2, second);
    press({});
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});

import { describe, expect, it } from "vitest";
import { focusByKey } from "./focusByKey";

// A stand-in element that records the focus options and blurs it is given; `active` and `ring` say whether it has
// focus already and whether that focus shows the ring.
function stub({ active = false, ring = false } = {}) {
  const calls: unknown[] = [];
  const doc: { activeElement: unknown } = { activeElement: null };
  const el = {
    ownerDocument: doc,
    matches: (selector: string) => selector === ":focus-visible" && ring,
    blur: () => calls.push("blur"),
    focus: (options?: unknown) => calls.push(options),
  };
  if (active) doc.activeElement = el;
  return { el: el as unknown as HTMLElement, calls };
}

describe("focusByKey", () => {
  it("asks for the keyboard ring", () => {
    const { el, calls } = stub();
    focusByKey(el);
    expect(calls).toEqual([{ focusVisible: true }]);
  });

  it("keeps preventScroll", () => {
    const { el, calls } = stub();
    focusByKey(el, { preventScroll: true });
    expect(calls).toEqual([{ preventScroll: true, focusVisible: true }]);
  });

  it("does nothing without an element", () => {
    expect(() => focusByKey(null)).not.toThrow();
    expect(() => focusByKey(undefined)).not.toThrow();
  });

  it("blurs an element that already has focus without its ring, then focuses it with the ring", () => {
    const { el, calls } = stub({ active: true });
    focusByKey(el);
    expect(calls).toEqual(["blur", { focusVisible: true }]);
  });

  it("does not blur an element whose focus already shows the ring", () => {
    const { el, calls } = stub({ active: true, ring: true });
    focusByKey(el);
    expect(calls).toEqual([{ focusVisible: true }]);
  });
});

import { describe, expect, it, vi } from "vitest";
import { installWebMenuGuard } from "./webMenu";

const SELECTOR = 'input, textarea, [contenteditable="true"], .ProseMirror';

function setup() {
  let handler: ((event: Event) => void) | undefined;
  const doc = {
    addEventListener: vi.fn((_type: string, fn: (event: Event) => void) => { handler = fn; }),
  };
  installWebMenuGuard(doc as never);
  return { doc, fire: (event: unknown) => handler!(event as Event) };
}

const event = (target: unknown, defaultPrevented = false) => ({ target, defaultPrevented, preventDefault: vi.fn() });

describe("installWebMenuGuard", () => {
  it("blocks the system menu on the desk, a gap or anything that is not text", () => {
    const { fire } = setup();
    const e = event({ tagName: "DIV", closest: () => null });
    fire(e);
    expect(e.preventDefault).toHaveBeenCalledOnce();
  });

  it("leaves the menu alone in a text field or the editor text (the spelling menu)", () => {
    const { fire } = setup();
    const e = event({ tagName: "P", closest: (selector: string) => (selector === SELECTOR ? {} : null) });
    fire(e);
    expect(e.preventDefault).not.toHaveBeenCalled();
  });

  it("still blocks it on a picture inside the editor", () => {
    const { fire } = setup();
    const e = event({ tagName: "IMG", closest: (selector: string) => (selector === SELECTOR ? {} : null) });
    fire(e);
    expect(e.preventDefault).toHaveBeenCalledOnce();
  });

  it("does nothing when the page already handled the right-click", () => {
    const { fire } = setup();
    const e = event({ tagName: "DIV", closest: () => null }, true);
    fire(e);
    expect(e.preventDefault).not.toHaveBeenCalled();
  });

  it("listens on the contextmenu event in the bubble phase", () => {
    const { doc } = setup();
    // No third argument: not the capture phase.
    expect(doc.addEventListener).toHaveBeenCalledWith("contextmenu", expect.any(Function));
  });
});

import { describe, expect, it, vi } from "vitest";
import { getAction } from "./registry";
import type { AppContext } from "./context";
import "./defs/view";

// MY63 (T425): Page view is an action with no default key, and it is off unless an editor is on screen.
describe("view.pageView", () => {
  it("is declared with the label the toolbar shows", () => {
    expect(getAction("view.pageView")?.label).toBe("Page view");
  });

  it("has no default key and is not fixed, so the person can bind one", () => {
    const action = getAction("view.pageView");
    expect(action?.defaultChord).toBeUndefined();
    expect(action?.fixedChord).toBeFalsy();
  });

  it("is enabled only when an editor is on screen", () => {
    const action = getAction("view.pageView")!;
    expect(action.enabled!({ writer: undefined } as unknown as AppContext)).toBe(false);
    expect(action.enabled!({ writer: { togglePageView: vi.fn() } } as unknown as AppContext)).toBe(true);
  });

  it("runs the writer's page view toggle", () => {
    const togglePageView = vi.fn();
    getAction("view.pageView")!.run({ writer: { togglePageView } } as unknown as AppContext);
    expect(togglePageView).toHaveBeenCalledTimes(1);
  });
});

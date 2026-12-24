import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { panelReducer, shownDestination, useStepAside, type Panel, type PanelEvent, type PanelState } from "./panelRequest";
import type { Destination } from "./destinations";

const at = (destination: Destination, request: Panel | null = null): PanelState => ({ destination, request });
/** What is on screen after these events. */
const after = (state: PanelState, ...events: PanelEvent[]) => shownDestination(events.reduce(panelReducer, state));

describe("panelReducer", () => {
  it("goes to a destination given as a value", () => {
    expect(panelReducer(at("manuscript"), { type: "go", to: "research" })).toEqual(at("research", "research"));
  });

  it("goes to a destination worked out from the old one", () => {
    const next = panelReducer(
      at("research", "research"),
      { type: "go", to: (old) => (old === "research" ? "fragments" : "manuscript") },
    );
    expect(next).toEqual(at("fragments", "fragments"));
  });

  it("closes the Research panel", () => {
    expect(panelReducer(at("research", "research"), { type: "close", panel: "research" })).toEqual(at("manuscript"));
  });

  it("closes the Fragment library", () => {
    expect(panelReducer(at("fragments", "fragments"), { type: "close", panel: "fragments" })).toEqual(at("manuscript"));
  });

  it("resets to the destination it is given", () => {
    expect(panelReducer(at("fragments", "fragments"), { type: "reset", to: "bibliography" })).toEqual(at("bibliography"));
  });

  it("returns the same state when nothing changes, so nothing is drawn again", () => {
    const state = at("manuscript", "research");
    expect(panelReducer(state, { type: "go", to: "manuscript" })).toBe(state);
    expect(panelReducer(state, { type: "reset", to: "manuscript", panel: "research" })).toBe(state);
  });

  // A7: what the writer asked for is kept apart from where the app is.
  it("keeps the panel when a page is shown, and gives the page the screen", () => {
    for (const page of ["contents", "bibliography", "comments", "read"]) {
      const there = panelReducer(at("research", "research"), { type: "go", to: page });
      expect(there).toEqual(at(page, "research"));
      expect(shownDestination(there)).toBe(page);
      expect(after(there, { type: "go", to: "manuscript" })).toBe("research");
    }
  });

  it("shows the panel beside a section and beside a fragment", () => {
    expect(after(at("research", "research"), { type: "go", to: "manuscript" })).toBe("research");
    expect(after(at("fragments", "fragments"), { type: "go", to: "fragment-editor" })).toBe("fragments");
    expect(after(at("manuscript"), { type: "go", to: "fragment-editor" })).toBe("fragment-editor");
  });

  it("replaces one panel by the other", () => {
    expect(after(at("research", "research"), { type: "go", to: "fragments" }, { type: "go", to: "manuscript" })).toBe("fragments");
  });

  it("changes nothing when the panel closed is not the one asked for", () => {
    const state = at("manuscript", "research");
    expect(panelReducer(state, { type: "close", panel: "fragments" })).toBe(state);
  });

  it("keeps the page when its panel is closed beside it", () => {
    expect(panelReducer(at("fragment-editor", "fragments"), { type: "close", panel: "fragments" })).toEqual(at("fragment-editor"));
  });

  it("ends only the request when that is all that changes", () => {
    expect(panelReducer(at("manuscript", "research"), { type: "close", panel: "research" })).toEqual(at("manuscript"));
  });

  it("resets with the panel a project was left with", () => {
    expect(after(at("manuscript"), { type: "reset", to: "manuscript", panel: "research" })).toBe("research");
    expect(panelReducer(at("research", "research"), { type: "reset", to: "manuscript" })).toEqual(at("manuscript"));
    expect(panelReducer(at("manuscript"), { type: "reset", to: "fragments", panel: null })).toEqual(at("fragments", "fragments"));
  });
});

it("useStepAside: starts in its place, steps aside, and is brought back", () => {
  const seen: boolean[] = [];
  const Probe = () => {
    const { stoodAside, stepAside, bringBack } = useStepAside();
    seen.push(stoodAside);
    if (seen.length === 1) stepAside();
    if (seen.length === 2) bringBack();
    return null;
  };
  renderToStaticMarkup(createElement(Probe));
  expect(seen).toEqual([false, true, false]);
});

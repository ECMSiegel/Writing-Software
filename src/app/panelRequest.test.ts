import { describe, expect, it } from "vitest";
import { panelReducer } from "./panelRequest";

describe("panelReducer", () => {
  it("goes to a destination given as a value", () => {
    expect(panelReducer({ destination: "manuscript" }, { type: "go", to: "research" }).destination).toBe("research");
  });

  it("goes to a destination worked out from the old one", () => {
    const next = panelReducer(
      { destination: "research" },
      { type: "go", to: (old) => (old === "research" ? "fragments" : "manuscript") },
    );
    expect(next.destination).toBe("fragments");
  });

  it("closes the Research panel", () => {
    expect(panelReducer({ destination: "research" }, { type: "close", panel: "research" }).destination).toBe("manuscript");
  });

  it("closes the Fragment library", () => {
    expect(panelReducer({ destination: "fragments" }, { type: "close", panel: "fragments" }).destination).toBe("manuscript");
  });

  it("resets to the destination it is given", () => {
    expect(panelReducer({ destination: "fragments" }, { type: "reset", to: "bibliography" }).destination).toBe("bibliography");
  });

  it("returns the same state when nothing changes, so nothing is drawn again", () => {
    const state = { destination: "manuscript" };
    expect(panelReducer(state, { type: "go", to: "manuscript" })).toBe(state);
    expect(panelReducer(state, { type: "reset", to: "manuscript" })).toBe(state);
  });
});

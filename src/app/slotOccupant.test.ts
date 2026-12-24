import { describe, expect, it } from "vitest";
import { buildMenuModel } from "../actions/menuModel";
import { allActions } from "../actions/registry";
import { getAction } from "../actions/core";
import type { AppContext } from "../actions/context";
import "../settings/registry";
import { slotOccupant } from "./AsideHost";
import { panelReducer, shownDestination } from "./panelRequest";
import { closeDocumentSetup, isDocumentSetupOpen, requestDocumentSetup, toggleDocumentSetup } from "./useDocumentSetup";

// F5: Document setup takes the side panel's slot without changing what was asked for there.

describe("what the slot draws", () => {
  it("is setup while setup is open, whatever was asked for", () => {
    for (const shown of ["research", "fragments", "manuscript", "bibliography"] as const)
      expect(slotOccupant(shown, true, false)).toBe("setup");
    expect(slotOccupant("research", true, true)).toBe("setup");
  });

  it("is the asked panel once setup is closed", () => {
    expect(slotOccupant("research", false, false)).toBe("research");
    expect(slotOccupant("fragments", false, false)).toBe("fragments");
  });

  it("is nothing for a page, or for Research drawn as a card", () => {
    expect(slotOccupant("manuscript", false, false)).toBeNull();
    expect(slotOccupant("research", false, true)).toBeNull();
  });

  it("leaves the destination alone: Research asked, setup opened and closed", () => {
    const asked = panelReducer({ destination: "manuscript", request: null }, { type: "go", to: "research" });
    requestDocumentSetup();
    expect(slotOccupant(shownDestination(asked), isDocumentSetupOpen(), false)).toBe("setup");
    closeDocumentSetup();
    expect(slotOccupant(shownDestination(asked), isDocumentSetupOpen(), false)).toBe("research");
  });
});

describe("open and closed", () => {
  it("is opened by every request and toggled by the toggle", () => {
    expect(isDocumentSetupOpen()).toBe(false);
    requestDocumentSetup("text", "font");
    requestDocumentSetup();
    expect(isDocumentSetupOpen()).toBe(true);
    toggleDocumentSetup();
    expect(isDocumentSetupOpen()).toBe(false);
    toggleDocumentSetup();
    expect(isDocumentSetupOpen()).toBe(true);
    closeDocumentSetup();
  });
});

describe("the actions", () => {
  const ROWS = [
    ["documentSetup.paper", "Document setup: Paper and margins"],
    ["documentSetup.text", "Document setup: Text"],
    ["documentSetup.header-footer", "Document setup: Header and footer"],
    ["documentSetup.page-numbers", "Document setup: Page numbers"],
    ["documentSetup.writing-view", "Document setup: Writing view"],
  ];

  it("has one File menu action, and five rows for the palette alone", () => {
    expect(getAction("documentSetup")).toMatchObject({ label: "Document setup", menuLabel: "Document setup...", group: "File" });
    expect(getAction("documentSetup")!.menuBar).not.toBe(false);
    for (const [id, label] of ROWS)
      expect(getAction(id)).toMatchObject({ label, group: "File", menuBar: false, hideFromShortcuts: true });
  });

  it("puts Document setup in the File menu and none of the five rows", () => {
    const ctx = { project: null, activeEntryId: null, editor: null, onProjects: true } as AppContext;
    const items = buildMenuModel(allActions(), ctx, []).flatMap((group) => group.items.map((item) => ({ group: group.title, id: item.id })));
    expect(items.filter((item) => item.id.startsWith("documentSetup"))).toEqual([{ group: "File", id: "documentSetup" }]);
  });

  it("leaves 'page view' and 'scroll' to the actions of those names", () => {
    for (const id of ["documentSetup", ...ROWS.map(([id]) => id)])
      expect((getAction(id)!.words ?? []).filter((word) => /page view|scroll/i.test(word))).toEqual([]);
  });
});

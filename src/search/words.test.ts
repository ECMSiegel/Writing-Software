import { describe, expect, it } from "vitest";
import { allActions, getAction } from "../actions/registry";
import { matchTier } from "./match";
import { EVERYDAY_WORDS, wordsFor } from "./words";

describe("EVERYDAY_WORDS", () => {
  it("holds only actions that exist, and setting keys", () => {
    for (const key of Object.keys(EVERYDAY_WORDS))
      if (!key.startsWith("setting:")) expect(getAction(key), key).toBeDefined();
  });
  it("leads what a writer types to the right command, and to no other", () => {
    const found = (query: string) => allActions()
      .filter((a) => matchTier(query, [a.menuLabel ?? a.label, a.group, a.label, ...(a.words ?? []), ...wordsFor(a.id)]))
      .map((a) => a.id);
    // A backup is the folder on the Mac; a snapshot is a version inside the project.
    expect(found("backup")).toEqual(["backup.restore"]);
    expect(found("version")).toEqual(["snapshot"]);
    for (const query of ["cross out", "strike through", "line through"]) expect(found(query), query).toEqual(["strikethrough"]);
    for (const query of ["continuous", "pageless", "page view"]) expect(found(query), query).toEqual(["view.pageView"]);
    expect(found("scroll")).not.toContain("view.pageView");
    for (const query of ["dark mode", "light mode", "theme"]) expect(found(query), query).toEqual(["toggleAppearance"]);
  });
});

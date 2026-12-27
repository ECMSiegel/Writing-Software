import { describe, expect, it } from "vitest";
import { previewZoteroChanges, type ZoteroOrigin } from "./zotero";
import type { Source } from "./types";

describe("Adversarial 3-Way Diff & Invariant Stress Tests (previewZoteroChanges)", () => {
  const baseLocalSource: Source = {
    id: "local-uuid-1",
    kind: "book",
    title: "Local Title Original",
    shortTitle: "Local Short",
    authors: ["Original Author"],
    year: "2021",
    cslId: "ZOTERO_ITEM_1",
    manualFull: "Preserved Full Note Citation Text",
    manualShort: "Preserved Short Citation Text",
    manualBibliography: "Preserved Bibliography Entry Text",
    cslData: {
      zoteroOrigin: {
        itemKey: "ZOTERO_ITEM_1",
        version: 5,
        lastImportedFields: {
          title: "Initial Remote Title",
          authors: ["Initial Remote Author"],
          year: "2020",
        },
      } satisfies ZoteroOrigin,
    },
  };

  it("CRITICAL INVARIANT: local manual citation overrides are NEVER touched or removed by incoming changes", () => {
    const incoming = [
      {
        id: "ZOTERO_ITEM_1",
        type: "book",
        title: "Completely Changed Remote Title",
        author: [{ family: "NewRemoteAuthor", given: "Alice" }],
        issued: { "date-parts": [[2025]] },
        // Malicious attempt to inject manual overrides remotely:
        manualFull: "MALICIOUS REMOTE OVERWRITE",
        manualShort: "MALICIOUS REMOTE OVERWRITE",
        manualBibliography: "MALICIOUS REMOTE OVERWRITE",
      },
    ];

    const result = previewZoteroChanges([baseLocalSource], incoming, 6);

    // 1. Existing sources list must retain the exact manual citations
    expect(result.existingSources).toHaveLength(1);
    const existing = result.existingSources[0];
    expect(existing.manualFull).toBe("Preserved Full Note Citation Text");
    expect(existing.manualShort).toBe("Preserved Short Citation Text");
    expect(existing.manualBibliography).toBe("Preserved Bibliography Entry Text");

    // 2. Candidate source draft must not have adopted manual fields
    const candidate = result.sources[0];
    expect((candidate as unknown as Record<string, unknown>).manualFull).toBeUndefined();
    expect((candidate as unknown as Record<string, unknown>).manualShort).toBeUndefined();
    expect((candidate as unknown as Record<string, unknown>).manualBibliography).toBeUndefined();
  });

  it("CRITICAL INVARIANT: remote deletion NEVER deletes local sources or unlinks references", () => {
    // Scenario: Remote library emptied (0 items)
    const incoming: Record<string, unknown>[] = [];
    const result = previewZoteroChanges([baseLocalSource], incoming, 10);

    expect(result.sources).toHaveLength(0);
    expect(result.existingSources).toHaveLength(1);
    expect(result.existingSources[0].id).toBe("local-uuid-1");
    expect(result.existingSources[0].title).toBe("Local Title Original");
  });

  it("survives extreme/corrupted input objects without throwing or corrupting state", () => {
    const extremeIncoming = [
      {}, // totally empty object
      { id: "" }, // empty id string
      { id: null, type: null, title: null, author: null }, // explicit nulls
      { id: 12345, type: 999 }, // numeric types instead of strings
      {
        id: "ZOTERO_UNICODE_1",
        type: "article-journal",
        title: "Unicode test: 𝒳𝒴𝒵 \uFEFF \u202E RTL \u0000 \uD83D\uDE00",
        author: [
          { family: "مرحبا", given: "العالم" },
          { literal: "Société des Auteurs & Compositeurs" },
          {}, // empty author object
          { family: null, given: undefined },
        ],
        issued: { "date-parts": [["2024", "invalid", null]] },
      },
      {
        id: "ZOTERO_HUGE_1",
        type: "book",
        title: "A".repeat(50_000), // very long string
      },
    ];

    expect(() => {
      const result = previewZoteroChanges([baseLocalSource], extremeIncoming, 99);
      expect(result.existingSources).toHaveLength(1);
      expect(result.existingSources[0].id).toBe("local-uuid-1");
    }).not.toThrow();
  });

  it("handles null/undefined fields in currentSources safely", () => {
    const sparseLocalSource: Source = {
      id: "sparse-1",
      kind: "journal",
      title: "",
      authors: [],
      cslId: undefined,
      cslData: undefined,
    };

    const incoming = [
      {
        id: "NEW_1",
        type: "book",
        title: "Valid Incoming",
      },
    ];

    expect(() => {
      const result = previewZoteroChanges([sparseLocalSource], incoming, 1);
      expect(result.existingSources).toHaveLength(1);
      expect(result.review.newSources).toHaveLength(1);
    }).not.toThrow();
  });

  it("handles multiple candidates matching the same local source without duplication glitches", () => {
    const incoming = [
      { id: "ZOTERO_ITEM_1", type: "book", title: "Update Version A" },
      { id: "ZOTERO_ITEM_1", type: "book", title: "Update Version B" },
    ];

    const result = previewZoteroChanges([baseLocalSource], incoming, 7);
    expect(result.sources).toHaveLength(2);
    // Both match ZOTERO_ITEM_1
    const exactMatches = result.review.exactDuplicates.filter((row) =>
      row.existingSourceIds.includes("local-uuid-1"),
    );
    expect(exactMatches).toHaveLength(2);
    expect(result.existingSources).toHaveLength(1);
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import { storage, setDesktopForTesting } from "./storage";
import {
  createPendingAsset,
  isAssetId,
  collectAssetIds,
} from "./assets/assets";
import { newProject, textOf, words, validateProject } from "./model";
import { fakeIndexedDB, idbData, png } from "./test/browserFakes";
import { memoryStorage } from "./test/memoryStorage";

vi.mock("@tauri-apps/api/core", () => ({
  isTauri: vi.fn(() => false),
  invoke: vi.fn(),
}));

const validAssetId = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

describe("Adversarial Suite 1: Deeply Nested Tables & Invalid Node Structures", () => {
  it("rejects table with 0 rows", () => {
    const p = newProject("Empty Table");
    p.entries[0].content = {
      type: "doc",
      content: [{ type: "table", content: [] }],
    };
    p.entries[0].text = textOf(p.entries[0].content);
    expect(() => validateProject(p)).toThrow();
  });

  it("rejects tableCell with 0 content blocks", () => {
    const p = newProject("Empty Cell Content");
    p.entries[0].content = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [{ type: "tableCell", content: [] }],
            },
          ],
        },
      ],
    };
    p.entries[0].text = textOf(p.entries[0].content);
    expect(() => validateProject(p)).toThrow();
  });

  it("rejects tableCell containing inline text directly without a block wrapper", () => {
    const p = newProject("Raw Text Cell");
    p.entries[0].content = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [{ type: "tableCell", content: [{ type: "text", text: "naked text" }] }],
            },
          ],
        },
      ],
    };
    p.entries[0].text = textOf(p.entries[0].content);
    expect(() => validateProject(p)).toThrow();
  });

  it("rejects paragraph containing a block table", () => {
    const p = newProject("Table inside paragraph");
    p.entries[0].content = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "table",
              content: [
                {
                  type: "tableRow",
                  content: [
                    {
                      type: "tableCell",
                      content: [{ type: "paragraph", content: [{ type: "text", text: "Bad" }] }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    p.entries[0].text = textOf(p.entries[0].content);
    expect(() => validateProject(p)).toThrow();
  });
});

describe("Adversarial Suite 2: Malformed Asset IDs", () => {
  const adversarialIds = [
    ["uppercase hex 64 chars", "A".repeat(64)],
    ["63 chars hex", "a".repeat(63)],
    ["65 chars hex", "a".repeat(65)],
    ["empty string", ""],
    ["newline in 64 chars", "0".repeat(63) + "\n"],
    ["non-hex characters", "g".repeat(64)],
  ];

  it.each(adversarialIds)("validateProject rejects image assetId (%s)", (_desc, badId) => {
    const p = newProject("Adversarial ID");
    p.entries[0].content = {
      type: "doc",
      content: [
        {
          type: "image",
          attrs: { assetId: badId, alt: "Adversarial" },
        },
      ],
    };
    p.entries[0].text = textOf(p.entries[0].content);
    expect(() => validateProject(p)).toThrow(RangeError);
  });

  it.each(adversarialIds)("isAssetId rejects malformed ID (%s)", (_desc, badId) => {
    expect(isAssetId(badId)).toBe(false);
  });
});

describe("Adversarial Suite 4: Multidimensional Tables in textOf", () => {
  it("handles table cells containing multiple paragraphs separated by newline", () => {
    const doc = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [
                    { type: "paragraph", content: [{ type: "text", text: "P1A" }] },
                    { type: "paragraph", content: [{ type: "text", text: "P1B" }] },
                  ],
                },
                {
                  type: "tableCell",
                  content: [{ type: "paragraph", content: [{ type: "text", text: "P2" }] }],
                },
              ],
            },
          ],
        },
      ],
    };
    const t = textOf(doc);
    expect(t).toBe("P1A\nP1B P2");
    expect(words(t)).toBe(3);
  });
});

describe("Adversarial Suite 5: Storage Concurrency & Duplicate Project Handling", () => {
  beforeEach(() => {
    setDesktopForTesting(false);
    (globalThis as any).localStorage = memoryStorage();
    (globalThis as any).indexedDB = fakeIndexedDB();
    idbData.clear();
    vi.clearAllMocks();
  });

  it("handles duplicate project identity in createProjectWithAssets cleanly", async () => {
    const p = newProject("Initial Project");
    const a = await createPendingAsset(png(10, 10));

    await storage.createProjectWithAssets(p, [a]);
    const firstSaved = await storage.load(p.id);
    expect(firstSaved.title).toBe("Initial Project");

    const pDuplicate = { ...p, title: "Malicious Overwrite" };
    await expect(storage.createProjectWithAssets(pDuplicate, [a])).rejects.toThrow(
      "A project with this identity already exists; nothing was replaced."
    );

    const stillOriginal = await storage.load(p.id);
    expect(stillOriginal.title).toBe("Initial Project");
  });

  it("guarantees atomicity when asset validation fails midway in createProjectWithAssets", async () => {
    const p = newProject("Atomic Failure Test");
    const validAsset = await createPendingAsset(png(10, 10));
    const corruptAsset = {
      id: "f".repeat(64),
      meta: { mime: "image/png" as const, byteLength: 5, width: 10, height: 10 },
      bytes: new Uint8Array([1, 2, 3, 4, 5]), // bad header & bad hash
    };

    // Staging list has valid asset first, then corrupt asset
    await expect(storage.createProjectWithAssets(p, [validAsset, corruptAsset])).rejects.toThrow();

    // The project itself MUST NOT have been created in localStorage
    await expect(storage.load(p.id)).rejects.toThrow();
  });
});

describe("Adversarial Suite 6: Deep Stress Vectors & Integrity Boundaries", () => {
  beforeEach(() => {
    setDesktopForTesting(false);
    (globalThis as any).localStorage = memoryStorage();
    (globalThis as any).indexedDB = fakeIndexedDB();
    idbData.clear();
    vi.clearAllMocks();
  });

  it("handles image node inside table cell: collectAssetIds and validation", async () => {
    const p = newProject("Table Image");
    const a = await createPendingAsset(png(10, 10));
    p.entries[0].content = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [{ type: "image", attrs: { assetId: a.id, alt: "Cell Image" } }],
                },
              ],
            },
          ],
        },
      ],
    };
    p.entries[0].text = textOf(p.entries[0].content);

    expect(() => validateProject(p)).not.toThrow();

    const ids = collectAssetIds(p);
    expect(ids.has(a.id)).toBe(true);

    await storage.createProjectWithAssets(p, [a]);
    const loaded = await storage.load(p.id);
    expect(loaded.title).toBe("Table Image");
    const read = await storage.readAsset(p.id, a.id);
    expect(read.bytes).toEqual(a.bytes);
  });

  it("handles complex unicode, RTL text, and bidirectional markers in alt text", () => {
    const complexAlt = "\u200Eمرحبا بالعالم \u200Fשלום עולם -- test! 🚀";
    const doc = {
      type: "doc",
      content: [{ type: "image", attrs: { assetId: validAssetId, alt: complexAlt } }],
    };
    const t = textOf(doc);
    expect(t).toBe(complexAlt);
    expect(words(t)).toBe(7);
  });
});

import { describe, it, expect } from "vitest";
import { entry, newProject } from "./model";
import {
  createPendingAsset,
  collectAssetIds,
} from "./assets/assets";
import {
  createProjectArchive,
  readProjectArchive,
} from "./projectArchive";
import { png } from "./test/browserFakes";

describe("Adversarial WP3 Test Suite — Fragments & Archive Durability", () => {
  describe("Category 3: Deep Nested Nodes Containing Multiple Images", () => {
    it("safely ignores non-image nodes, empty nodes, null content, and corrupted AST entries", () => {
      const noisyContent = {
        type: "doc",
        content: [
          null,
          undefined,
          123,
          "just a string",
          { notType: "something" },
          { type: "image", attrs: null },
          { type: "image", attrs: { assetId: 999 } }, // non-string assetId
          { type: "paragraph", content: "not-an-array" },
          { type: "paragraph", content: [{ type: "image", attrs: {} }] },
        ],
      };

      const ids = collectAssetIds(noisyContent as any);
      expect(ids.size).toBe(0);
    });
  });

  describe("Category 6: Archive Extra Edge Cases & Format Integrity", () => {
    it("deduplicates asset entries in createProjectArchive when multiple entries share the same image", async () => {
      const sharedAsset = await createPendingAsset(png(25, 25));

      const p = newProject("Multi-Entry Shared");
      const frag1 = entry("fragment", "Frag 1");
      const frag2 = entry("fragment", "Frag 2");

      p.entries[0].content = {
        type: "doc",
        content: [{ type: "image", attrs: { assetId: sharedAsset.id } }],
      };
      frag1.content = {
        type: "doc",
        content: [{ type: "image", attrs: { assetId: sharedAsset.id } }],
      };
      frag2.content = {
        type: "doc",
        content: [{ type: "image", attrs: { assetId: sharedAsset.id } }],
      };

      p.entries.push(frag1, frag2);

      const archiveText = await createProjectArchive(p, async () => sharedAsset);
      const parsedArchive = JSON.parse(archiveText);

      // Despite being in 3 entries, the archive assets list must only contain 1 entry
      expect(parsedArchive.assets).toHaveLength(1);
      expect(parsedArchive.assets[0].id).toBe(sharedAsset.id);

      const restored = await readProjectArchive(archiveText);
      expect(restored.assets).toHaveLength(1);
      expect(restored.project.entries).toHaveLength(3);
    });
  });
});


import { describe, expect, it } from "vitest";
import { getSchema } from "@tiptap/core";
import fixtureJson from "../tests/fixtures/beta-synthetic-project.json";
import { textOf, validateProject, type Annotation, type Project } from "./model";
import { documentExtensions } from "./editor/extensions";
import { resolveCommentAnchor } from "./editor/commentAnchors";
import { collectAssetIds, fromBase64, inspectImage, sha256Hex } from "./assets/assets";
import type { AssetMeta } from "./assets/types";
import { mergeSourceFields, type SourceImportField } from "./research/sourceMerge";

// The synthetic project behind the D2 durability matrix (tests/fixtures/beta-synthetic-project.json).
// The same file feeds the Rust store test and scripts/native-reliability.py, which builds every
// expected native state from it, so these checks keep the fixture itself honest.
type Edit = { entryId?: string; updatedAt: string; entry?: Record<string, unknown>; sources?: { id: string; set: Record<string, unknown> }[] };
type Fixture = {
  ids: { project: string; sec1: string; sec2: string; frag: string };
  assets: { name: string; id: string; meta: AssetMeta; data: string }[];
  initial: Project;
  edits: Record<"incremental" | "second" | "lateImage" | "merge" | "restore", Edit>;
  anchorSpecs: { id: string; quote: string; occurrence: number }[];
};
const fx = fixtureJson as unknown as Fixture;
const schema = getSchema(documentExtensions());

function applyEdit(project: Project, edit: Edit): Project {
  const next = structuredClone(project);
  next.revision += 1;
  next.updatedAt = edit.updatedAt;
  if (edit.entryId) {
    const index = next.entries.findIndex((e) => e.id === edit.entryId);
    next.entries[index] = { ...next.entries[index], ...structuredClone(edit.entry) } as Project["entries"][number];
  }
  for (const patch of edit.sources ?? []) {
    const source = next.research!.sources.find((s) => s.id === patch.id)!;
    Object.assign(source, structuredClone(patch.set));
  }
  return next;
}
const states = () => {
  const s1 = fx.initial;
  const s2 = applyEdit(s1, fx.edits.incremental);
  const s3 = applyEdit(s2, fx.edits.second);
  const late = applyEdit(s1, fx.edits.lateImage);
  const merged = applyEdit(s1, fx.edits.merge);
  return { s1, s2, s3, late, merged };
};

describe("synthetic beta project fixture", () => {
  it("is a valid project in every state the matrix derives from it", () => {
    for (const [name, project] of Object.entries(states())) {
      expect(() => validateProject(project), name).not.toThrow();
    }
  });

  it("keeps every entry's text equal to its content and every asset id equal to its bytes", async () => {
    for (const [name, project] of Object.entries(states()))
      for (const e of project.entries) expect(e.text, `${name}:${e.title}`).toBe(textOf(e.content));
    for (const a of fx.assets) {
      const bytes = fromBase64(a.data);
      expect(await sha256Hex(bytes), a.name).toBe(a.id);
      expect(inspectImage(bytes), a.name).toEqual(a.meta);
    }
    const { s1, late } = states();
    expect(collectAssetIds(s1).has(fx.assets[2].id)).toBe(false);
    expect(collectAssetIds(late).has(fx.assets[2].id)).toBe(true);
  });

  it("anchors each duplicate and Unicode comment to its own range", () => {
    const sec1 = fx.initial.entries.find((e) => e.id === fx.ids.sec1)!;
    const doc = schema.nodeFromJSON(sec1.content);
    const attached = (fx.initial.annotations ?? []).filter((a) => a.anchor?.status === "attached");
    expect(attached.map((a) => a.id)).toEqual(fx.anchorSpecs.map((s) => s.id));
    for (const a of attached) {
      const resolved = resolveCommentAnchor(a, doc);
      expect(resolved, a.id).toEqual({ from: a.anchor!.from, to: a.anchor!.to });
      expect(doc.textBetween(resolved!.from, resolved!.to, "\n"), a.id).toBe(a.quote);
    }
    const [dup1, dup2] = attached;
    expect(dup1.quote).toBe(dup2.quote);
    expect(dup1.anchor!.from).toBeLessThan(dup2.anchor!.from);
    // Controls: an anchor moved by one position, or the second range carrying the first one's
    // surrounding text, must stop resolving rather than jump to the other duplicate.
    const shifted: Annotation = { ...dup1, anchor: { ...dup1.anchor!, from: dup1.anchor!.from + 1, to: dup1.anchor!.to + 1 } };
    expect(resolveCommentAnchor(shifted, doc)).toBeNull();
    const wrongContext: Annotation = { ...dup2, anchor: { ...dup2.anchor!, prefix: dup1.anchor!.prefix, suffix: dup1.anchor!.suffix } };
    expect(resolveCommentAnchor(wrongContext, doc)).toBeNull();
  });

  it("derives the merge state from the real field merge", () => {
    const { s1, merged } = states();
    for (const patch of fx.edits.merge.sources!) {
      const existing = s1.research!.sources.find((s) => s.id === patch.id)!;
      const fields = Object.keys(patch.set) as SourceImportField[];
      const viaApp = mergeSourceFields(existing, { ...existing, ...patch.set } as never, fields);
      expect(merged.research!.sources.find((s) => s.id === patch.id)).toEqual(viaApp);
      expect(viaApp.cslData).toEqual(existing.cslData);
    }
  });
});

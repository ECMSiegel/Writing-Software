import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { createHash } from "node:crypto";
import { documentBlocks, type ExportProject } from "./document";
import { exportDocx } from "./docx";
import { exportPdf } from "./pdf";
import { withApaFormatting } from "./apaExport";
import { projectMarkdown, projectPlainText } from "./textExport";
import { projectA, projectB, projectC, projectD } from "./chicago-fixtures";
import { requestApa } from "../research/apa/runner";

// A Chicago project never reaches the APA code, and saying "chicago" out loud
// (`research.citationStyle: "chicago"`) gives the very same exports as saying nothing.
// The runner and the engine are replaced by spies: any call, or any load of the engine, fails the test.

const apa = vi.hoisted(() => ({ engineLoads: 0 }));
vi.mock("../research/apa/runner", () => ({ requestApa: vi.fn() }));
vi.mock("../research/apa/apaEngine", () => {
  apa.engineLoads++;
  return { formatApa: vi.fn() };
});

async function wordParts(p: ExportProject): Promise<Record<string, string>> {
  const zip = await JSZip.loadAsync(await (await exportDocx(p)).arrayBuffer());
  const out: Record<string, string> = {};
  for (const name of Object.keys(zip.files).sort()) {
    const f = zip.files[name];
    if (f.dir || name.startsWith("docProps/")) continue;
    if (/\.(png|jpe?g|gif|ttf|otf|woff2?|bin)$/i.test(name)) continue;
    // The Word writer numbers its bookmarks and contents anchors with counters that live as long as the process: only those numbers differ.
    out[name] = (await f.async("string"))
      .replace(/(<w:bookmark(?:Start|End)\b[^>]*?\bw:id=")\d+"/g, '$1#"')
      .replace(/_Toc\d+/g, "_Toc#");
  }
  return out;
}

async function pdfHash(p: ExportProject): Promise<string> {
  const bytes = new Uint8Array(await (await exportPdf(p)).arrayBuffer());
  const strip = Buffer.from(bytes)
    .toString("latin1")
    .replace(/\/CreationDate \([^)]*\)/g, "")
    .replace(/\/ModDate \([^)]*\)/g, "")
    .replace(/\/ID \[[^\]]*\]/g, "");
  return createHash("sha256").update(strip, "latin1").digest("hex");
}

async function everything(p: ExportProject) {
  const formatted = await withApaFormatting(p);
  return {
    sameObject: formatted === p,
    blocks: JSON.stringify(documentBlocks(p), null, 1),
    word: await wordParts(p),
    pdf: await pdfHash(p),
    markdown: projectMarkdown(formatted),
    plain: projectPlainText(formatted),
  };
}

describe("a Chicago project with the style said out loud exports exactly as one with none", () => {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T00:00:00Z") });
  });
  afterAll(() => {
    vi.useRealTimers();
  });
  const projects: [string, () => ExportProject][] = [
    ["a: fixture as is", projectA],
    ["b: chicago, page numbers, toc, title page", projectB],
    ["c: as b with endnotes", projectC],
    ["d: every source kind cited twice, locator, free note", projectD],
  ];
  for (const [name, make] of projects) {
    it(`${name}: model, Word parts, PDF, Markdown and plain text are identical`, async () => {
      const without = await everything(make());
      const styled = make();
      styled.research = { ...styled.research!, citationStyle: "chicago" };
      const said = await everything(styled);
      expect(without.sameObject).toBe(true);
      expect(said.sameObject).toBe(true);
      expect(said.markdown).toBe(without.markdown);
      expect(said.plain).toBe(without.plain);
      expect(said.blocks).toBe(without.blocks);
      expect(said.word).toEqual(without.word);
      expect(said.pdf).toBe(without.pdf);
      // The fixtures are real: the list and the notes are in the output being compared.
      expect(without.markdown).toContain("Bibliography");
      expect(without.markdown).not.toContain("References");
    }, 120_000);
  }

  it("never asked the APA runner, and never loaded the APA engine", () => {
    expect(vi.mocked(requestApa)).not.toHaveBeenCalled();
    expect(apa.engineLoads).toBe(0);
  });
});

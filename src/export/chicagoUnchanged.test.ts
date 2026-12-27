import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { createHash } from "node:crypto";
import { documentBlocks, type ExportProject } from "./document";
import { exportDocx } from "./docx";
import { exportPdf } from "./pdf";
import { projectA, projectB, projectC, projectD } from "./chicago-fixtures";

// Records the Chicago export output. Do not run with -u to make it pass; renew on purpose and read every difference.

async function wordParts(p: ExportProject): Promise<Record<string, string>> {
  const zip = await JSZip.loadAsync(await (await exportDocx(p)).arrayBuffer());
  const out: Record<string, string> = {};
  for (const name of Object.keys(zip.files).sort()) {
    const f = zip.files[name];
    if (f.dir || name.startsWith("docProps/")) continue;
    if (/\.(png|jpe?g|gif|ttf|otf|woff2?|bin)$/i.test(name)) continue;
    out[name] = await f.async("string");
  }
  return out;
}

async function pdfHash(p: ExportProject): Promise<string> {
  const bytes = new Uint8Array(await (await exportPdf(p)).arrayBuffer());
  return createHash("sha256").update(bytes).digest("hex");
}

describe("Chicago exports stay as recorded", () => {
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
    ["d: every source kind, cited twice", projectD],
  ];
  for (const [name, make] of projects) {
    it(`${name}: documentBlocks`, () => {
      expect(JSON.stringify(documentBlocks(make()), null, 1)).toMatchSnapshot();
    });
    it(`${name}: Word parts`, async () => {
      expect(await wordParts(make())).toMatchSnapshot();
    }, 120_000);
    it(`${name}: PDF hash`, async () => {
      expect(await pdfHash(make())).toMatchSnapshot();
    }, 120_000);
  }
});

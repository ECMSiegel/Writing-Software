import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import type { JSONContent } from "@tiptap/react";
import { newProject } from "../model";
import { defaultDocumentSettings } from "../research/types";
import { withApaFormatting } from "./apaExport";
import { cleanText } from "./cleanText";
import { documentBlocks, type ExportProject } from "./document";
import { exportDocx } from "./docx";
import { note, para } from "./media-fixtures";
import { exportPdf } from "./pdf";

// Signs XML 1.0 has no way to write: one of them made the whole Word file unopenable.
const SIGNS = "\u0000\u0008\u000B\u000C\u001B\u001F\u2028\u2029\uFFFE\uFFFF";
const FORBIDDEN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/;

const text = (value: string, ...marks: { type: string }[]): JSONContent => ({ type: "text", text: value, ...(marks.length ? { marks } : {}) });
function project(...content: JSONContent[]): ExportProject {
  const p = newProject(`Ti${SIGNS}tle`);
  p.entries[0].content = { type: "doc", content };
  p.research = { sources: [], notes: [], footnotes: [{ id: "n", text: `A no${SIGNS}te.` }] };
  p.documentSettings = { ...defaultDocumentSettings, pageHeaderText: `He${SIGNS}ader`, pageFooterText: `Fo${SIGNS}oter` };
  return p;
}
const wellFormed = (xml: string) => {
  const file = join(mkdtempSync(join(tmpdir(), "br2-")), "part.xml");
  writeFileSync(file, xml);
  execFileSync("xmllint", ["--noout", file], { stdio: "pipe" });
};

describe("signs that no file can hold", () => {
  it("are in no part of a Word file: text, code, note, header, footer", async () => {
    const p = project(
      para(text(`one${SIGNS}two`), note("n")),
      { type: "codeBlock", content: [text(`let${SIGNS}a`)] },
    );
    const zip = await JSZip.loadAsync(await (await exportDocx(p)).arrayBuffer());
    for (const name of Object.keys(zip.files).filter((n) => n.endsWith(".xml"))) {
      const xml = await zip.file(name)!.async("string");
      expect(FORBIDDEN.test(xml), name).toBe(false);
      if (process.platform === "darwin") wellFormed(xml);
    }
    const body = await zip.file("word/document.xml")!.async("string");
    expect(body).toContain("one");
    expect(body).toContain("two");
  }, 60_000);

  it("Classic makes its PDF of the same project", async () => {
    await expect(exportPdf(project(para(text(`one${SIGNS}two`), note("n"))))).resolves.toBeInstanceOf(Blob);
  }, 60_000);

  it("go from a link's address too when its words hold one", async () => {
    const link = { type: "link", attrs: { href: "https://example.org/a\u0001b\u001Fc" } };
    const p = project(para(text("one\u0001two", link)));
    const run = documentBlocks(cleanText(p)).blocks[0].runs[0];
    expect([run.text, run.link]).toEqual(["onetwo", "https://example.org/abc"]);
    const zip = await JSZip.loadAsync(await (await exportDocx(p)).arrayBuffer());
    const rels = await zip.file("word/_rels/document.xml.rels")!.async("string");
    expect(rels).toContain("https://example.org/abc");
    expect(FORBIDDEN.test(rels)).toBe(false);
  }, 60_000);

  it("the four that part lines become a line break between words and nothing at a paragraph's edge", () => {
    for (const sign of ["\u000B", "\u000C", "\u2028", "\u2029"]) {
      const runs = documentBlocks(cleanText(project(para(text(`${sign}one${sign}two${sign}`))))).blocks[0].runs;
      expect(runs.map((r) => (r.lineBreak ? "|" : r.text)).join("")).toBe("one|two");
    }
  });

  it("the marks of a cut text stay on both halves, and the rest is dropped without a gap", () => {
    const bold = { type: "bold" };
    const p = cleanText(project(para(text("on\u001Be\u000Btwo", bold))));
    expect(p.entries[0].content).toEqual({
      type: "doc",
      content: [para(text("one", bold), { type: "hardBreak" }, text("two", bold))],
    });
  });

  it("leaves the stored project alone, and gives a clean one back as the same object", async () => {
    const dirty = project(para(text("a\u000Cb")));
    const before = JSON.stringify(dirty);
    await withApaFormatting(dirty);
    expect(JSON.stringify(dirty)).toBe(before);
    const clean = newProject("Clean");
    clean.entries[0].content = { type: "doc", content: [para(text("A tab\tand a line\nend, caf\u00E9 \u201Chi\u201D"))] };
    expect(cleanText(clean)).toBe(clean);
  });
});

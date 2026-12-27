// Expected text from library guides, not the APA manual; unverified (master Decision 18).
import { describe, expect, it } from "vitest";
import type { CitationPart } from "../chicago/types";
import { formatApa } from "./apaEngine";
import { apaFixtures, type ApaFixture } from "./fixtures";
import type { ApaInput } from "./types";

const md = (parts: CitationPart[] | undefined) => (parts ?? []).map((p) => (p.italic ? `*${p.text}*` : p.text)).join("");

function inputOf(f: ApaFixture): ApaInput {
  return {
    sources: f.sources,
    listIds: f.sources.map((s) => s.id),
    clusters: [
      ...(f.parens ?? []).map((c, i) => ({ ids: [`p${i}`], cites: c.cites })),
      ...(f.narrative ?? []).map((c, i) => ({ ids: [`n${i}`], cites: c.cites })),
    ],
    noteCites: [],
  };
}

function check(f: ApaFixture) {
  const r = formatApa(inputOf(f));
  expect(r.failed).toBeUndefined();
  (f.parens ?? []).forEach((c, i) => expect(md(r.inText[`p${i}`]), `parenthetical ${i + 1}`).toBe(c.expect));
  (f.narrative ?? []).forEach((c, i) => expect(md(r.inText[`n${i}`]), `narrative ${i + 1}`).toBe(c.expect));
  const texts = r.references.map((e) => md(e.parts));
  if (f.refs) expect(texts).toEqual(f.refs);
  if (f.refStarts) {
    expect(texts.length).toBe(f.refStarts.length);
    f.refStarts.forEach((start, i) => expect(texts[i].startsWith(start), texts[i]).toBe(true));
  }
  if (f.refEnds) {
    expect(texts.length).toBe(f.refEnds.length);
    f.refEnds.forEach((end, i) => expect(texts[i].endsWith(end), texts[i]).toBe(true));
  }
  if (f.order) expect(r.references.map((e) => e.id)).toEqual(f.order);
}

describe("APA fixtures: formatApa against the expected text", () => {
  for (const f of apaFixtures) {
    // A case with a recorded limit must fail for that limit; it.fails keeps the gap visible without hiding it.
    (f.limit ? it.fails : it)(`fixture ${f.id}: ${f.title}`, () => check(f));
  }
});

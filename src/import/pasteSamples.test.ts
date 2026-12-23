import { describe, expect, it } from "vitest";
import "./docxTestKit";
import { pasteSamples, sampleById, type PasteSample } from "./pasteSamples";

const EXPECTED_IDS = [
  "word-footnote",
  "word-marker-only",
  "word-list",
  "word-raised",
  "word-styled",
  "word-comment",
  "word-picture",
  "docs-footnote",
  "docs-list",
  "docs-styled",
  "web-wikipedia",
  "web-fnord",
  "web-plain",
  "screenshot-png",
] as const;

/** Each footnote sample: the note's words, and its link back. */
const FOOTNOTES = [
  ["word-footnote", "First footnote text from Word.", ' href="#_ftnref1"'],
  ["docs-footnote", "Footnote text from Google Docs.", ' href="#ftnt_ref1"'],
  ["web-wikipedia", "Wikipedia reference note text.", ' href="#cite_ref-1"'],
] as const;

export function hasSamplePayload(sample: PasteSample): boolean {
  return sample.html.length > 0 || sample.text.length > 0 || sample.files.length > 0;
}

type Clip = Pick<PasteSample, "source" | "html">;

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html").body;
const styleOf = (el: Element) => (el.getAttribute("style") ?? "").replace(/\s+/g, "");
const parentOf = (el: Element) => el.parentNode as Element | null;

/** The addresses each source gives a note and the way back to its marker (card D4, "What counts as a note"). */
const NOTE_LINKS: Partial<Record<PasteSample["source"], { note: RegExp; back: RegExp }>> = {
  word: { note: /^#_(ftn|edn)\d+$/, back: /^#_(ftn|edn)ref\d+$/ },
  docs: { note: /^#ftnt\d+$/, back: /^#ftnt_ref\d+$/ },
  web: { note: /^#cite_note-.+$/, back: /^#cite_ref-.+$/ },
};

/** An element's words without the links that `skip` names. The stand-in parser leaves `&nbsp;` as it is written. */
function wordsWithout(node: Node, skip: (href: string) => boolean): string {
  if (node.nodeType === 3) return (node.textContent ?? "").replace(/&nbsp;/g, " ");
  const el = node as Element;
  if (el.tagName === "A" && skip(el.getAttribute("href") ?? "")) return "";
  return Array.from(el.childNodes, (child) => wordsWithout(child, skip)).join("");
}

/** The words of the first real note in a clipboard (marker, body, link back and words), or null. */
function footnoteWords({ source, html }: Clip): string | null {
  const links = NOTE_LINKS[source];
  if (!links) return null;
  const body = parse(html);
  const anchors = Array.from(body.querySelectorAll("a"));
  for (const marker of anchors) {
    const href = marker.getAttribute("href") ?? "";
    if (!links.note.test(href)) continue;
    const around = parentOf(marker);
    const names = [marker.getAttribute("id"), marker.getAttribute("name")];
    if (around && ["SUP", "SPAN"].includes(around.tagName)) names.push(around.getAttribute("id"));
    const isBack = (to: string) => links.back.test(to) && names.includes(to.slice(1));

    const target = href.slice(1);
    let note = Array.from(body.querySelectorAll("*")).find((el) => el.getAttribute("id") === target) ?? null;
    if (!note) {
      note = anchors.find((a) => a.getAttribute("name") === target) ?? null;
      while (note && !["P", "LI"].includes(note.tagName)) note = parentOf(note);
    }
    if (!note || !Array.from(note.querySelectorAll("a")).some((a) => isBack(a.getAttribute("href") ?? ""))) continue;
    const words = wordsWithout(note, isBack).replace(/\s+/g, " ").trim();
    const unlabelled = words.replace(/^(\[\d+\]|\d+[.)]?(?=\s|$)|\^)\s*/, "");
    if (/\p{L}/u.test(unlabelled)) return unlabelled;
  }
  return null;
}

/** A copy of a sample with one piece of its html taken out; the piece must be there. */
function without(id: string, piece: string | RegExp): Clip {
  const { source, html } = sampleById(id);
  const cut = html.replace(piece, "");
  expect(cut).not.toBe(html);
  return { source, html: cut };
}

describe("pasteSamples", () => {
  it("contains every expected sample id with no duplicates", () => {
    const ids = pasteSamples.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of EXPECTED_IDS) {
      expect(sampleById(id).id).toBe(id);
    }
  });

  it("throws on an unknown sample id", () => {
    expect(() => sampleById("unknown-sample-id")).toThrow(/unknown-sample-id/i);
  });

  it("gives every sample html, text, or files and a valid made tag", () => {
    for (const sample of pasteSamples) {
      expect(hasSamplePayload(sample)).toBe(true);
      expect(["captured", "hand-made"]).toContain(sample.made);
      expect(sample.types.length).toBeGreaterThan(0);
    }
  });

  it("gives each footnote sample a marker, a body with words and a link back", () => {
    for (const [id, words, back] of FOOTNOTES) {
      expect(footnoteWords(sampleById(id)), id).toBe(words);
      expect(footnoteWords(without(id, back)), `${id} without its link back`).toBeNull();
      expect(footnoteWords(without(id, words)), `${id} without its words`).toBeNull();
    }
  });

  it("does not take a comment or an ordinary link for a footnote", () => {
    const comment = sampleById("word-comment");
    expect(comment.html).toContain('href="#_msocom_1"');
    expect(comment.html).toContain('href="#_msoanchor_1"');
    expect(footnoteWords(comment)).toBeNull();
    expect(footnoteWords(sampleById("web-fnord"))).toBeNull();
    expect(sampleById("web-fnord").html).toContain('href="#fnord"');
    expect(sampleById("web-fnord").html).toContain('href="#section-2"');
  });

  it("keeps the marker of word-marker-only, with no note anywhere", () => {
    const sample = sampleById("word-marker-only");
    const anchors = Array.from(parse(sample.html).querySelectorAll("a"));
    expect(anchors.map((a) => [a.getAttribute("href"), a.getAttribute("name"), a.textContent])).toEqual([
      ["#_ftn1", "_ftnref1", "[1]"],
    ]);
    expect(sample.html).not.toMatch(/(id|name)="_?ftn1"/);
    expect(footnoteWords(sample)).toBeNull();
  });

  it("holds Word's list lines as untidy as Word writes them", () => {
    const { html } = sampleById("word-list");
    const lines = Array.from(parse(html).querySelectorAll("p"));
    const labelOf = (line: Element) =>
      Array.from(line.querySelectorAll("span")).find((span) => styleOf(span).includes("mso-list:Ignore"));
    const read = lines.map((line) => [
      /mso-list:l\d+level(\d+)/.exec(styleOf(line))?.[1],
      labelOf(line)?.textContent?.replace(/&nbsp;|\s/g, ""),
    ]);
    expect(read).toEqual([["1", "1."], ["1", "2."], ["2", "a."], ["1", "·"], ["2", "o"]]);

    // Two readers that are wrong must miss a numbered line and a bulleted one.
    const missedBy = (reads: (line: Element) => boolean) =>
      lines.filter((line) => !reads(line)).map((line) => (/\w\./.test(labelOf(line)?.textContent ?? "") ? "number" : "bullet"));
    const firstInStyle = missedBy((line) => styleOf(line).startsWith("mso-list:"));
    const directChild = missedBy((line) => parentOf(labelOf(line) as Element) === line);
    for (const missed of [firstInStyle, directChild]) expect(new Set(missed)).toEqual(new Set(["number", "bullet"]));
    expect(html.match(/<!--\[if !supportLists\]-->/g)).toHaveLength(lines.length);
    expect(html.match(/<!--\[endif\]-->/g)).toHaveLength(lines.length);
  });

  it("holds Docs' nested list beside its parent item, and the normal-weight b in another sample", () => {
    const body = parse(sampleById("docs-list").html);
    const blocks = Array.from(body.children).filter((el) => el.tagName !== "META");
    expect(blocks[0].getAttribute("id")).toMatch(/^docs-internal-guid-/);
    expect(body.querySelectorAll("b")).toHaveLength(0);
    const nested = Array.from(body.querySelectorAll("ol,ul")).filter((list) => !blocks.includes(list));
    expect(nested.map((list) => list.tagName)).toEqual(["OL", "UL"]);
    for (const list of nested) {
      const outer = parentOf(list) as Element;
      expect(outer.tagName).toBe(list.tagName);
      const before = outer.children[Array.from(outer.children).indexOf(list) - 1];
      expect([before?.tagName, before?.getAttribute("aria-level")]).toEqual(["LI", "1"]);
      expect(list.children[0].getAttribute("aria-level")).toBe("2");
    }
    expect(sampleById("docs-styled").html).toMatch(/<b style="font-weight:normal;" id="docs-internal-guid-/);
  });

  it("keeps the screenshot as a file only", () => {
    expect(sampleById("screenshot-png").files).toEqual([
      { name: "image.png", type: "image/png", size: 68 },
    ]);
  });
});

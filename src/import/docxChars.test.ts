import { describe, expect, it } from "vitest";
import { importDocx, p, r } from "./docxTestKit";

const TAB = "<w:r><w:tab/></w:r>";
const blocks = async (body: string, extra: Record<string, string> = {}) =>
  (await importDocx({ body, ...extra })).project.entries[0].content.content ?? [];
const textIn = (n: any): string =>
  n?.type === "text" ? n.text : n?.type === "hardBreak" ? "\n" : (n?.content ?? []).map(textIn).join("");

describe("tabs, hyphens and line returns from Word (WD-14)", () => {
  it("(a) a leading tab is a first-line indent: 1, 2 and more than 4 tabs", async () => {
    const b = await blocks(
      p(TAB, r("One")) + p(TAB, TAB, r("Two")) + p(TAB, TAB, TAB, TAB, TAB, TAB, r("Six")) + p(r("None")),
    );
    expect(b[0].attrs?.firstLineIndent).toBe("0.5in");
    expect(textIn(b[0])).toBe("One");
    expect(b[1].attrs?.firstLineIndent).toBe("1in");
    expect(textIn(b[1])).toBe("Two");
    expect(b[2].attrs?.firstLineIndent).toBe("2in");
    expect(b[3].attrs?.firstLineIndent).toBeUndefined();
  });

  it("(a2) a heading with a leading tab gets no indent", async () => {
    const b = await blocks(
      `<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr>${TAB}${r("Head")}</w:p>`,
    );
    expect(b[0].type).toBe("heading");
    expect(b[0].attrs?.firstLineIndent).toBeUndefined();
    expect(textIn(b[0])).toBe("Head");
  });

  it("(b) a tab between words stays one space and no tab character reaches the text", async () => {
    const b = await blocks(p(r("left"), TAB, r("right")) + p(TAB, r("x"), TAB, r("y")));
    expect(textIn(b[0])).toBe("left right");
    expect(textIn(b[1])).toBe("x y");
    expect(JSON.stringify(b)).not.toContain("\\t");
  });

  it("(c) a no-break hyphen becomes an ordinary hyphen", async () => {
    const b = await blocks(p(r("well"), "<w:r><w:noBreakHyphen/></w:r>", r("known")));
    expect(textIn(b[0])).toBe("well-known");
  });

  it("(d) a soft hyphen imports as nothing", async () => {
    const b = await blocks(p(r("co"), "<w:r><w:softHyphen/></w:r>", r("operate")));
    expect(textIn(b[0])).toBe("cooperate");
  });

  it("(e) a line-return character is a hard break", async () => {
    const b = await blocks(p(r("one"), "<w:r><w:cr/></w:r>", r("two")));
    expect(b[0].content?.map((n) => n.type)).toContain("hardBreak");
    expect(textIn(b[0])).toBe("one\ntwo");
  });

  it("(f) a symbol is omitted and the preview warns once", async () => {
    const d = await importDocx({
      body: p(r("a"), '<w:r><w:sym w:font="Wingdings" w:char="F0FC"/></w:r>', r("b"), '<w:r><w:sym w:font="Wingdings" w:char="F0FC"/></w:r>'),
    });
    expect(textIn(d.project.entries[0].content.content?.[0])).toBe("ab");
    expect(d.warnings.filter((w) => w === "A symbol character was omitted.")).toHaveLength(1);
  });

  it("no word is lost: every word of a mixed paragraph arrives", async () => {
    const b = await blocks(p(TAB, r("alpha"), TAB, r("beta"), "<w:r><w:noBreakHyphen/></w:r>", r("gamma"), "<w:r><w:cr/></w:r>", r("delta")));
    expect(textIn(b[0]).split(/[\s-]+/)).toEqual(["alpha", "beta", "gamma", "delta"]);
  });
});

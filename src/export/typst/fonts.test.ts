import { describe, expect, it } from "vitest";
import { newProject } from "../../model";
import type { Block } from "../document";
import type { ExportFontSource, ResolvedFont } from "../fontSource";
import { planFonts } from "./fonts";

type Spec = Partial<Record<string, ResolvedFont | null | "throw">>;
const bytes = (n: number) => new Uint8Array([n]);
const face = (family: string, n: number, embedding: "installable" | "restricted" = "installable"): ResolvedFont => ({
  bytes: bytes(n),
  family,
  exact: true,
  embedding: embedding as ResolvedFont["embedding"],
});
const styleName = (b: boolean, i: boolean) => (b ? (i ? "boldItalic" : "bold") : i ? "italic" : "regular");

// Canned answers per "Family|style"; counts every call.
function fake(spec: Spec) {
  const calls: string[] = [];
  const source: ExportFontSource = {
    async resolve(family, bold, italic) {
      const key = `${family}|${styleName(bold, italic)}`;
      calls.push(key);
      const answer = spec[key];
      if (answer === "throw") throw new Error("boom");
      return answer ?? null;
    },
  };
  return { source, calls };
}
const projectWith = (font: string) => {
  const p = newProject("Fonts");
  p.documentSettings = { ...p.documentSettings, font } as typeof p.documentSettings;
  return p;
};
const run = (text: string, fontFamily?: string, extra: object = {}) => ({ text, ...(fontFamily ? { fontFamily } : {}), ...extra });
const para = (...runs: Block["runs"]): Block => ({ kind: "paragraph", runs });
const georgia: Spec = {
  "Georgia|regular": face("Georgia", 1),
  "Georgia|bold": face("Georgia", 2),
  "Georgia|italic": face("Georgia", 3),
  "Georgia|boldItalic": face("Georgia", 4),
};
const firsts = (faces: Uint8Array[]) => faces.map((f) => f[0]);

describe("planFonts", () => {
  it("a: keywords give the base families and no faces", async () => {
    for (const [kw, name] of [["serif", "Times New Roman"], ["sans", "Arial"], ["mono", "Courier New"]]) {
      const { source, calls } = fake({});
      const { plan, faces } = await planFonts(projectWith(kw), [para(run("x"))], source);
      expect(plan.body).toBe(name);
      expect(plan.mono).toBe("Courier New");
      expect(faces).toEqual([]);
      expect(calls).toEqual([]);
    }
  });

  it("b: a chosen font gives its resolved name and four ordered faces; only resolving styles appear", async () => {
    const all = await planFonts(projectWith("Georgia"), [], fake(georgia).source);
    expect(all.plan.body).toBe("Georgia");
    expect(firsts(all.faces)).toEqual([1, 2, 3, 4]);
    const some = await planFonts(
      projectWith("Georgia"),
      [],
      fake({ "Georgia|regular": face("Georgia", 1), "Georgia|italic": face("Georgia", 3) }).source,
    );
    expect(firsts(some.faces)).toEqual([1, 3]);
    const named = await planFonts(projectWith("georgia"), [], fake({ "georgia|regular": face("Georgia Pro", 9) }).source);
    expect(named.plan.body).toBe("Georgia Pro");
  });

  it("c: a restricted chosen font gives the base family and no faces", async () => {
    const { plan, faces } = await planFonts(
      projectWith("Ayuthaya"),
      [],
      fake({ "Ayuthaya|regular": face("Ayuthaya", 1, "restricted") }).source,
    );
    expect(plan.body).toBe("Times New Roman");
    expect(faces).toEqual([]);
  });

  it("d: a chosen font that does not resolve gives the base family and no faces", async () => {
    const { plan, faces } = await planFonts(projectWith("Futura"), [], fake({}).source);
    expect(plan.body).toBe("Times New Roman");
    expect(faces).toEqual([]);
  });

  it("e: a run's family is looked up by its primary name; unresolved or restricted gives null", async () => {
    const { source } = fake({ ...georgia, "Lobster|regular": face("Lobster", 7, "restricted") });
    const { plan, faces } = await planFonts(
      projectWith("serif"),
      [para(run("a", '"Georgia", serif'), run("b", "Lobster"), run("c", "Nope"))],
      source,
    );
    expect(plan.runFamily('"Georgia", serif')).toBe("Georgia");
    expect(plan.runFamily("Lobster")).toBeNull();
    expect(plan.runFamily("Nope")).toBeNull();
    expect(plan.runFamily("Never asked")).toBeNull();
    expect(firsts(faces)).toEqual([1]);
  });

  it("f: the same family and style is resolved once", async () => {
    const { source, calls } = fake(georgia);
    await planFonts(
      projectWith("Georgia"),
      [para(run("a", "Georgia"), run("b", "Georgia"), run("c", '"Georgia", serif', { bold: true }))],
      source,
    );
    for (const k of Object.keys(georgia)) expect(calls.filter((c) => c === k).length).toBe(1);
  });

  it("g: a resolve that throws counts as null", async () => {
    const { plan, faces } = await planFonts(
      projectWith("Georgia"),
      [para(run("a", "Boom"))],
      fake({ "Georgia|regular": "throw", "Boom|regular": "throw" }).source,
    );
    expect(plan.body).toBe("Times New Roman");
    expect(plan.runFamily("Boom")).toBeNull();
    expect(faces).toEqual([]);
  });

  it("h: face order does not depend on block order", async () => {
    const spec: Spec = {
      ...georgia,
      "Zapf|regular": face("Zapf", 11),
      "Zapf|bold": face("Zapf", 12),
      "Abel|regular": face("Abel", 21),
    };
    const blocks = [para(run("a", "Zapf", { bold: true })), para(run("b", "Abel")), para(run("c", "Zapf"))];
    const one = await planFonts(projectWith("Georgia"), blocks, fake(spec).source);
    const two = await planFonts(projectWith("Georgia"), [...blocks].reverse(), fake(spec).source);
    expect(firsts(one.faces)).toEqual(firsts(two.faces));
    expect(firsts(one.faces)).toEqual([21, 1, 2, 3, 4, 11, 12]);
  });

  it("table cells and headings ask for bold; a face with another family name is dropped", async () => {
    const table: Block = {
      kind: "table",
      runs: [],
      table: { rows: [[{ header: true, blocks: [para(run("h", "Georgia"))] }]] },
    } as unknown as Block;
    const spec: Spec = { "Georgia|regular": face("Georgia", 1), "Georgia|bold": face("Georgia Bold Odd", 2) };
    const { faces } = await planFonts(projectWith("serif"), [table], fake(spec).source);
    expect(firsts(faces)).toEqual([1]);
    const ok = await planFonts(projectWith("serif"), [table], fake(georgia).source);
    expect(firsts(ok.faces)).toEqual([1, 2]);
  });
});

describe("FX-18: does the chosen typeface reach the engine", () => {
  it("control: a document typeface of Georgia with an embeddable face puts Georgia in the plan's body and its faces", async () => {
    const { plan, faces } = await planFonts(projectWith("Georgia"), [para(run("Body text"))], fake(georgia).source);
    expect(plan.body).toBe("Georgia");
    expect(firsts(faces)).toEqual([1, 2, 3, 4]);
  });

  it("control: the same with every face marked restricted (today) gives Times New Roman and no faces", async () => {
    const restricted: Spec = Object.fromEntries(
      Object.entries(georgia).map(([k, v]) => [k, face((v as ResolvedFont).family, (v as ResolvedFont).bytes[0], "restricted")]),
    );
    const { plan, faces } = await planFonts(projectWith("Georgia"), [para(run("Body text"))], fake(restricted).source);
    expect(plan.body).toBe("Times New Roman");
    expect(faces).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import type { Project } from "../../model";
import type { Footnote, ResearchData, Source } from "../types";
import { formatApa } from "./apaEngine";
import { apaInput } from "./input";
import { apaInputKey } from "./types";

// A long paper: 200 sources that share surnames, and 500 in-text citations spread over 100 sections.
// Numbers are printed so the task notes can record them; the limits are the card's (Node). The limits are checked
// against the CPU time this process used (not the clock), so a Mac busy with other work does not fail the test.
function measure<T>(run: () => T): { value: T; cpuMs: number; wallMs: number } {
  const cpu = process.cpuUsage();
  const wall = performance.now();
  const value = run();
  const used = process.cpuUsage(cpu);
  return { value, cpuMs: (used.user + used.system) / 1000, wallMs: performance.now() - wall };
}
const surnames = ["Okafor", "Lindqvist", "Brandt", "Castellano", "Whitlock", "Nakamura", "Rivera", "Mensah", "Haidar", "Raman"];
const kinds = ["journal", "book", "website", "chapter", "report", "newspaper"] as const;
const sources: Source[] = Array.from({ length: 200 }, (_, i) => ({
  id: `x${i}`,
  kind: kinds[i % 6],
  title: `Study number ${i} of things`,
  authors: [
    `${["Ann", "Bob", "Cy"][i % 3]} ${surnames[i % 10]}`,
    ...(i % 4 === 0 ? [`Dee ${surnames[(i + 3) % 10]}`] : []),
    ...(i % 7 === 0 ? ["Eve Zed", "Fay Yu"] : []),
  ],
  year: String(2010 + (i % 12)),
  journal: `Journal ${i % 5}`,
  container: `Container ${i % 5}`,
  website: "Site",
  volume: String(1 + (i % 9)),
  issue: String(1 + (i % 4)),
  pages: `${i}-${i + 9}`,
  publisher: `Press ${i % 7}`,
  url: `https://example.org/${i}`,
}));
const footnotes: Footnote[] = Array.from({ length: 500 }, (_, i) => ({ id: `m${i}`, text: "", sourceId: `x${(i * 7) % 200}`, locator: String(i + 1) }));
const research: ResearchData = { sources, notes: [], footnotes, citationStyle: "apa" };

const mark = (id: string) => ({ type: "footnoteReference", attrs: { id } });
/** Section `i` holds marks 5i to 5i+4, each in its own sentence. `word` is the one word an edit changes. */
function sectionContent(i: number, word: string) {
  const sentences = [0, 1, 2, 3, 4].map((k) => ({ type: "paragraph", content: [{ type: "text", text: `Sentence ${k} says ${word} here. ` }, mark(`m${i * 5 + k}`)] }));
  return { type: "doc", content: sentences };
}
const entries = (edited?: { index: number; word: string }) =>
  Array.from({ length: 100 }, (_, i) => ({ id: `s${i}`, kind: "section", content: sectionContent(i, edited?.index === i ? edited.word : "plain") }));
const projectOf = (list: ReturnType<typeof entries>) =>
  ({ order: list.map((e) => e.id), entries: list, research }) as unknown as Pick<Project, "order" | "entries" | "research">;

describe("APA timing", () => {
  it("rebuilding the key after a one-word edit stays under 20 ms (best of 7 edits, in a warm process)", () => {
    const base = entries();
    apaInput(projectOf(base)); // the first walk of every section (a cold start, not an edit)
    const times: number[] = [];
    const walls: number[] = [];
    for (let edit = 0; edit < 7; edit++) {
      const next = base.map((e, i) => (i === 40 + edit ? { ...e, content: sectionContent(i, `edit${edit}`) } : e));
      const { value: key, cpuMs, wallMs } = measure(() => apaInputKey(apaInput(projectOf(next))));
      times.push(cpuMs);
      walls.push(wallMs);
      expect(key.length).toBeGreaterThan(1000);
    }
    const best = Math.min(...times);
    console.log(`AP-6 timing: apaInput + apaInputKey after a one-word edit, CPU ms per edit: ${times.map((t) => t.toFixed(1)).join(" ")}; best ${best.toFixed(1)}; clock ms: ${walls.map((t) => t.toFixed(1)).join(" ")}`);
    expect(best).toBeLessThan(20);
  });

  it("a one-word edit that touches no citation gives the same key", () => {
    const one = apaInputKey(apaInput(projectOf(entries())));
    const two = apaInputKey(apaInput(projectOf(entries({ index: 12, word: "different" }))));
    expect(two).toBe(one);
  });

  it("one full format of the whole paper takes under 15 s", { timeout: 300_000 }, () => {
    const input = apaInput(projectOf(entries()));
    expect(input.clusters.length).toBe(500);
    expect(input.sources.length).toBe(200);
    const { value: result, cpuMs: elapsed, wallMs } = measure(() => formatApa(input));
    console.log(`AP-6 timing: formatApa of 200 sources and 500 citations: CPU ${elapsed.toFixed(0)} ms, clock ${wallMs.toFixed(0)} ms (references ${result.references.length})`);
    expect(result.failed).toBeUndefined();
    expect(result.references.length).toBe(200);
    expect(elapsed).toBeLessThan(15_000);
  });
});

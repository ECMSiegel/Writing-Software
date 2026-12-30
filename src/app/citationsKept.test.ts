import { createElement, useRef, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Entry, Project } from "../model";
import { createProjectIndex } from "../derived/projectIndex";
import type { FootnoteNote } from "../editor/FootnoteArea";
import { apaInput } from "../research/apa/input";
import { apaInputKey, type ApaFormatted, type ApaInput } from "../research/apa/types";
import { citationStyleOf, markKind, noteParts } from "../research/citationStyle";
import { fragmentApaInput, fragmentCitations } from "../research/fragmentCitations";
import { resolveCitationContext, type CitationContext } from "../research/noteForms";
import { sourceKinds, type Footnote, type ResearchData, type Source } from "../research/types";
import { fragmentReferenceList, referenceNumbers, sectionReferenceList, useCitations } from "./useCitations";

// How many notes were written out, and an APA answer that, like the engine's, is a new one only for another question
// and comes a step later than it was asked for.
const work = vi.hoisted(() => ({ notes: 0 }));
vi.mock("../research/citationStyle", async (original) => {
  const real = await original<typeof import("../research/citationStyle")>();
  return { ...real, noteParts: (...args: Parameters<typeof real.noteParts>) => (work.notes++, real.noteParts(...args)) };
});
const answers = vi.hoisted(() => new Map<string, unknown>());
const answer = (input: ApaInput | undefined): ApaFormatted | undefined => {
  if (!input) return undefined;
  const key = apaInputKey(input);
  if (!answers.has(key)) {
    const titles = new Map(input.sources.map((s) => [s.id, s.title]));
    const said = (id: string, sourceId: string, more: string) => [id, [{ text: `(${titles.get(sourceId)}, ${more})` }]];
    answers.set(key, {
      key, references: [],
      inText: Object.fromEntries(input.clusters.flatMap(({ ids, cites }) => ids.map((id, i) => said(id, cites[i].sourceId, cites[i].locator)))),
      inNote: Object.fromEntries(input.noteCites.map(({ id, cite }) => said(id, cite.sourceId, cite.locator))),
    });
  }
  return answers.get(key) as ApaFormatted;
};
const late = (input: ApaInput | undefined) => {
  const asked = useRef<ApaFormatted>(undefined), last = asked.current;
  asked.current = answer(input);
  return input ? last : undefined;
};
vi.mock("../research/apa/useApaFormatted", () => ({ useApaFormatted: (input: ApaInput | undefined) => late(input) }));

type Citations = ReturnType<typeof useCitations>;
/** One App through all these projects: the hook keeps its state from one to the next (React draws a component again
 *  that sets its state while it draws, 25 times at most). */
function through(steps: Project[], seen: (citations: Citations, project: Project, step: number) => void) {
  const index = createProjectIndex();
  const App = () => {
    const [step, setStep] = useState(0);
    const project = steps[step];
    const citations = useCitations({
      project, projectSummary: index.update(project), destination: "manuscript",
      editorRef: { current: null }, latestProject: { current: project },
    });
    seen(citations, project, step);
    if (step + 1 < steps.length) setStep(step + 1);
    return null;
  };
  renderToStaticMarkup(createElement(App));
}

/** What `citationsIn` answered before it kept anything: every note looked for in the whole list, and written out again. */
function before(project: Project, previous: Project | undefined) {
  const summary = createProjectIndex().update(project);
  const research = project.research;
  const isApa = citationStyleOf(research) === "apa";
  const wasApa = citationStyleOf(previous?.research) === "apa"; // what the engine was asked a step ago
  const apa = isApa && wasApa ? answer(apaInput(previous!, previous!.documentSettings)) : undefined;
  const fragmentsApa = previous && fragmentApaInput(project) ? answer(fragmentApaInput(previous)) : undefined;
  const notes = new Map(research?.footnotes.map((n) => [n.id, n]));
  const footnoteNumbers = referenceNumbers(summary.referenceOrder.filter((id) => !isApa || markKind(notes.get(id), research) === "note"));
  const context = resolveCitationContext(project, sectionReferenceList(project, summary));
  const fragments = fragmentCitations(fragmentReferenceList(project, summary), research, fragmentsApa);
  const peekIn = (numbers: Record<string, number>, context: CitationContext, answer?: ApaFormatted) => (id: string) => {
    const note = research?.footnotes.find((n) => n.id === id);
    const number = numbers[id];
    return note && number ? { number, parts: noteParts(note, research!, context[id]?.form, context[id]?.locator, answer) } : null;
  };
  return (entry: Entry) => {
    const own = entry.kind === "fragment" ? fragments[entry.id] : undefined;
    const peek = own ? peekIn(own.numbers, own.context, fragmentsApa) : peekIn(footnoteNumbers, context, apa);
    return {
      footnoteNumbers: own?.numbers ?? footnoteNumbers,
      peek,
      footnotes: (research?.footnotes ?? []).flatMap((n): FootnoteNote[] => {
        const shown = peek(n.id);
        return shown ? [{ id: n.id, number: shown.number, text: n.text, citation: shown.parts, sourced: !!n.sourceId }] : [];
      }),
    };
  };
}

const text = (value: string) => ({ type: "text", text: value });
const mark = (id: string) => ({ type: "footnoteReference", attrs: { id } });
const entry = (id: string, kind: Entry["kind"], words: string, ids: string[]): Entry =>
  ({ id, kind, title: id, text: words, updatedAt: "", origin: null, content: { type: "doc", content: [{ type: "paragraph", content: [text(words), ...ids.map(mark)] }] } });
const source = (n: number): Source => ({ id: `s${n}`, kind: sourceKinds[n % sourceKinds.length], title: `Work ${n}`, authors: [`Ann Author${n}`], year: "2001", publisher: "Press" }) as Source;
const marksOf = (e: Entry): string[] => e.content.content![0].content!.flatMap((n) => (n.type === "footnoteReference" ? [n.attrs!.id as string] : []));

/** The same "random" numbers on every run. */
const dice = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const IBID = [{ scope: "manuscript", repeats: "ibid" }, { scope: "section", repeats: "ibid" }] as const;
type Edit = (p: Project, r: ReturnType<typeof dice>) => Project;
const pick = <T,>(list: T[], r: () => number): T => list[Math.floor(r() * list.length)];
const onEntry = (p: Project, r: () => number, change: (e: Entry) => Entry): Project => {
  const at = pick(p.entries, r);
  return at ? { ...p, entries: p.entries.map((e) => (e === at ? change(e) : e)) } : p;
};
const onNote = (p: Project, r: () => number, change: (n: Footnote) => Footnote): Project => {
  const at = p.research && pick(p.research.footnotes, r);
  return at ? { ...p, research: { ...p.research!, footnotes: p.research!.footnotes.map((n) => (n === at ? change(n) : n)) } } : p;
};
const onResearch = (p: Project, change: (r: ResearchData) => Partial<ResearchData>): Project =>
  p.research ? { ...p, research: { ...p.research, ...change(p.research) } } : p;
const places = ["", " ", "12", "12", "30-31"];
const letter: Edit = (p, r) => onEntry(p, r, (e) => entry(e.id, e.kind, e.text + "x", marksOf(e)));
const edits: Record<string, Edit> = {
  letter,
  "a new mark": (p, r) => {
    const note = { id: `n${Math.floor(r() * 1e9)}`, text: r() < 0.5 ? "" : "Remark.", sourceId: r() < 0.7 ? `s${Math.floor(r() * 3)}` : undefined, locator: pick(places, r), form: pick(["auto", undefined], r) } as Footnote;
    const next = onResearch(p, (d) => ({ footnotes: r() < 0.5 ? [...d.footnotes, note] : [note, ...d.footnotes] }));
    return onEntry(next, r, (e) => { const ids = marksOf(e); ids.splice(Math.floor(r() * (ids.length + 1)), 0, note.id); return entry(e.id, e.kind, e.text, ids); });
  },
  "a mark goes": (p, r) => onEntry(p, r, (e) => entry(e.id, e.kind, e.text, marksOf(e).slice(1))),
  "marks change places": (p, r) => onEntry(p, r, (e) => entry(e.id, e.kind, e.text, marksOf(e).reverse())),
  "a mark goes over to the next section": (p) => {
    const [from, to] = p.order.map((id) => p.entries.find((e) => e.id === id)!), marks = from ? marksOf(from) : [];
    if (!to || !marks.length) return p;
    const moved = { [from.id]: marks.slice(0, -1), [to.id]: [marks.at(-1)!, ...marksOf(to)] };
    return { ...p, entries: p.entries.map((e) => (moved[e.id] ? entry(e.id, e.kind, e.text, moved[e.id]) : e)) };
  },
  "a mark of a note that stands elsewhere, or is lost": (p, r) => onEntry(p, r, (e) => entry(e.id, e.kind, e.text, [...marksOf(e), pick([...(p.research?.footnotes.map((n) => n.id) ?? []), "lost"], r)])),
  "typing in a note": (p, r) => onNote(p, r, (n) => ({ ...n, text: n.text + "y" })),
  "a note is emptied": (p, r) => onNote(p, r, (n) => ({ ...n, text: "" })),
  "another place": (p, r) => onNote(p, r, (n) => ({ ...n, locator: pick(places, r) })),
  "another source": (p, r) => onNote(p, r, (n) => ({ ...n, sourceId: pick(["s1", "s2", "gone", undefined], r) })),
  "another form": (p, r) => onNote(p, r, (n) => ({ ...n, form: pick(["auto", "full", "short"], r) as Footnote["form"], shortened: r() < 0.3 })),
  "a note goes, its mark stays": (p, r) => onResearch(p, (d) => ({ footnotes: d.footnotes.filter((n) => n !== pick(d.footnotes, r)) })),
  "two notes with one id": (p, r) => onResearch(p, (d) => ({ footnotes: d.footnotes.length ? [...d.footnotes, { ...pick(d.footnotes, r), text: "The second of them." }] : d.footnotes })),
  "a source is renamed": (p, r) => onResearch(p, (d) => ({ sources: d.sources.map((s) => (s.id === `s${Math.floor(r() * 9)}` ? { ...s, title: s.title + "!" } : s)) })),
  "a source goes": (p, r) => onResearch(p, (d) => ({ sources: d.sources.filter((_, i) => i !== Math.floor(r() * 9)) })),
  "two sources with one id": (p, r) => onResearch(p, (d) => ({ sources: d.sources.length ? [...d.sources, { ...pick(d.sources, r), title: "The second of them" }] : d.sources })),
  "a citation written by hand": (p, r) => onResearch(p, (d) => ({ sources: d.sources.map((s) => (s === pick(d.sources, r) ? { ...s, manualFull: "By hand.", manualShort: "Hand." } : s)) })),
  "sections change places": (p) => ({ ...p, order: [...p.order].reverse() }),
  "a section leaves the order": (p, r) => ({ ...p, order: p.order.filter((id) => id !== pick(p.order, r)) }),
  "a section becomes a fragment": (p, r) => onEntry(p, r, (e) => ({ ...e, kind: e.kind === "section" ? "fragment" : "section" })),
  "repeated notes": (p, r) => onResearch(p, () => ({ citationPolicy: pick([undefined, ...IBID, { scope: "section", repeats: "short" }], r) as ResearchData["citationPolicy"] })),
  "short by itself": (p, r) => onResearch(p, () => ({ autoShortNotes: r() < 0.5 })),
  "another style": (p) => onResearch(p, (d) => ({ citationStyle: d.citationStyle === "apa" ? "chicago" : "apa" })),
  "no research at all": (p, r) => (r() < 0.2 ? { ...p, research: undefined } : p),
};
const start = (r: () => number): Project => {
  const size = pick([0, 1, 12], r);
  const footnotes = Array.from({ length: size }, (_, i) => ({ id: `n${i}`, text: i % 5 ? "" : `Note ${i}.`, sourceId: i % 6 ? `s${i >> 2}` : undefined, locator: pick(places, r) })) as Footnote[];
  const ids = footnotes.map((n) => n.id);
  return {
    id: "p", title: "P", revision: 1, order: ["a", "b", "c"], documentSettings: undefined,
    entries: [entry("a", "section", "One", ids.slice(0, 5)), entry("b", "section", "", []), entry("c", "section", "Three", ids.slice(5, 9)), entry("f", "fragment", "Kept", ids.slice(9)), entry("g", "fragment", "", [])],
    research: { sources: Array.from({ length: size ? 9 : 0 }, (_, i) => source(i)), notes: [], footnotes, citationStyle: r() < 0.3 ? "apa" : undefined, autoShortNotes: r() < 0.5, citationPolicy: r() < 0.6 ? pick([...IBID], r) : undefined },
  } as unknown as Project;
};

beforeEach(() => { work.notes = 0; });

describe("the notes an editor is given", () => {
  it("are those it was given when all of them were written out on every redraw, over many made-up edits", () => {
    const names = Object.keys(edits), used = new Set<string>();
    let compared = 0, shown = 0, ibid = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const r = dice(seed), steps = [start(r)], told = ["start"];
      while (steps.length < 24) {
        const name = r() < 0.25 ? "letter" : pick(names, r);
        steps.push(edits[name](steps.at(-1)!, r));
        told.push(name); used.add(name);
      }
      through(steps, (citations, project, step) => {
        const wasIn = before(project, steps[step - 1]);
        for (const e of project.entries) {
          const got = citations.citationsIn(e), was = wasIn(e), where = `seed ${seed}, ${told.slice(0, step + 1).join(" > ")}, ${e.id}`;
          expect(got.footnotes, where).toEqual(was.footnotes);
          expect(got.footnoteNumbers, where).toEqual(was.footnoteNumbers);
          for (const id of [...(project.research?.footnotes.map((n) => n.id) ?? []), "lost", "nowhere"]) expect(got.peekNote(id), where).toEqual(was.peek(id));
          compared++; shown += got.footnotes.length; ibid += got.footnotes.filter((n) => n.citation[0]?.text.startsWith("Ibid.")).length;
        }
      });
    }
    expect(used.size).toBe(names.length);
    expect(compared).toBeGreaterThan(4_000);
    expect(shown).toBeGreaterThan(4_000);
    expect(ibid).toBeGreaterThan(60);
  }, 30_000);

  it("follow a mark into the next section, though no note and no number changes", () => {
    const p = start(() => 0.99), cites = (id: string) => ({ id, text: "", sourceId: "s0", locator: "12" }) as Footnote;
    const first = { ...p, research: { ...p.research!, footnotes: [cites("n0"), cites("n1")], citationPolicy: IBID[1] }, entries: [entry("a", "section", "", ["n0", "n1"]), entry("b", "section", "", [])] };
    const texts: string[] = [];
    through([first, { ...first, entries: [entry("a", "section", "", ["n0"]), entry("b", "section", "", ["n1"])] }], (citations, project) => {
      texts.push(citations.citationsIn(project.entries[0]).footnotes[1].citation.map((c) => c.text).join(""));
    });
    expect(texts).toEqual(["Ibid.", expect.stringContaining("Ann Author0")]);
  });

  it("are written out once, and not again for a letter typed in the text", () => {
    const r = dice(1), first = { ...start(() => 0.99) };
    const steps = [first];
    while (steps.length < 20) steps.push(letter(steps.at(-1)!, r));
    const lists = new Set<unknown>();
    through(steps, (citations, project) => { lists.add(citations.citationsIn(project.entries[0]).footnotes); });
    expect([...lists].map((list) => (list as unknown[]).length)).toEqual([9]);
    expect(work.notes).toBe(9);
  });

  it("are found by id: a change to a source goes through each list a few times, not once for every note", () => {
    let asked = 0;
    const counted = <T extends { id: string }>(item: T): T => Object.defineProperty({ ...item }, "id", { enumerable: true, get: () => (asked++, item.id) });
    const ids = Array.from({ length: 500 }, (_, i) => `n${i}`), p = start(() => 0.99);
    const first = { ...p, entries: [entry("a", "section", "One", ids.slice(0, 480)), entry("f", "fragment", "Kept", ids.slice(480))], order: ["a"],
      research: { ...p.research!, sources: Array.from({ length: 200 }, (_, i) => counted(source(i))), footnotes: ids.map((id, i) => counted({ id, text: "", sourceId: `s${i % 200}` } as Footnote)) } };
    for (const citationStyle of ["chicago", "apa"] as const) {
      const steps = [0, 1].map(() => ({ ...first, research: { ...first.research, citationStyle } }) as Project);
      asked = 0;
      through(steps, (citations, project) => { expect(citations.citationsIn(project.entries[0]).footnotes).toHaveLength(citationStyle === "apa" ? 0 : 480); });
      expect(asked, citationStyle).toBeLessThan(40 * 700); // each note looked for in the whole list: over 500,000
    }
  });
});

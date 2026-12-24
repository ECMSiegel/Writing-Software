import { describe, expect, it } from "vitest";
import type { BrowserFacts } from "./browserFacts";
import { LOW_SPACE, NOT_PROMISED, OFFLINE, ONLY_COPY, SAFARI, storageNote, webWarnings } from "./warnings";

const NOW = Date.parse("2026-12-23T12:00:00Z");
const daysAgo = (days: number) => new Date(NOW - days * 24 * 60 * 60 * 1000).toISOString();
/** A project last changed and last copied so many days ago; no copy at all with one number. */
const project = (title: string, changed: number, copied?: number) => ({
  title,
  updatedAt: daysAgo(changed),
  lastCopy: copied === undefined ? null : { at: daysAgo(copied), revision: 1, outcome: "handed" as const },
});
const FRESH = project("Shore", 0, 1);
const said = (facts: Partial<BrowserFacts>) => webWarnings({
  safari: false, online: true, persisted: true, estimate: { used: 10, quota: 100 }, projects: [FRESH], ...facts,
}, NOW);

describe("webWarnings", () => {
  const BARE = "“Tides” has changes with no copy.";
  it.each<[string, Partial<BrowserFacts>, string[]]>([
    ["a promise and a copy of this week: nothing", {}, []],
    ["the same with no network: nothing", { online: false }, []],
    ["no project: nothing, whatever else is so", { projects: [], persisted: false, estimate: { used: 90, quota: 100 } }, []],
    ["never copied", { projects: [project("Tides", 0)] }, [ONLY_COPY, BARE]],
    ["one of two never copied", { projects: [project("Tides", 0), FRESH] }, [BARE]],
    ["changed since a copy of 8 days ago", { projects: [project("Tides", 0, 8)] }, [BARE]],
    ["not changed since a copy of 8 days ago", { projects: [project("Tides", 9, 8)] }, []],
    ["three of four", { projects: [project("A", 0), project("B", 0), project("C", 0, 8), FRESH] }, ["3 projects have changes with no copy."]],
    ["no promise", { persisted: false }, [NOT_PROMISED]],
    ["a browser that does not say", { persisted: null, estimate: null }, []],
    ["Safari with no promise", { safari: true, persisted: false }, [SAFARI]],
    ["Safari with a promise", { safari: true }, []],
    ["80 percent", { estimate: { used: 80, quota: 100 } }, []],
    ["more", { estimate: { used: 81, quota: 100 } }, [LOW_SPACE]],
    ["no network, beside something else", { online: false, persisted: false }, [NOT_PROMISED, OFFLINE]],
    ["everything at once", { projects: [project("Tides", 0)], persisted: false, online: false, estimate: { used: 90, quota: 100 } },
      [BARE, LOW_SPACE, NOT_PROMISED]],
  ])("%s", (_, facts, expected) => {
    expect(said(facts)).toEqual(expected);
  });

  it("cuts a long title at 40 letters, and never names two", () => {
    expect(said({ projects: [project("é".repeat(41), 0), FRESH] })).toEqual([`“${"é".repeat(40)}…” has changes with no copy.`]);
    expect(said({ projects: [project("Tides", 0), project("Dunes", 0)] }).join(" ")).not.toMatch(/Tides|Dunes/);
  });

  it("calls nothing safe", () => {
    expect([ONLY_COPY, LOW_SPACE, SAFARI, NOT_PROMISED, OFFLINE, storageNote()].join(" ")).not.toMatch(/\b(safe|backed up|protected)\b/i);
  });
});

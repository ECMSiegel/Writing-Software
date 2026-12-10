import type { CitationPart } from "../types";

/** One invented source with the note texts Chicago should print, transcribed from the research report. */
export type Fixture = {
  id: string;
  group: string;
  rules: string[];
  confidence: "HIGH" | "MEDIUM" | "LOW";
  from: string;
  verified: boolean;
  confirmedBy?: string;
  source: Record<string, unknown> & { id: string; kind: string; title: string };
  cases: { locator: string; full: string | null; short: string | null; bibliography: string | null }[];
};

const files = import.meta.glob("./*.json", { eager: true, import: "default" }) as Record<string, Fixture[]>;

/** Every entry of fixtures/<group>.json. */
export function loadFixtures(group: string): Fixture[] {
  const entries = files[`./${group}.json`];
  if (!entries) throw new Error(`No fixture file for group "${group}"`);
  return entries;
}

/** Plain text of citation parts, with italic parts wrapped in asterisks. */
export function renderMarked(parts: CitationPart[]): string {
  return parts.map((part) => (part.italic ? `*${part.text}*` : part.text)).join("");
}

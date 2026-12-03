import { invoke } from "@tauri-apps/api/core";
import { desktop, storage } from "../storage";
import type { Entry } from "../model";

export type Hit = {
  projectId: string;
  projectTitle: string;
  entryId: string;
  entryTitle: string;
  snippet: string;
  offset: number;
};

// Browser preview stand-in: searches a list of plain texts that a spec or the preview supplies.
type PreviewText = Omit<Hit, "snippet" | "offset"> & { text: string };
let preview: PreviewText[] = [];
/** Preview and tests only: the texts the stand-in searches. */
export function seedPreviewSearch(texts: PreviewText[]) {
  preview = texts.map((t) => ({ ...t }));
}

export async function searchProjects(query: string, limit: number): Promise<Hit[]> {
  const maxHits = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 0;
  if (desktop) return invoke<Hit[]>("search_projects", { query, limit: maxHits });
  const needle = query.trim().toLowerCase();
  if (!needle || maxHits === 0) return [];
  const hits: Hit[] = [];
  if (preview.length > 0) {
    for (const { text, ...rest } of preview) {
      const match = findPhrase(text, needle);
      if (!match) continue;
      hits.push({ ...rest, snippet: snippet(text, match.start, match.end), offset: match.start });
      if (hits.length >= maxHits) break;
    }
    return hits;
  }
  // Browser preview has no Rust index, so search its isolated project store on demand.
  const { projects } = await storage.list();
  for (const summary of projects) {
    const project = await storage.load(summary.id);
    for (const entry of project.entries as Entry[]) {
      if (entry.kind !== "section") continue;
      const match = findPhrase(entry.text, needle);
      if (!match) continue;
      hits.push({
        projectId: project.id,
        projectTitle: project.title,
        entryId: entry.id,
        entryTitle: entry.title,
        snippet: snippet(entry.text, match.start, match.end),
        offset: match.start,
      });
      if (hits.length >= maxHits) return hits;
    }
  }
  return hits;
}

function findPhrase(text: string, needle: string): { start: number; end: number } | undefined {
  const lowered = text.toLowerCase();
  const index = lowered.indexOf(needle);
  if (index < 0) return undefined;

  // Lowercasing can change a character's UTF-16 length. Keep the original bounds for each
  // lowercased code unit so offsets still match the editor's UTF-16 positions.
  const starts: number[] = [];
  const ends: number[] = [];
  let offset = 0;
  for (const character of text) {
    const folded = character.toLowerCase();
    for (let i = 0; i < folded.length; i += 1) {
      starts.push(offset);
      ends.push(offset + character.length);
    }
    offset += character.length;
  }
  return { start: starts[index] ?? 0, end: ends[index + needle.length - 1] ?? text.length };
}

function snippet(text: string, start: number, end: number): string {
  const characters = Array.from(text);
  let offset = 0;
  let startIndex = 0;
  let endIndex = characters.length;
  for (let i = 0; i < characters.length; i += 1) {
    if (offset === start) startIndex = i;
    if (offset < end && offset + characters[i].length >= end) endIndex = i + 1;
    offset += characters[i].length;
  }
  return characters.slice(Math.max(0, startIndex - 80), Math.min(characters.length, endIndex + 80)).join("");
}

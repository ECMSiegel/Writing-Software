import { invoke } from "@tauri-apps/api/core";
import { desktop, storage } from "../storage";
import { entryWords, type Entry, type Project } from "../model";

export type Peek = {
  title: string;
  sections: { title: string; words: number }[];
  opening: string;
};

// Browser preview stand-in: peeks come from what a spec or the preview supplies.
const preview = new Map<string, Peek>();
/** Preview and tests only. */
export function seedPreviewPeek(id: string, peek: Peek) {
  preview.set(id, peek);
}

export function peekFromProject(project: Project): Peek {
  const byId = new Map(project.entries.map((entry) => [entry.id, entry]));
  const sections = project.order
    .map((entryId) => byId.get(entryId))
    .filter((entry): entry is Entry => entry?.kind === "section");
  const opening = sections[0]?.text ?? "";
  return {
    title: project.title,
    sections: sections.map((entry) => ({
      title: entry.title,
      words: entryWords(entry),
    })),
    opening: Array.from(opening).slice(0, 1200).join(""),
  };
}

export async function peekProject(id: string): Promise<Peek> {
  if (desktop) return invoke<Peek>("peek_project", { id });
  const seeded = preview.get(id);
  if (seeded) return seeded;
  return peekFromProject(await storage.load(id));
}

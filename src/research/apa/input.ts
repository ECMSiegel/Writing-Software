// What the APA engine is given: the sources in play, which marks are in-text citations (and which of them
// stand together as one cluster), and the notes that carry a source. Pure; the engine and worker are elsewhere.
import type { Project } from "../../model";
import type { DocumentSettings, Footnote } from "../types";
import { citedSourceOrder } from "../bibliography";
import { markKind } from "../citationStyle";
import type { ApaCite, ApaInput } from "./types";

/** Counts section walks; tests read it to show that an edit re-walks only the edited section. */
export const apaInputStats = { walks: 0 };

type Entry = Pick<Project, "entries">["entries"][number];

/** Mark ids of one section in document order; a new group starts wherever anything but spaces sits between two marks. */
const groupsOfContent = new WeakMap<object, string[][]>();

function walkGroups(content: unknown): string[][] {
  apaInputStats.walks += 1;
  const groups: string[][] = [];
  const visit = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    const value = node as { content?: unknown[] };
    if (!Array.isArray(value.content)) return;
    let current: string[] | undefined;
    for (const child of value.content) {
      const c = child as { type?: unknown; text?: unknown; attrs?: { id?: unknown } };
      if (c?.type === "footnoteReference" && typeof c.attrs?.id === "string") {
        if (!current) groups.push((current = []));
        current.push(c.attrs.id);
      } else if (c?.type === "text" && typeof c.text === "string" && c.text.trim() === "") {
        // spaces keep the group open
      } else {
        current = undefined;
        visit(child);
      }
    }
  };
  visit(content);
  return groups;
}

function sectionGroups(entry: Entry): string[][] {
  const key = entry.content as unknown as object | undefined;
  if (!key || typeof key !== "object") return [];
  let groups = groupsOfContent.get(key);
  if (!groups) groupsOfContent.set(key, (groups = walkGroups(key)));
  return groups;
}

function citeOf(note: Footnote): ApaCite {
  const cite: ApaCite = { sourceId: note.sourceId!, locator: note.locator ?? "", narrative: note.narrative === true };
  if (note.locatorLabel) cite.locatorLabel = note.locatorLabel;
  return cite;
}

export function apaInput(
  project: Pick<Project, "order" | "entries" | "research">,
  settings?: Pick<DocumentSettings, "bibliographyScope">,
): ApaInput {
  const research = project.research;
  const allSources = research?.sources ?? [];
  const footnotes = new Map((research?.footnotes ?? []).map((n) => [n.id, n]));
  const clusters: ApaInput["clusters"] = [];
  const noteCites: ApaInput["noteCites"] = [];
  const noted = new Set<string>();

  for (const id of project.order) {
    const entry = project.entries.find((candidate) => candidate.id === id && candidate.kind === "section");
    if (!entry) continue;
    for (const group of sectionGroups(entry)) {
      let open: { ids: string[]; cites: ApaCite[] } | undefined;
      for (const markId of group) {
        const note = footnotes.get(markId);
        if (!note || markKind(note, research) === "note") {
          open = undefined;
          if (note?.sourceId && !noted.has(markId)) {
            noted.add(markId);
            noteCites.push({ id: markId, cite: citeOf(note) });
          }
          continue;
        }
        const cite = citeOf(note);
        if (cite.narrative) {
          clusters.push({ ids: [markId], cites: [cite] });
          open = undefined;
        } else if (open) {
          open.ids.push(markId);
          open.cites.push(cite);
        } else {
          clusters.push((open = { ids: [markId], cites: [cite] }));
        }
      }
    }
  }

  const cited = citedSourceOrder(project);
  const listIds = settings?.bibliographyScope === "all" ? allSources.map((s) => s.id) : cited;
  const wanted = new Set([...listIds, ...cited]);
  return { sources: allSources.filter((s) => wanted.has(s.id)), listIds, clusters, noteCites };
}

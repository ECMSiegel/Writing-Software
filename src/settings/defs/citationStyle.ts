import { emptyResearch } from "../../research/types";
import { citationStyleOf, type CitationStyleId } from "../../research/citationStyle";
import { defineSetting, takeOverProjectWrite, type OpenProject } from "../store";

// `project.set` writes only `research.citationStyle` (Chicago removes the key). Every write from Settings (the row,
// Reset, reset-all, the setup file) goes through the switch below instead (AP-24): it also moves each in-text citation
// before its punctuation on the way to APA, and moves back only those on the way to Chicago (`research/apa/switchMove`,
// loaded only when the style really changes), after a snapshot "Before switching citation style" when anything moves.
// Style, text and the move records change in one mutation, one undo step. Chicago -> APA -> Chicago with no edit gives
// back the same project except the revisions. The template and page settings are never touched.
export const citationStyleSetting = defineSetting<CitationStyleId>({
  id: "research.citationStyle",
  help: "Chicago notes and bibliography, or APA 7 author-date with References. Switching moves each in-text citation across the punctuation after it, taking a snapshot first.",
  reach: "project",
  default: "chicago",
  parse: (raw) => (raw === "chicago" || raw === "apa" ? raw : undefined),
  label: "Citation style",
  tab: "writing",
  group: "This document",
  subgroup: "Page numbers and notes",
  order: 35,
  keywords: ["APA", "Chicago", "references", "bibliography"],
  control: {
    kind: "choice",
    options: [
      { value: "chicago", label: "Chicago" },
      { value: "apa", label: "APA 7" },
    ],
  },
  project: {
    get: (project) => citationStyleOf(project.research),
    set: (project, value) => {
      if (value === "apa") return { ...project, research: { ...(project.research ?? emptyResearch()), citationStyle: "apa" } };
      if (!project.research || project.research.citationStyle === undefined) return project;
      const { citationStyle: _removed, ...research } = project.research;
      return { ...project, research };
    },
  },
});

/** Thrown from inside `mutate` to leave the project untouched (App's mutate pushes no undo entry for a change that throws). */
const stop = Symbol("no switch");
let switching: Promise<void> = Promise.resolve();

takeOverProjectWrite(citationStyleSetting, (value, open) => {
  // One switch at a time, so a second choice made during a snapshot starts from where the first one ended.
  switching = switching.then(() => switchTo(value, open)).catch(() => undefined);
});

async function switchTo(value: CitationStyleId, open: () => OpenProject) {
  const first = open().project;
  if (!first || citationStyleOf(first.research) === value) return; // nothing to do, and the move code is not loaded
  const id = first.id;
  const { switchMove } = await import("../../research/apa/switchMove");
  for (let snapped = false; ; snapped = true) {
    const { project, mutate, snapshot, notify } = open();
    if (!project || project.id !== id || !mutate) return; // another project was opened meanwhile
    let needsSnapshot = false;
    try {
      // Decided inside mutate, on the project as it is at this moment (the binding can lag one render behind).
      mutate(
        (p) => {
          if (p.id !== id || citationStyleOf(p.research) === value) throw stop;
          const move = switchMove(p, value);
          if (move.moved > 0 && !snapped) {
            needsSnapshot = true;
            throw stop;
          }
          return citationStyleSetting.project!.set(move.project, value);
        },
        undefined,
        { label: "Switch citation style", undo: true },
      );
      return;
    } catch (error) {
      if (error !== stop) throw error;
    }
    if (!needsSnapshot || !snapshot) return; // no way to take a snapshot: no text is changed
    try {
      await snapshot("Before switching citation style");
    } catch {
      // A failed snapshot (or the save flush inside it) ends the switch: nothing changes, and the person is told once.
      notify?.("Could not save a snapshot -- the citation style was not changed.");
      return;
    }
  }
}

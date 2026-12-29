import type { ComponentProps, Dispatch, SetStateAction } from "react";
import type { Transaction } from "@tiptap/pm/state";
import type { Project } from "../model";
import type { ChangeOptions } from "../undo/stack";
import type { ProjectSidebar } from "../components/ProjectSidebar";
import { scrollSections } from "./sectionScroll";
import { requestNoteFocus } from "../research/panel/useResearchPanel";
import { emptyResearch } from "../research/types";

export type SidebarHandlersInput = {
  project: Project;
  setPreview: Dispatch<SetStateAction<Project | null>>;
  /** A row's plain click opens its entry in the focused pane; with `beside`, in the pane beside. */
  selectEntry: (id: string, beside?: boolean) => void;
  /** Set only while "Scroll through sections" is on; a manuscript section's row brings it into view instead. */
  revealSection: ((id: string, caret: "start") => void) | null;
  setSettingsOpen: Dispatch<SetStateAction<boolean>>;
  openCard: (footnoteId?: string) => void;
  setDestination: Dispatch<SetStateAction<string>>;
  setFocusSource: Dispatch<SetStateAction<string | undefined>>;
  setFullResearch: Dispatch<SetStateAction<boolean>>;
  setResearchTab: Dispatch<SetStateAction<"sources" | "notes">>;
  setFocusFootnote: Dispatch<SetStateAction<string | undefined>>;
  setResearchEpoch: Dispatch<SetStateAction<number>>;
  mutate: (
    change: (p: Project) => Project,
    edit?: { entryId: string; transaction: Transaction },
    undo?: ChangeOptions,
  ) => void;
};

export function makeSidebarHandlers({
  project,
  setPreview,
  selectEntry,
  revealSection,
  setSettingsOpen,
  openCard,
  setDestination,
  setFocusSource,
  setFullResearch,
  setResearchTab,
  setFocusFootnote,
  setResearchEpoch,
  mutate,
}: SidebarHandlersInput): Pick<
  ComponentProps<typeof ProjectSidebar>,
  "onSelect" | "onDestination" | "onCollectionSelect" | "onCollectionAdd"
> {
  return {
    onSelect: (id, beside) => {
      if (!revealSection || beside || !scrollSections(project).some((e) => e.id === id)) return selectEntry(id, beside);
      // As selectEntry, with the reveal in place of switching the pane.
      revealSection(id, "start");
      setPreview(null);
      setDestination("manuscript");
    },
    onDestination: (id) => {
      if (id === "settings") { setSettingsOpen(true); return; }
      if (id === "research") openCard();
      setPreview(null); // any sidebar destination leaves a version's pages
      setDestination(id);
      setFocusSource(undefined);
    },
    onCollectionSelect: (group, id) => {
      setPreview(null);
      // Bibliography is a page listed under Research: it asks for no panel.
      setDestination(id === "bibliography" ? id : group);
      if (id === "bibliography") return;
      if (project.research?.notes.some((n) => n.id === id)) {
        setFullResearch(true);
        setResearchTab("notes");
        setFocusFootnote(undefined);
        setFocusSource(id); // the panel unfolds the notes for it
        setResearchEpoch((n) => n + 1);
      } else {
        setFullResearch(true);
        setResearchTab("sources");
        setFocusFootnote(undefined);
        setFocusSource(id);
        setResearchEpoch((n) => n + 1);
      }
    },
    onCollectionAdd: (group) => {
      // Adding a research note needs the panel's Notes tab.
      setFullResearch(true);
      setDestination(group);
      setResearchTab("notes");
      setFocusFootnote(undefined);
      setFocusSource(undefined);
      setResearchEpoch((n) => n + 1);
      const id = crypto.randomUUID();
      mutate((p) => ({
        ...p,
        research: {
          ...(p.research ?? emptyResearch()),
          notes: [
            ...(p.research?.notes ?? []),
            { id, kind: "personal", text: "" },
          ],
        },
      }), undefined, { undo: true, label: "Add note", discrete: true });
      requestNoteFocus(id);
    },
  };
}

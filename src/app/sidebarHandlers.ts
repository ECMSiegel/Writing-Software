import type { ComponentProps, Dispatch, SetStateAction } from "react";
import type { Transaction } from "@tiptap/pm/state";
import type { Project } from "../model";
import type { ChangeOptions } from "../undo/stack";
import type { ProjectSidebar } from "../components/ProjectSidebar";
import { scrollSections } from "./sectionScroll";
import { requestNoteFocus } from "../research/panel/useResearchPanel";

export type SidebarHandlersInput = {
  project: Project;
  preview: Project | null;
  setPreview: Dispatch<SetStateAction<Project | null>>;
  scrollToSection: (id: string, viaKeyboard: boolean) => void;
  /** A row's plain click opens its entry in the focused pane; with `beside`, in the pane beside. */
  selectEntry: (id: string, beside?: boolean) => void;
  /** SC-23: set only while "Scroll through sections" is on; a manuscript section's row brings it into view instead. */
  revealSection: ((id: string, caret: "start") => void) | null;
  setSettingsOpen: Dispatch<SetStateAction<boolean>>;
  openCard: (footnoteId?: string) => void;
  setDestination: Dispatch<SetStateAction<string>>;
  setFocusSource: Dispatch<SetStateAction<string | undefined>>;
  setMode: Dispatch<SetStateAction<"write" | "read">>;
  setFullResearch: Dispatch<SetStateAction<boolean>>;
  setResearchTab: Dispatch<SetStateAction<"sources" | "notes" | "footnotes">>;
  setFocusFootnote: Dispatch<SetStateAction<string | undefined>>;
  setResearchEpoch: Dispatch<SetStateAction<number>>;
  addAnnotation: () => void;
  snapshot: () => void;
  mutate: (
    change: (p: Project) => Project,
    edit?: { entryId: string; transaction: Transaction },
    undo?: ChangeOptions,
  ) => void;
};

export function makeSidebarHandlers({
  project,
  preview,
  setPreview,
  scrollToSection,
  selectEntry,
  revealSection,
  setSettingsOpen,
  openCard,
  setDestination,
  setFocusSource,
  setMode,
  setFullResearch,
  setResearchTab,
  setFocusFootnote,
  setResearchEpoch,
  addAnnotation,
  snapshot,
  mutate,
}: SidebarHandlersInput): Pick<
  ComponentProps<typeof ProjectSidebar>,
  "onSelect" | "onScrollToSection" | "onDestination" | "onCollectionSelect" | "onCollectionAdd"
> {
  return {
    onSelect: (id, beside) => {
      if (!revealSection || beside || !scrollSections(project).some((e) => e.id === id)) return selectEntry(id, beside);
      // As selectEntry, with the reveal in place of switching the pane (SD7).
      revealSection(id, "start");
      setPreview(null);
      setDestination("manuscript");
      setMode("write");
    },
    onScrollToSection: (id, viaKeyboard) => {
      if (!preview) return scrollToSection(id, viaKeyboard);
      setPreview(null); // leave the version first; Read is drawn again by the next frame
      requestAnimationFrame(() => scrollToSection(id, viaKeyboard));
    },
    onDestination: (id) => {
      if (id === "settings") { setSettingsOpen(true); return; }
      if (id === "research") openCard();
      setPreview(null); // any sidebar destination leaves a version's pages
      setDestination(id);
      setFocusSource(undefined);
      if (id === "read") setMode("read");
      else if (id !== "history") setMode("write");
    },
    onCollectionSelect: (group, id) => {
      setPreview(null);
      // Bibliography is a page listed under Research: it asks for no panel.
      setDestination(group === "research" && id === "bibliography" ? id : group);
      setMode("write");
      if (id === "bibliography") return;
      if (
        group === "research" &&
        project.research?.notes.some((n) => n.id === id)
      ) {
        setFullResearch(true);
        setResearchTab("notes");
        setFocusFootnote(undefined);
        setFocusSource(undefined);
        setResearchEpoch((n) => n + 1);
      } else if (group === "research") {
        setFullResearch(true);
        setResearchTab("sources");
        setFocusFootnote(undefined);
        setFocusSource(id);
        setResearchEpoch((n) => n + 1);
      }
    },
    onCollectionAdd: (group) => {
      if (group === "comments") addAnnotation();
      else if (group === "history") snapshot();
      else {
        // Adding a research note needs the panel's Notes tab.
        setFullResearch(true);
        setDestination(group);
        setMode("write");
        setResearchTab("notes");
        setFocusFootnote(undefined);
        setFocusSource(undefined);
        setResearchEpoch((n) => n + 1);
        const id = crypto.randomUUID();
        mutate((p) => ({
          ...p,
          research: {
            ...(p.research ?? {
              sources: [],
              notes: [],
              footnotes: [],
            }),
            notes: [
              ...(p.research?.notes ?? []),
              { id, kind: "personal", text: "" },
            ],
          },
        }), undefined, { undo: true, label: "Add note", discrete: true });
        requestNoteFocus(id);
      }
    },
  };
}

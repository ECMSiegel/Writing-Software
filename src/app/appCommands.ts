import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import { flushSync } from "react-dom";
import type { AppCommands } from "../actions/context";
import { nextTheme, type Appearance } from "../appearance";
import { selectComment, setDeletedOpen } from "../comments/commentViewStore";
import type { Annotation, Entry, Project, Version } from "../model";
import type { SaveQueue } from "../save-queue";
import type { PaneContent } from "../split";
import { storage } from "../storage";
import { dropTimeline, setUndoProject } from "../undo/timeline";
import type { Destination } from "./destinations";
import { framesUp } from "./ProjectDialogs";

type AppCommandDeps = {
  queue: SaveQueue;
  current: MutableRefObject<Project | null>;
  opening: MutableRefObject<boolean>;
  readyForLinks: boolean;
  settingsOpen: boolean;
  setSettingsOpen: Dispatch<SetStateAction<boolean>>;
  preview: Project | null;
  busy: boolean;
  versions: Version[] | null;
  setNotice: (text: string) => void;
  run: (action: () => Promise<void>) => Promise<void>;
  saveAll: () => Promise<void>;
  selectEntry: (id: string) => void;
  open: (id: string, sectionId?: string | null) => Promise<void>;
  trashProject: (id: string) => Promise<void>;
  setTabs: Dispatch<SetStateAction<{ id: string; title: string }[]>>;
  setProject: Dispatch<SetStateAction<Project | null>>;
  resetPanels: (to: Destination) => void;
  add: (kind: Entry["kind"]) => void;
  addTopSection: () => void;
  snapshot: () => void;
  setExportMenuOpen: Dispatch<SetStateAction<boolean>>;
  describeBeside: (target: PaneContent) => string | null;
  setAppearance: Dispatch<SetStateAction<Appearance>>;
  setPreview: Dispatch<SetStateAction<Project | null>>;
  writing: boolean;
  setDestination: Dispatch<SetStateAction<Destination>>;
  commentJump: (annotation: Annotation, quiet?: boolean) => void;
  openIds: Set<string>;
  visitSection: (id: string, caret: "keep") => unknown;
  paletteOpen: boolean;
  modalOpen: boolean;
  setPaletteOpen: Dispatch<SetStateAction<boolean>>;
};

/** App-level commands an action can call. Made on every render of the app. */
export function makeAppCommands({
  queue, current, opening, readyForLinks, settingsOpen, setSettingsOpen, preview, busy, versions, setNotice, run, saveAll,
  selectEntry, open, trashProject, setTabs, setProject, resetPanels, add, addTopSection, snapshot, setExportMenuOpen,
  describeBeside, setAppearance, setPreview, writing, setDestination, commentJump, openIds, visitSection,
  paletteOpen, modalOpen, setPaletteOpen,
}: AppCommandDeps): AppCommands {
  const covered = () => framesUp() > (settingsOpen ? 1 : 0); // by a dialog other than Settings, which goes by itself
  // A number half typed in Settings is kept, as when its field is left.
  const leaveSettings = () => void (settingsOpen && (document.activeElement as HTMLElement | null)?.blur(), setSettingsOpen(false));
  return {
    save: () => void run(saveAll),
    // A personalword://open link. Only ids in the saved project list open (a project in the Trash,
    // or one whose journal outlived it, is never brought back); busy screens refuse with a notice.
    openProjectLink: readyForLinks
      ? async (projectId: string, sectionId: string | null) => {
          if (covered() || preview || busy || versions) return setNotice("Finish what is open first -- then open the link again.");
          if (opening.current) return setNotice("Another project is opening -- open the link again in a moment.");
          leaveSettings();
          // The project already on screen: no reload, so its undo history and unsaved typing stay.
          if (current.current?.id === projectId) {
            if (!sectionId) return;
            if (current.current.entries.some((e) => e.id === sectionId && e.kind === "section")) selectEntry(sectionId);
            else setNotice("That section was not found.");
            return;
          }
          await run(async () => {
            const { projects } = await storage.list();
            if (!projects.some((s) => s.id === projectId))
              return setNotice("That project is not in your list (it may be in Recently deleted).");
            await open(projectId, sectionId);
            const opened = current.current;
            if (sectionId && opened?.id === projectId && !opened.entries.some((e) => e.id === sectionId && e.kind === "section"))
              setNotice("Opened the project -- that section was not found.");
          });
        }
      : undefined,
    openRestored: async (id: string) => {
      if (covered()) return false;
      leaveSettings();
      await run(() => open(id));
      return current.current?.id === id;
    },
    trashProject,
    // Drive (web): a newer copy comes in only while the project has no tab; what was here goes to History.
    reopenProject: import.meta.env.VITE_FOLIO_HOME === "web"
      ? (id: string) => run(async () => {
          if (opening.current) return;
          await saveAll();
          await queue.safeToLeave(id);
          // Drawn at once, so that no tab names the project when it is read.
          flushSync(() => {
            setTabs((tabs) => tabs.filter((t) => t.id !== id));
            dropTimeline(id);
            if (current.current?.id === id) {
              setUndoProject(null);
              current.current = null;
              setProject(null);
              resetPanels("manuscript");
            }
          });
          await open(id);
        })
      : undefined,
    toggleSidebar: () => window.dispatchEvent(new Event("personal-word:toggle-sidebar")),
    findInProject: () => window.dispatchEvent(new Event("personal-word:find-in-project")),
    newSection: () => { if (current.current) add("section"); },
    newFragment: () => add("fragment"),
    addHeader: addTopSection,
    askSnapshot: () => { if (current.current) snapshot(); },
    openExport: () => { if (current.current) setExportMenuOpen(true); },
    describeBeside,
    toggleAppearance: () =>
      setAppearance((a) => ({
        ...a,
        theme: nextTheme(a.theme, window.matchMedia("(prefers-color-scheme: dark)").matches),
      })),
    goToComment: (id: string, quiet?: boolean) => {
      const annotation = current.current?.annotations?.find((a) => a.id === id);
      if (!annotation) return;
      selectComment(id);
      setPreview(null); // as choosing a section does: nothing of a comment shows on a version's pages
      if (!current.current?.entries.some((e) => e.id === annotation.entryId)) {
        setDeletedOpen(true);
        // Its one card stands beside the manuscript: from a page of its own, that is where to go.
        if (!writing) setDestination("manuscript");
        return;
      }
      // A comment from before anchors has none: its words are looked for on the way there.
      if (annotation.quote && (!annotation.anchor || (annotation.anchor.status === "attached" && !annotation.anchor.lost))) {
        commentJump(annotation, quiet);
        return;
      }
      if (!openIds.has(annotation.entryId)) {
        visitSection(annotation.entryId, "keep");
        setDestination("manuscript");
      }
    },
    togglePalette: () => {
      if (paletteOpen) setPaletteOpen(false);
      else if (!modalOpen) {
        setPaletteOpen(true);
      }
    },
  };
}

import { createContext, useContext } from "react";
import type { Editor } from "@tiptap/react";
import type { Project } from "../model";
import type { TabId } from "../settings/store";
import type { ChangeOptions } from "../undo/stack";
import type { PaneContent } from "../split";

/** Where an undo was asked for. */
export type UndoSource = "key" | "button" | "menu" | "palette" | "notice";

/** App-level commands an action can call. App.tsx fills this in once. */
export type AppCommands = {
  /** Opens a link through the usual project loading and save path. */
  openProjectLink?: (projectId: string, sectionId: string | null) => Promise<void>;
  /** Moves a project to the Trash the safe way: saves first, snapshots, sets it aside with its date, closes its tabs, offers Undo. */
  trashProject: (id: string) => Promise<void>;
  save: () => void;
  toggleSidebar: () => void;
  findInProject: () => void;
  newSection: () => void;
  newFragment: () => void;
  addHeader: () => void;
  askSnapshot: () => void;
  openExport: () => void;
  toggleAppearance: () => void;
  /** Selects a comment and shows its card, jumping to its words when they are still there (K8.3). `quiet`: no notice. */
  goToComment: (id: string, quiet?: boolean) => void;
  /** The line under an "Open beside": the pane it would replace, or that Research steps aside, or that there is no room. */
  describeBeside?: (target: PaneContent) => string | null;
  togglePalette: () => void;
};

/** Commands only the open writer can run (it owns the editor chrome). Absent when no writer is on screen. */
export type WriterCommands = {
  focusMode: () => void;
  focusToolbar: () => void;
  keepAsFragment: () => void;
  /** The toolbar's guards: the open entry is a section and there is a paragraph or selection to move. */
  canKeepAsFragment: () => boolean;
  /** There is a paragraph or selection to comment on. */
  canComment: () => boolean;
  link: () => void;
  comment: () => void;
  zoomStep: (direction: 1 | -1) => void;
  /** Page view on or off, the same toggle as the toolbar button. */
  togglePageView: () => void;
  /** Opens the alt-text popover for the selected picture. */
  editImageAlt: () => void;
  /** MN-10: the writer's live state, read for the Mac menu's check marks. */
  isPageView: () => boolean;
  isFocusMode: () => boolean;
};

export type AppContext = {
  project: Project | null;
  activeEntryId: string | null;
  editor: Editor | null;
  onProjects: boolean;
  /** Answers with the id of the undo step it made (`opts.undo`), else null. */
  mutate: (change: (p: Project) => Project, opts?: ChangeOptions) => number | null;
  /** One press of undo or redo in the open project. True: it was answered, if only with the reason why not. */
  performUndo: (source: UndoSource) => boolean;
  performRedo: (source: UndoSource) => boolean;
  /** Takes back exactly this step, if the project is open and the step can still be undone. */
  undoStep: (projectId: string, stepId: number) => boolean;
  undoAvailable: () => boolean;
  redoAvailable: () => boolean;
  select: (entryId: string) => void;
  go: (destination: string) => void;
  /** False when that destination is not on offer for this project (a hidden Bibliography). */
  canGo: (destination: string) => boolean;
  openSettings: (tab?: TabId) => void;
  /** Until the undo stack lands, the action button is not shown. */
  notify: (text: string, action?: { label: string; run: () => void }) => void;
  /** A notice that offers to take back this one step; without a step it only says `text`. */
  notifyUndo: (text: string, stepId?: number | null) => void;
  /** `quiet`: the app's own safety copy, kept without a notice. */
  snapshot: (name: string, opts?: { quiet?: boolean }) => Promise<void>;
  refreshLibrary: () => Promise<void>;
  app: AppCommands;
  writer?: WriterCommands;
};

const Context = createContext<AppContext | null>(null);
export const AppContextProvider = Context.Provider;

export function useAppContext(): AppContext {
  const ctx = useContext(Context);
  if (!ctx) throw new Error("useAppContext needs the app's AppContextProvider");
  return ctx;
}

/** The context when a provider is above, else null (for pieces that also render on their own). */
export function useOptionalAppContext(): AppContext | null {
  return useContext(Context);
}

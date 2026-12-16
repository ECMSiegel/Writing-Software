import { createContext, useContext } from "react";
import type { Editor } from "@tiptap/react";
import type { Project } from "../model";
import type { TabId } from "../settings/store";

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
  /** Until the undo stack lands, `opts` is accepted and ignored. */
  mutate: (change: (p: Project) => Project, opts?: { label?: string; undo?: boolean }) => void;
  select: (entryId: string) => void;
  go: (destination: string) => void;
  /** False when that destination is not on offer for this project (a hidden Bibliography). */
  canGo: (destination: string) => boolean;
  openSettings: (tab?: TabId) => void;
  /** Until the undo stack lands, the action button is not shown. */
  notify: (text: string, action?: { label: string; run: () => void }) => void;
  snapshot: (name: string) => Promise<void>;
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

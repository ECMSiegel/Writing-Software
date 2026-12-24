import { BookMarked, BookOpen, History, Layers, Library, List, MessageSquare, type LucideIcon } from "lucide-react";
import { commentCount } from "../comments/commentOrder";
import type { Project } from "../model";

export type SidebarRow = {
  id: string;
  label: string;
  icon: LucideIcon | null;
  place: "contents" | "top" | "bottom";
  /** The writer can switch this row off for a project. */
  hideable: boolean;
  /** The "Go to ..." command's words, after "Go to ". */
  goLabel: string;
  /** A number at the end of the row. */
  count?: (p: Project) => number;
  /** The row switches comment view on and off; it opens no page and lists nothing. */
  toggles?: true;
};

/** The sidebar's built-in rows, declared once. The bottom rows are in their default order. */
export const sidebarRows: SidebarRow[] = [
  { id: "contents", label: "Contents", icon: List, place: "top", hideable: true, goLabel: "Contents" },
  { id: "fragments", label: "Fragments", icon: Layers, place: "contents", hideable: true, goLabel: "Fragments" },
  { id: "research", label: "Research", icon: BookMarked, place: "contents", hideable: true, goLabel: "Research" },
  { id: "bibliography", label: "Bibliography", icon: Library, place: "contents", hideable: false, goLabel: "Bibliography" },
  { id: "read", label: "Read manuscript", icon: BookOpen, place: "bottom", hideable: true, goLabel: "Read" },
  { id: "comments", label: "Comments", icon: MessageSquare, place: "bottom", hideable: true, goLabel: "Comments", count: commentCount, toggles: true },
  { id: "history", label: "Snapshots & history", icon: History, place: "bottom", hideable: true, goLabel: "Snapshots & history" },
  { id: "settings", label: "Settings", icon: null, place: "bottom", hideable: false, goLabel: "Settings" },
];

/** The helpers below read and write `Project.sidebarHidden`. Ids this version does not know stay stored. */
export const rowShown = (p: Project, id: string): boolean => !(p.sidebarHidden ?? []).includes(id);

export const withRowHidden = (p: Project, id: string): Project => ({
  ...p,
  sidebarHidden: [...new Set([...(p.sidebarHidden ?? []), id])],
});

export const withRowShown = (p: Project, id: string): Project => ({
  ...p,
  sidebarHidden: [...new Set(p.sidebarHidden)].filter((x) => x !== id),
});

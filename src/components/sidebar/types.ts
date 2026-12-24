import type { Dispatch, MutableRefObject, RefObject, SetStateAction } from "react";
import type { Entry, Project } from "../../model";
import type { ResearchNote } from "../../research/types";
import type { PaneContent } from "../../split";
import type { SectionColours, Swatch } from "../../appearance";
import type { useDragReorder } from "../useDragReorder";
import type { useRovingLists } from "../rovingList";
import type { RailItem } from "../SpyRail";
import type { useSidebarFind } from "./useSidebarFind";
import type { useSidebarMenu } from "./useSidebarMenu";
import { builtInBottomRows, builtInGroups } from "../../organization/groups";
import { sidebarRows } from "../../organization/sidebarRows";

export type Props = {
  project: Project;
  active: string;
  mode: "write" | "read";
  query: string;
  onQuery: (q: string) => void;
  onRenameProject: (title: string) => void;
  hoverReveal: boolean;
  /** A section goes into top-level section `group` (HS9; default Manuscript), below `after` when given. */
  onAdd: (kind: Entry["kind"], group?: string, after?: string) => void;
  /** HS9 custom top-level sections: add (name dialog), rename any heading, delete a custom one. */
  onAddGroup?: () => void;
  onRenameGroup?: (id: string) => void;
  /** Drops a built-in heading's custom name (shown only while it has one). */
  onResetGroupName?: (id: string) => void;
  /** The open project's effective built-in header colours; set only in the Color palette, where
   *  every header's menu ends with a colour row (T12). */
  headerColours?: SectionColours;
  /** Picks a header's colour: a built-in id or a custom header id. */
  onHeaderColour?: (id: string, colour: Swatch) => void;
  onDeleteGroup?: (id: string) => void;
  /** Moves a section entry into another manuscript-type top-level section. */
  onMoveToGroup?: (entryId: string, groupId: string) => void;
  /** beside: Cmd/Ctrl+click opens the entry in the right split pane. */
  onSelect: (id: string, beside?: boolean) => void;
  /** A footnote hit in Find in project: opens its section and selects the marker. Without it the hit opens the section only. */
  onGoToFootnote?: (footnoteId: string) => void;
  /** The row's open-beside button: opens the entry in the right split pane. */
  onOpenBeside?: (target: PaneContent) => void;
  onRename: (e: Entry) => void;
  /** The row menu's Delete: App's confirm and safety snapshot. */
  onDelete?: (e: Entry) => void;
  /** Deletes selected sections in one snapshot and one Undo step. */
  onDeleteMany?: (entries: Entry[]) => void;
  /** Deletes an unlinked research source after confirmation and a safety snapshot. */
  onDeleteSource?: (id: string) => void;
  onReorder: (id: string, to: number) => void;
  /** Moves a fragment to position `to` among all fragments. */
  onReorderFragment?: (id: string, to: number) => void;
  /** The fragment just kept by a pointer click: its row (or the collapsed heading) slides in once. */
  newFragmentId?: string;
  /** Moves a research source or note to position `to` in its own list. */
  onReorderResearch?: (list: "sources" | "notes", id: string, to: number) => void;
  onRead: () => void;
  onVersions: () => void;
  activeDestination?: string;
  /** True while the floating citation card is on screen (lights no sidebar heading, SB-1). */
  cardOpen?: boolean;
  /** The panel ("research" or "fragments") that steps aside while three panes need its room. */
  stoodAside?: string;
  /** Ids open on screen: the main pane's entry, or both split panes' entries
      (a source PDF as `pdf:<sourceId>`). Their rows and section headers are lit. */
  openIds?: ReadonlySet<string>;
  /** Read mode: the section the reader is in (scrollspy line drawn active). */
  readActiveId?: string;
  /** Read mode: a scrollspy line click scrolls the Read view to that section. */
  onScrollToSection?: (id: string, viaKeyboard: boolean) => void;
  /** 0..1: how far the open section or fragment (Write mode) or the section being read
      (Read mode) is scrolled; drawn on the one active Manuscript or Fragments line. */
  spyProgress?: number;
  /** The research source open in the Research panel (its line is drawn active). */
  activeResearchId?: string;
  onDestination?: (id: string) => void;
  groupOrder?: string[];
  onGroupOrder?: (ids: string[]) => void;
  onBottomOrder?: (ids: string[]) => void;
  /** Bottom features switched off for this project; "settings" is never hidden. */
  hiddenGroups?: string[];
  collectionItems?: Record<string, CollectionRow[]>;
  onCollectionSelect?: (group: string, id: string) => void;
  onCollectionAdd?: (group: string) => void;
  /** Settings > General "Floating sidebar and research" (wave 5, C2). */
  floating?: boolean;
  /** App's useMarginFit result for the left margin (src/components/floating.ts):
      `top`/`bottom` are viewport px; `width` is the room the margin leaves. */
  floatFit?: { fits: boolean; width: number; top: number; bottom: number };
  /** WS-1: the workspace fit has tucked the pinned sidebar for now; it behaves as unpinned. */
  tucked?: boolean;
  /** WS-1 (W3): Toggle sidebar, the reveal key and the pin button bring a tucked sidebar back, docked for the session. */
  onBringBack?: () => void;
  /** A7: how wide the docked sidebar may be dragged. */
  sidebarMax?: number;
  /** WS-1: the stored dock (pin and width), sent whenever it changes. */
  onDock?: (dock: { pinned: boolean; width: number }) => void;
};

/** One Research, Comments or History row. */
export type CollectionRow = {
  id: string;
  title: string;
  detail?: string;
  depth?: 0 | 1;
  beside?: PaneContent;
};

/** A drag hook's row props, without the item type (the rows only read the index). */
export type DragHandle = { rowProps: ReturnType<typeof useDragReorder<unknown>>["rowProps"] };

/** Everything a section, a bottom row or the Research body reads from ProjectSidebar. */
export type SidebarCtx = {
  props: Props;
  project: Project;
  mode: "write" | "read";
  active: string;
  collapsed: Record<string, boolean>;
  toggleFold: (id: string) => void;
  selectedIds: string[];
  setSelectedIds: Dispatch<SetStateAction<string[]>>;
  selectionAnchor: MutableRefObject<string | null>;
  topOrder: string[];
  bottomOrder: string[];
  isTop: (id: string) => boolean;
  labelOf: (id: string) => string;
  moveGroup: (id: string, to: number) => void;
  moveBottom: (id: string, to: number) => void;
  groupDrag: DragHandle;
  bottomDrag: DragHandle;
  fragmentDrag: DragHandle;
  sourceDrag: DragHandle;
  noteDrag: DragHandle;
  bottomGroupsContainer: RefObject<HTMLElement | null>;
  bottomKeys: ReturnType<typeof useRovingLists>;
  find: ReturnType<typeof useSidebarFind>;
  menu: ReturnType<typeof useSidebarMenu>;
  msGroups: string[];
  selectDestination: (id: string) => void;
  openCollectionItem: (group: string, item: CollectionRow) => void;
  collectionRailItem: (group: string, item: CollectionRow) => RailItem;
  keyPick: (event: React.KeyboardEvent, id: string, groupIds: readonly string[], canMultiSelect: boolean) => boolean;
  clickEntry: (event: React.MouseEvent<HTMLButtonElement>, id: string, groupIds: readonly string[], canMultiSelect: boolean) => void;
  openCustomColour: (id: string, current: string) => void;
};

/** Groups whose lists collapse with a chevron on the group title. */
export const collapsibleGroups = ["manuscript", "fragments", "research"];
export const workspaceGroups: string[] = [...builtInGroups, ...builtInBottomRows];
/** Feature shortcuts that sit at the bottom of the sidebar. */
export const bottomGroups: string[] = [...builtInBottomRows];
export const rowById = new Map(sidebarRows.map((row) => [row.id, row]));

/** Research note kinds; App.tsx passes one as a note row's `detail`. */
export const NOTE_KINDS = new Set<string>(
  ["quote", "paraphrase", "personal"] satisfies ResearchNote["kind"][],
);

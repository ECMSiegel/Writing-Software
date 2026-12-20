import { ColourInput } from "./controls/ColourField";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useNewFragmentRow } from "../research/snipMotion";
import {
  Book,
  BookMarked,
  BookOpen,
  ChevronDown,
  Columns2,
  FileText,
  History,
  Layers,
  Library,
  MessageSquare,
  MoreHorizontal,
  Pin,
  PinOff,
  Plus,
  Search,
  StickyNote,
  X,
} from "lucide-react";
import { type Project, type Entry } from "../model";
import type { ResearchNote } from "../research/types";
import type { PaneContent } from "../split";
import { readSidebarPreferences, writeSidebarPreferences } from "../sidebarPreferences";
import { allActions } from "../actions/core";
import { requestFind } from "../editor/find";
import { REPLACE_IN_PROJECT_EVENT, findFootnotesInProject, findInProject } from "../organization/replaceAll";
import { findTextRanges } from "../organization/findCore";
import { tintPaint } from "../looks/controls";
import { ContextMenu, type ContextMenuItem, type ContextMenuSwatches } from "./ContextMenu";
import { useClearPicksOnEscape } from "./useClearPicksOnEscape";
import { SWATCHES, type SectionColours, type Swatch } from "../appearance";
import { keyboardMove } from "./dragReorder";
import { useDragReorder } from "./useDragReorder";
import { bottomRows, groupOf, groupTitle, isManuscriptGroup, manuscriptGroupOrder, topGroupOrder } from "../organization/groups";
import { prune as pruneSelection, range as selectionRange, reorderSelection, toggle as toggleSelection } from "../organization/selection";
import { useSpyDock } from "./scrollspy";
import { useRovingLists } from "./rovingList";
import { SpyRail, type RailItem } from "./SpyRail";
import { scrollFadeRef, watchScrollFade } from "./scrollFade";
import { focusByKey } from "./focusByKey";
import { OverflowTip } from "./OverflowTip";
import "./drag-reorder.css";
import "./scrollspy.css";
import "./floating.css";
import "./scroll-fade.css";
export const workspaceGroups = [
  "manuscript",
  "fragments",
  "research",
  "read",
  "comments",
  "history",
  "settings",
];
/** Groups whose lists collapse with a chevron on the group title. */
export const collapsibleGroups = ["manuscript", "fragments", "research"];
/** Feature shortcuts that sit at the bottom of the sidebar. */
export const bottomGroups = ["read", "comments", "history", "settings"];

type Props = {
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
  /** WS-1: the stored dock (pin and width), sent whenever it changes. */
  onDock?: (dock: { pinned: boolean; width: number }) => void;
};

/** One Research, Comments or History row. */
type CollectionRow = {
  id: string;
  title: string;
  detail?: string;
  depth?: 0 | 1;
  beside?: PaneContent;
};

/** Research note kinds; App.tsx passes one as a note row's `detail`. */
const NOTE_KINDS = new Set<string>(
  ["quote", "paraphrase", "personal"] satisfies ResearchNote["kind"][],
);

/** The leading 16 px icon of a collection row. Every row in the three list
 *  groups carries one, so their labels start where Manuscript rows start.
 *  Sources and notes are only distinguishable here by `detail`, which App.tsx
 *  sets from `ResearchNote["kind"]` (wave-5 plan, A1). */
function collectionRowIcon(group: string, item: CollectionRow) {
  if (item.id.startsWith("pdf:")) return FileText;
  if (item.id === "bibliography") return Library;
  if (group === "comments") return MessageSquare;
  if (group === "history") return History;
  return item.detail && NOTE_KINDS.has(item.detail) ? StickyNote : Book;
}

function CollectionRowIcon({
  group,
  item,
}: {
  group: string;
  item: CollectionRow;
}) {
  const Icon = collectionRowIcon(group, item);
  return <Icon size={16} />;
}

/** Owns one section's drag hook, so each top-level section (a variable number, HS9) gets its own
 *  without calling a hook in a loop. Renders no element: rows stay children of the entry list. */
function DragScope<T>({
  items,
  onReorder,
  children,
}: {
  items: readonly T[];
  onReorder: (from: number, to: number) => void;
  children: (drag: ReturnType<typeof useDragReorder<T>>) => React.ReactNode;
}) {
  const drag = useDragReorder({ items, onReorder });
  return <>{children(drag)}</>;
}

/** T12: the colour row at the end of a header's menu. A custom header with no colour of its own
 *  shows (and marks) the project's Manuscript colour. */
function headerColourRow(
  id: string,
  colours: SectionColours,
  pick: (id: string, colour: Swatch) => void,
  own?: Swatch,
  onCustom?: (id: string, current: string) => void,
): ContextMenuSwatches {
  const builtIn = id === "manuscript" || id === "fragments" || id === "research";
  const value = builtIn ? colours[id] : (own ?? colours.manuscript);
  return {
    kind: "swatches",
    label: "Colour",
    value,
    onCustom: onCustom && (() => onCustom(id, value)),
    options: SWATCHES.map((s) => ({ id: s, label: s[0].toUpperCase() + s.slice(1), colour: `var(--swatch-${s})` })),
    onPick: (colour) => pick(id, colour as Swatch),
  };
}

export function ProjectSidebar(props: Props) {
  const {
    project,
    active,
    mode,
    query,
    onQuery,
    onRenameProject,
    hoverReveal,
    onAdd,
    onSelect,
    onRename,
    onReorder,
    onRead,
    onVersions,
  } = props;
  const [prefs, setPrefs] = useState(() => {
    const { width, pinned } = readSidebarPreferences(localStorage);
    return { width, pinned };
  });
  // Settings "Reset everything" rewrites the stored width and pin, then fires this event.
  useEffect(() => {
    const reread = () => {
      const { width, pinned } = readSidebarPreferences(localStorage);
      setPrefs((old) => (old.width === width && old.pinned === pinned ? old : { width, pinned }));
    };
    window.addEventListener("personal-word:sidebar-prefs-changed", reread);
    return () => window.removeEventListener("personal-word:sidebar-prefs-changed", reread);
  }, []);
  // Custom header colours are painted for the mode showing (tintPaint): re-render when the Mac switches light/dark.
  const [, setSchemeTick] = useState(0);
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const bump = () => setSchemeTick((n) => n + 1);
    media.addEventListener("change", bump);
    return () => media.removeEventListener("change", bump);
  }, []);
  // The Custom colour picker lives here, outside the menu, so it stays mounted while the native
  // panel is open. Only the native `change` event commits: a drag in the panel fires `input`.
  const customInput = useRef<HTMLInputElement>(null);
  const customFor = useRef("");
  const onHeaderColourRef = useRef(props.onHeaderColour);
  onHeaderColourRef.current = props.onHeaderColour;
  const openCustomColour = (id: string, current: string) => {
    const input = customInput.current;
    if (!input) return;
    customFor.current = id;
    const shown = current.startsWith("#") ? current : getComputedStyle(document.documentElement).getPropertyValue(`--swatch-${current}`).trim();
    input.value = /^#[0-9a-f]{6}$/i.test(shown) ? shown : "#000000";
    try { if (input.showPicker) input.showPicker(); else input.click(); } catch { input.click(); }
  };
  useEffect(() => {
    const input = customInput.current;
    const commit = () => onHeaderColourRef.current?.(customFor.current, input!.value as Swatch);
    input?.addEventListener("change", commit);
    return () => input?.removeEventListener("change", commit);
  }, []);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const titleButtonRef = useRef<HTMLButtonElement>(null);
  const suppressTitleBlur = useRef(false);
  const [titleRefocus, setTitleRefocus] = useState(false);
  const commitTitle = () => {
    const next = titleDraft.trim();
    if (next && next !== project.title) onRenameProject(next);
    setEditingTitle(false);
  };
  useEffect(() => {
    if (!editingTitle && titleRefocus) {
      titleButtonRef.current?.focus();
      setTitleRefocus(false);
    }
  }, [editingTitle, titleRefocus]);
  const [revealed, setRevealed] = useState(false);
  const [focusKey, setFocusKey] = useState(0);
  // Docked on screen: pinned and not tucked by the workspace fit (WS-1). A tucked sidebar acts unpinned.
  const docked = prefs.pinned && !props.tucked;
  const pinnedRef = useRef(docked);
  const tuckedRef = useRef(props.tucked);
  tuckedRef.current = props.tucked;
  const bringBackRef = useRef(props.onBringBack);
  bringBackRef.current = props.onBringBack;
  const groupsContainer = useRef<HTMLDivElement>(null);
  const bottomGroupsContainer = useRef<HTMLElement>(null);
  pinnedRef.current = docked;
  const reveal = (focus = false) => {
    setRevealed(true);
    if (focus) setFocusKey((n) => n + 1);
  };
  useEffect(() => {
    if (focusKey)
      aside.current
        ?.querySelector<HTMLElement>(".sidebar-title-row .sidebar-pin")
        ?.focus();
  }, [focusKey]);
  // Bring a tucked sidebar back (W3): docked if it fits, else shown as an overlay; nothing is saved.
  const bringBack = () => {
    bringBackRef.current?.();
    setRevealed(true);
  };
  // A layout effect: the reveal must land before the browser moves focus out of the now-inert sidebar.
  useLayoutEffect(() => {
    if (!props.tucked) setRevealed(false);
    // A tuck must not hide the control that has keyboard focus: the sidebar stays shown as an overlay.
    else if (aside.current?.contains(document.activeElement) && document.activeElement?.matches(":focus-visible")) setRevealed(true);
  }, [props.tucked]);
  useEffect(() => {
    const toggle = () => {
      if (tuckedRef.current) return bringBack();
      setPrefs((p) => ({ ...p, pinned: !p.pinned }));
      setRevealed(false);
    };
    const revealSidebar = () => {
      if (pinnedRef.current || tuckedRef.current) toggle();
      else reveal(true);
    };
    window.addEventListener("personal-word:toggle-sidebar", toggle);
    window.addEventListener("personal-word:reveal-sidebar", revealSidebar);
    return () => {
      window.removeEventListener("personal-word:toggle-sidebar", toggle);
      window.removeEventListener("personal-word:reveal-sidebar", revealSidebar);
    };
  }, []);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const selectionAnchor = useRef<string | null>(null);
  useClearPicksOnEscape(selectedIds.length, () => {
    setSelectedIds([]);
    selectionAnchor.current = null;
  });
  useEffect(() => setCollapsed({}), [project.id]);
  useEffect(() => {
    setSelectedIds([]);
    selectionAnchor.current = null;
  }, [project.id]);
  const [localOrder, setLocalOrder] = useState(workspaceGroups);
  // Move and Delete act on the selection, so it never holds rows that are hidden by the
  // search or a collapsed header.
  useEffect(() => {
    const shown = project.order.filter((entryId) => {
      const entry = project.entries.find((x) => x.id === entryId);
      return !!entry && !collapsed[groupOf(project, entry)] && matches(entry);
    });
    setSelectedIds((current) => pruneSelection(current, shown) as string[]);
  }, [query, collapsed]); // eslint-disable-line react-hooks/exhaustive-deps
  const [localBottomOrder, setLocalBottomOrder] = useState(() => bottomRows(project));
  const aside = useRef<HTMLElement>(null);
  const searchReturnTo = useRef<HTMLElement | null>(null);
  useNewFragmentRow(aside, props.newFragmentId);
  useEffect(() => {
    // Spread the stored value first so fields this component does not own
    // (the floating switch) survive its writes.
    writeSidebarPreferences(localStorage, {
      ...readSidebarPreferences(localStorage),
      ...prefs,
      hover: hoverReveal,
    });
    props.onDock?.({ pinned: prefs.pinned, width: prefs.width });
  }, [prefs, hoverReveal]);
  useEffect(() => {
    setLocalOrder(workspaceGroups);
    setLocalBottomOrder(bottomRows(project));
  }, [project.id]);
  const hiddenGroups = props.hiddenGroups ?? [];
  // The three built-in sections plus any custom top-level sections (HS9), in sidebar order.
  // When App owns the order (onGroupOrder given) only the project's saved order counts, so a
  // restored version without one cannot keep a stale session order (HS9 review fix).
  const topOrder = topGroupOrder({
    ...project,
    sidebarOrder: props.onGroupOrder ? props.groupOrder : localOrder,
  });
  const isTop = (id: string) => topOrder.includes(id);
  const msGroups = manuscriptGroupOrder(project);
  const labelOf = (id: string) => (isTop(id) ? groupTitle(project, id) : labels[id]);
  const bottomOrder = bottomRows({
    ...project,
    bottomOrder: props.onBottomOrder ? project.bottomOrder : localBottomOrder,
  }, hiddenGroups);
  const order = [...topOrder, ...bottomOrder];
  const moveGroup = (id: string, to: number) => {
    if (!isTop(id)) return;
    const top = topOrder.filter((x) => x !== id);
    top.splice(Math.max(0, Math.min(topOrder.length - 1, to)), 0, id);
    const next = [...top, ...bottomGroups];
    setLocalOrder(next);
    props.onGroupOrder?.(next);
  };
  const moveBottom = (id: string, to: number) => {
    if (isTop(id)) return;
    const next = bottomOrder.filter((x) => x !== id);
    next.splice(Math.max(0, Math.min(bottomOrder.length - 1, to)), 0, id);
    const hiddenOrder = (project.bottomOrder ?? []).filter(
      (row) => bottomGroups.includes(row) && hiddenGroups.includes(row) && !next.includes(row),
    );
    const saved = [...next, ...hiddenOrder];
    if (props.onBottomOrder) props.onBottomOrder(saved);
    else setLocalBottomOrder(saved);
  };
  const selectDestination = (id: string) => {
    props.onDestination?.(id);
    if (id === "read") onRead();
    if (id === "history") onVersions();
  };
  /** Shift+Enter picks a range from the anchor and Shift+Cmd+Enter toggles one row, on the
   *  row's own key handler (WebKit does not copy modifiers onto the click Enter makes). */
  const keyPick = (
    event: React.KeyboardEvent,
    id: string,
    groupIds: readonly string[],
    canMultiSelect: boolean,
  ) => {
    if (event.key !== "Enter" || !event.shiftKey || !canMultiSelect || mode !== "write") return false;
    event.preventDefault();
    pick(event.metaKey || event.ctrlKey, id, groupIds);
    return true;
  };
  const pick = (command: boolean, id: string, groupIds: readonly string[]) => {
    if (command) {
      setSelectedIds((current) => toggleSelection(current, id));
      selectionAnchor.current ??= id;
      return;
    }
    // SC-11 step 4: with nothing picked yet a range starts from the lit row (`active`: in the scrolling view the viewed
    // section, which a scroll moves without a click); once picking has started it keeps its anchor.
    const from = (selectedIds.length ? selectionAnchor.current : null) ?? active;
    setSelectedIds((current) => selectionRange(current, groupIds, from, id));
    selectionAnchor.current = groupIds.includes(from) ? from : id;
  };
  const clickEntry = (
    event: React.MouseEvent<HTMLButtonElement>,
    id: string,
    groupIds: readonly string[],
    canMultiSelect: boolean,
  ) => {
    const command = event.metaKey || event.ctrlKey;
    if (canMultiSelect && mode === "write" && event.shiftKey) {
      event.preventDefault();
      pick(command, id, groupIds);
      return;
    }
    if (command) {
      setSelectedIds([]);
      selectionAnchor.current = null;
      onSelect(id, true);
      return;
    }
    setSelectedIds([]);
    selectionAnchor.current = id;
    onSelect(id);
  };
  const startResize = (event: React.PointerEvent) => {
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    // Floating: the drawn width is capped by the margin, so the drag starts
    // from it and stops at the margin's room.
    const start = event.clientX,
      width = isFloating ? floatWidth : prefs.width,
      max = isFloating ? Math.max(190, floatWidth, props.floatFit!.width) : 520;
    const move = (e: PointerEvent) =>
      setPrefs((p) => ({
        ...p,
        width: Math.max(190, Math.min(max, width + e.clientX - start)),
      }));
    const stop = () => {
      handle.removeEventListener("pointermove", move as EventListener);
      handle.removeEventListener("pointerup", stop);
    };
    handle.addEventListener("pointermove", move as EventListener);
    handle.addEventListener("pointerup", stop, { once: true });
  };
  const sections = project.order
    .map((id) => project.entries.find((e) => e.id === id))
    .filter((e): e is Entry => !!e);
  const findHits = query ? findInProject(project, query, { caseSensitive: false, wholeWord: false }) : [];
  /** SB-2: a result's snippet with each match of the query (the search's own rule) in a `.search-hit`. */
  const markHits = (snippet: string) => {
    const pieces: React.ReactNode[] = [];
    let at = 0;
    for (const [from, to] of findTextRanges(snippet, query, { caseSensitive: false, wholeWord: false })) {
      if (from > at) pieces.push(snippet.slice(at, from));
      pieces.push(<span key={from} className="search-hit">{snippet.slice(from, to)}</span>);
      at = to;
    }
    if (at < snippet.length) pieces.push(snippet.slice(at));
    return pieces;
  };
  const footnoteHits = query ? findFootnotesInProject(project, query, { caseSensitive: false, wholeWord: false }) : [];
  const replaceLabel = allActions().find((a) => a.id === "edit.replaceInProject")?.label ?? "";
  const matches = (e: Entry) =>
    !query || (e.title + " " + e.text).toLowerCase().includes(query.toLowerCase());
  /** The section entries listed under one manuscript-type top-level section (all, or shown). */
  const allIn = (gid: string) => sections.filter((e) => groupOf(project, e) === gid);
  const shownIn = (gid: string) => allIn(gid).filter(matches);
  const allFragments = project.entries.filter((e) => e.kind === "fragment");
  const fragmentEntries = allFragments.filter(matches);
  // Research rows: Bibliography is a fixed first row; each source is one
  // draggable unit with its PDF row; notes are their own list. App.tsx tells
  // notes from sources by `detail` (a note kind) and names a PDF `pdf:<sourceId>`.
  const shownItem = (item: CollectionRow) =>
    !query ||
    (item.title + " " + item.detail).toLowerCase().includes(query.toLowerCase());
  let bibliographyRow: CollectionRow | undefined;
  const sourceUnits: { id: string; rows: CollectionRow[] }[] = [];
  const noteRows: CollectionRow[] = [];
  // A `pdf:` row with no source of its own is a standalone Research PDF.
  const looseRows: CollectionRow[] = [];
  for (const item of props.collectionItems?.research ?? []) {
    if (item.id === "bibliography") bibliographyRow = item;
    else if (item.id.startsWith("pdf:")) {
      const unit = sourceUnits.find((u) => "pdf:" + u.id === item.id);
      if (unit) unit.rows.push(item);
      else looseRows.push(item);
    }
    else if (item.detail && NOTE_KINDS.has(item.detail)) noteRows.push(item);
    else sourceUnits.push({ id: item.id, rows: [item] });
  }
  const shownSources = sourceUnits
    .map((u) => ({ ...u, rows: u.rows.filter(shownItem) }))
    .filter((u) => u.rows.length > 0);
  const shownNotes = noteRows.filter(shownItem);
  const shownLoose = looseRows.filter(shownItem);
  const allSourceIds = sourceUnits.map((u) => u.id);
  const allNoteIds = noteRows.map((n) => n.id);
  // Rows drag with the pointer; Option+Up/Down (`chord`) is the keyboard way.
  const groupDrag = useDragReorder({
    items: topOrder,
    onReorder: (from, to) => moveGroup(topOrder[from], to),
  });
  const bottomDrag = useDragReorder({
    items: bottomOrder,
    onReorder: (from, to) => moveBottom(bottomOrder[from], to),
    byPointer: true,
  });
  const fragmentDrag = useDragReorder({
    items: fragmentEntries,
    onReorder: (from, to) =>
      props.onReorderFragment?.(
        fragmentEntries[from].id,
        allFragments.indexOf(fragmentEntries[to]),
      ),
  });
  const sourceDrag = useDragReorder({
    items: shownSources,
    onReorder: (from, to) =>
      props.onReorderResearch?.(
        "sources",
        shownSources[from].id,
        allSourceIds.indexOf(shownSources[to].id),
      ),
  });
  const noteDrag = useDragReorder({
    items: shownNotes,
    onReorder: (from, to) =>
      props.onReorderResearch?.(
        "notes",
        shownNotes[from].id,
        allNoteIds.indexOf(shownNotes[to].id),
      ),
  });
  // Keyboard reorder: one live region announces each move, and focus returns
  // to the moved row (found by data-row-id) after the re-render.
  const [announcement, setAnnouncement] = useState("");
  // Clear, then write on the next frame: the same text twice (e.g. "already last") is a
  // React no-op, and a screen reader re-reads a live region only when its text is rewritten.
  const announceFrame = useRef(0);
  const announce = (text: string) => {
    cancelAnimationFrame(announceFrame.current);
    setAnnouncement("");
    announceFrame.current = requestAnimationFrame(() => setAnnouncement(text));
  };
  useEffect(() => () => cancelAnimationFrame(announceFrame.current), []);
  const pendingFocus = useRef<string | null>(null);
  useEffect(() => {
    const id = pendingFocus.current;
    if (!id) return;
    pendingFocus.current = null;
    aside.current
      ?.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(id)}"]`)
      ?.focus();
  });
  /** Option+Up/Down on a focused row or heading moves it past its neighbour
   *  among the rows shown, at once (no drag state, nothing animates). */
  const chord = (
    e: React.KeyboardEvent,
    id: string,
    title: string,
    shown: readonly string[],
    all: readonly string[],
    move: ((id: string, to: number) => void) | undefined,
  ) => {
    const dir = keyboardMove(e);
    if (!dir || !move || !shown.includes(id)) return;
    e.preventDefault();
    moveBy(dir, id, title, shown, all, move);
  };
  /** One step up (-1) or down (1) among the rows shown: the chord and the
   *  context menu's Move items. `focusId` is the row refocused afterwards. */
  const moveBy = (
    dir: -1 | 1,
    id: string,
    title: string,
    shown: readonly string[],
    all: readonly string[],
    move: (id: string, to: number) => void,
    focusId = id,
  ) => {
    const next = shown[shown.indexOf(id) + dir];
    if (next === undefined) {
      announce(`${title} is already ${dir < 0 ? "first" : "last"}`);
      return;
    }
    const to = all.indexOf(next);
    move(id, to);
    pendingFocus.current = focusId;
    announce(`Moved ${title} to position ${to + 1} of ${all.length}`);
  };
  // Right-click / Shift+F10 / ContextMenu-key menu on rows and group headings (wave 5, E4).
  const [menu, setMenu] = useState<{
    x: number;
    y: number;
    rowId: string;
    label: string;
    items: ContextMenuItem[];
    target?: { kind: "section" | "fragment"; id: string };
    viaKeyboard: boolean;
  } | null>(null);
  const menuRow = useRef<string | null>(null);
  menuRow.current = menu?.rowId ?? null;
  const closeMenu = useCallback((restore: boolean) => {
    const rowId = menuRow.current;
    setMenu(null);
    if (rowId && restore)
      focusByKey(aside.current?.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(rowId)}"]`));
  }, []);
  /** Move up / Move down items, disabled at the ends of the rows shown. */
  const moveItems = (
    id: string,
    title: string,
    shown: readonly string[],
    all: readonly string[],
    move: ((id: string, to: number) => void) | undefined,
    focusId = id,
  ): ContextMenuItem[] =>
    move
      ? ([-1, 1] as const).map((dir) => ({
          label: dir < 0 ? "Move up" : "Move down",
          disabled: shown[shown.indexOf(id) + dir] === undefined,
          run: () => moveBy(dir, id, title, shown, all, move, focusId),
        }))
      : [];
  /** contextmenu and Shift+F10 / ContextMenu-key handlers for one row button;
   *  other keys go on to `onKeyDown` (the chord). */
  const menuProps = (
    rowId: string,
    title: string,
    items: () => ContextMenuItem[],
    onKeyDown?: (e: React.KeyboardEvent) => void,
    target?: { kind: "section" | "fragment"; id: string },
  ) => ({
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      setMenu({ x: e.clientX, y: e.clientY, rowId, label: `${title} actions`, items: items(), target, viaKeyboard: false });
    },
    onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
      if ((e.shiftKey && e.key === "F10") || e.key === "ContextMenu") {
        e.preventDefault();
        const r = e.currentTarget.getBoundingClientRect();
        setMenu({ x: r.left, y: r.bottom, rowId, label: `${title} actions`, items: items(), target, viaKeyboard: true });
        return;
      }
      onKeyDown?.(e);
    },
  });
  /** Presses on controls inside a row stay clicks, edits and text selections. */
  const onRow =
    (down: (e: React.PointerEvent<HTMLElement>) => void, skip: string) =>
    (e: React.PointerEvent<HTMLElement>) => {
      if (e.target instanceof Element && e.target.closest(skip)) return;
      down(e);
    };
  // Line rail (wave 6 T7b): one SpyRail per list group, a button per item (named by its title);
  // the row buttons stay as they are. useSpyDock magnifies the lines by pointer proximity.
  useSpyDock(groupsContainer);
  // Each section (its heading and rows) is one Tab stop; the open row is the way in, else the heading.
  // Not while the sidebar is hidden: measuring a hidden sidebar would drop keyboard focus out of it (a tuck
  // that keeps the focused control shown has to reveal it first).
  const shownRef = useRef(true);
  const rovingRoot = useMemo(() => ({ get current() { return shownRef.current ? groupsContainer.current : null; } }), []);
  const bottomRovingRoot = useMemo(() => ({ get current() { return shownRef.current ? bottomGroupsContainer.current : null; } }), []);
  const sectionKeys = useRovingLists(rovingRoot, {
    lists: ".sidebar-group",
    rows: ".group-heading, .entry-row",
    preferred: (list) => list.querySelector<HTMLElement>(".entry-row[data-open] .entry-main"),
  });
  // The bottom rows (Read, Comments, History, Settings): one Tab stop, Up and Down between them.
  const bottomKeys = useRovingLists(bottomRovingRoot, {
    lists: ".sidebar-bottom-groups",
    rows: ".group-heading",
  });
  const openCollectionItem = (group: string, item: CollectionRow) => {
    if (item.beside) {
      props.onOpenBeside?.(item.beside);
      return;
    }
    selectDestination(group);
    props.onCollectionSelect?.(group, item.id);
  };
  const collectionRailItem = (group: string, item: CollectionRow): RailItem => ({
    id: item.id,
    title: item.title,
    state:
      item.id === props.activeDestination || item.id === props.activeResearchId
        ? "active"
        : props.openIds?.has(item.id)
          ? "open"
          : "idle",
    onActivate: () => openCollectionItem(group, item),
  });
  const labels: Record<string, string> = {
    manuscript: "Manuscript",
    fragments: "Fragments",
    research: "Research",
    read: "Read manuscript",
    comments: "Comments",
    history: "Snapshots & history",
    settings: "Settings",
  };
  /** One Research, Comments or History row. Research passes the chord handler
   *  (sources, notes) and, for a note, its drag props (a source's unit carries its own). */
  const collectionRow = (
    group: string,
    item: CollectionRow,
    onKeyDown?: (e: React.KeyboardEvent) => void,
    drag?: ReturnType<typeof noteDrag.rowProps>,
    moves?: () => ContextMenuItem[],
  ) => {
    const open = () => {
      if (item.beside) {
        props.onOpenBeside?.(item.beside);
        return;
      }
      selectDestination(group);
      props.onCollectionSelect?.(group, item.id);
    };
    return (
    <div
      className={
        "entry-row" +
        (item.id === props.activeDestination ? " selected" : "") +
        (item.beside ? " has-beside" : "")
      }
      data-depth={item.depth ?? 0}
      data-open={props.openIds?.has(item.id) ? "" : undefined}
      key={item.id}
      {...drag}
      onPointerDown={
        drag ? onRow(drag.onPointerDown, ".collection-open-beside, .spy-line") : undefined
      }
    >
      <button
        className="entry-main row"
        data-row-id={item.id}
        {...(group === "research"
          ? menuProps(
              item.id,
              item.title,
              () => [
                { label: "Open", run: open },
                ...(item.beside && props.onOpenBeside
                  ? [{ label: "Open beside", run: () => props.onOpenBeside?.(item.beside!) }]
                  : []),
                ...(moves?.() ?? []),
                ...(group === "research" && item.id !== "bibliography" && !item.beside && !item.detail && props.onDeleteSource
                  ? [{ label: "Delete source", danger: true, run: () => props.onDeleteSource?.(item.id) }]
                  : []),
              ],
              onKeyDown,
            )
          : { onKeyDown })}
        onClick={open}
      >
        <CollectionRowIcon group={group} item={item} />
        <OverflowTip label={item.title} rowFocus><span>{item.title}</span></OverflowTip>
      </button>
      {item.beside && props.onOpenBeside && (
        <div className="entry-trail row-trail cluster gap-0 flush-end">
          <button
            className="collection-open-beside slot"
            type="button"
            aria-label={`Open ${item.title} beside`}
            title="Open beside"
            onClick={() => props.onOpenBeside?.(item.beside!)}
          >
            <Columns2 size={16} />
          </button>
        </div>
      )}
    </div>
    );
  };
  const expanded = docked || revealed;
  shownRef.current = expanded;
  // Floating (wave 5, C3): only when the setting is on and the left margin has
  // room; otherwise the normal pinned panel or overlay below.
  const isFloating = !!(props.floating && props.floatFit?.fits);
  const floatWidth = Math.min(prefs.width, props.floatFit?.width ?? prefs.width);
  // A list row cut off by the scrolling group list sits as half a line; the E2
  // scroll fade masks that edge in both the docked and floating sidebar.
  useEffect(
    () => (groupsContainer.current ? watchScrollFade(groupsContainer.current) : undefined),
    [isFloating],
  );
  const shell = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (docked || isFloating || !revealed) return;
    // The pointer may already be over the page after a keyboard reveal. Let the press through.
    const dismiss = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element) || shell.current?.contains(target) || target.closest('[role="menu"], [role="dialog"]')) return;
      setRevealed(false);
    };
    document.addEventListener("pointerdown", dismiss, true);
    return () => document.removeEventListener("pointerdown", dismiss, true);
  }, [docked, isFloating, revealed]);
  const floatTop = props.floatFit?.top ?? 0;
  // floatFit is in viewport px; the shell is placed inside .app, which sits
  // below the project tabs, so convert to the parent's box. The parent also gets
  // --float-width, so the footer (a sibling's child) can start clear of the
  // bottom rows (floating.css).
  useLayoutEffect(() => {
    const el = shell.current;
    const parent = el?.parentElement;
    const box = parent?.getBoundingClientRect();
    if (!el || !parent || !box || !isFloating) return;
    el.style.setProperty("--float-top", Math.max(0, floatTop - box.top) + "px");
    parent.style.setProperty("--float-width", floatWidth + "px");
    return () => {
      parent.style.removeProperty("--float-width");
    };
  }, [isFloating, floatTop, floatWidth]);
  const group = (id: string, index: number) => {
    const ms = isManuscriptGroup(project, id);
    const custom = ms && id !== "manuscript";
    const customTint = custom ? project.groups?.find((g) => g.id === id)?.colour : undefined;
    const collection = ms || [
      "manuscript",
      "fragments",
      "research",
      "comments",
      "history",
    ].includes(id);
    const kind =
      ms
        ? "section"
        : id === "fragments"
          ? "fragment"
          : "research";
    const entries =
      ms
        ? shownIn(id)
        : id === "fragments"
          ? fragmentEntries
          : [];
    const groupAll = ms ? allIn(id).map((x) => x.id) : [];
    const dragGroup = isTop(id)
      ? groupDrag.rowProps(index)
      : bottomDrag.rowProps(bottomOrder.indexOf(id));
    const reorderRows = isTop(id) ? topOrder : bottomOrder;
    const reorder = isTop(id) ? moveGroup : moveBottom;
    // Manuscript has no page of its own: its heading lights only through an open section
    // (below), so a stale destination cannot light it over a fragment on screen (T244).
    // The floating citation card lights no heading (SB-1).
    const titleSelected =
      (props.activeDestination === id && !ms && !(id === "research" && props.cardOpen)) ||
      (id === "read" && mode === "read");
    // A section is lit when it is the open destination or holds an open entry
    // (search and collapse do not change that). Bottom groups keep their own look.
    const open =
      isTop(id) &&
      (titleSelected ||
        (id === "research"
          ? (props.collectionItems?.research ?? []).some((i) => props.openIds?.has(i.id))
          : ms
            ? allIn(id).some((e) => props.openIds?.has(e.id))
            : project.entries.some((e) => e.kind === kind && props.openIds?.has(e.id))));
    const railItems: RailItem[] =
      id === "research"
        ? [
            ...(bibliographyRow && shownItem(bibliographyRow) ? [bibliographyRow] : []),
            ...shownSources.flatMap((unit) => unit.rows),
            ...shownLoose,
            ...shownNotes,
          ].map((item) => collectionRailItem(id, item))
        : entries.map((e) => ({
            id: e.id,
            title: e.title,
            state:
              (mode === "read"
                ? ms && props.readActiveId === e.id
                : active === e.id && (!props.openIds || props.openIds.has(e.id)))
                ? "active"
                : props.openIds?.has(e.id)
                  ? "open"
                  : "idle",
            progress: props.spyProgress,
            onActivate: (event: React.MouseEvent) => {
              if (mode === "read" && ms) props.onScrollToSection?.(e.id, event.detail === 0);
              else onSelect(e.id);
            },
          }));
    /** The only open section is the one already shown: "Open beside" has nothing to put beside it. */
    const onlyOpen = (id: string) => props.openIds?.size === 1 && props.openIds.has(id);
    /** One section or fragment row's menu (right-click, Shift+F10, and the row's More button). */
    const rowItemsFor = (e: Entry) => (): ContextMenuItem[] => [
      { label: "Open", run: () => onSelect(e.id) },
      ...(props.onOpenBeside
        ? [{ label: "Open beside", disabled: onlyOpen(e.id), run: () => props.onOpenBeside?.({ kind: "entry", id: e.id }) }]
        : []),
      { label: "Rename", run: () => onRename(e) },
      ...(ms
        ? moveItems(e.id, e.title, entries.map((x) => x.id), groupAll, onReorder)
        : moveItems(
            e.id,
            e.title,
            fragmentEntries.map((x) => x.id),
            allFragments.map((x) => x.id),
            props.onReorderFragment,
          )),
      ...(ms ? [{ label: "New section below", run: () => onAdd("section", id, e.id) }] : []),
      ...(ms && props.onMoveToGroup
        ? msGroups
            .filter((g) => g !== id)
            .map((g) => ({ label: "Move to " + groupTitle(project, g), run: () => props.onMoveToGroup?.(e.id, g) }))
        : []),
      ...(props.onDelete
        ? [{ label: "Delete", danger: true, run: () => props.onDelete?.(e) }]
        : []),
    ];
    const selectedSections = sections.filter((entry) => selectedIds.includes(entry.id));
    /** The menu for a picked range; [] when the row is not in one or nothing applies to it. */
    const selectedMenuItems = (e: Entry): ContextMenuItem[] => {
      const chosen = selectedIds.includes(e.id) && selectedSections.length > 1
        ? selectedSections
        : [];
      if (!chosen.length) return [];
      const alreadyIn = (groupId: string) => chosen.every((entry) => groupOf(project, entry) === groupId);
      return [
        ...(props.onMoveToGroup ? msGroups : [])
          .filter((groupId) => !alreadyIn(groupId))
          .map((groupId) => ({
            label: "Move to " + groupTitle(project, groupId),
            run: () => {
              for (const entry of chosen) props.onMoveToGroup?.(entry.id, groupId);
              setSelectedIds([]);
              selectionAnchor.current = null;
            },
          })),
        ...(props.onDeleteMany
          ? [{
              label: `Delete ${chosen.length} sections`,
              danger: true,
              run: () => {
                props.onDeleteMany?.(chosen);
                setSelectedIds([]);
                selectionAnchor.current = null;
              },
            }]
          : []),
      ];
    };
    const entryRow = (e: Entry, i: number, drag: { rowProps: typeof fragmentDrag.rowProps }) => {
      const rowItems = rowItemsFor(e);
      // A picked range with nothing to offer never opens an empty menu: the clicked row's own
      // menu opens instead, and the picks give way so the highlight matches what it acts on.
      const multiItems = selectedMenuItems(e);
      const multi = multiItems.length > 0;
      const menuItems = () => {
        if (multi) return multiItems;
        if (selectedIds.includes(e.id) && selectedSections.length > 1) {
          setSelectedIds([]);
          selectionAnchor.current = null;
        }
        return rowItems();
      };
      const menuTarget = multi ? undefined : { kind: ms ? "section" as const : "fragment" as const, id: e.id };
      return (
              <div
                key={e.id}
                className={
                  "entry-row " +
                  (active === e.id && mode === "write" &&
                  (!props.openIds || props.openIds.has(e.id))
                    ? "selected"
                    : "")
                }
                data-open={props.openIds?.has(e.id) ? "" : undefined}
                {...drag.rowProps(i)}
                onPointerDown={onRow(
                  drag.rowProps(i).onPointerDown,
                  ".reorder, .spy-line",
                )}
              >
                <button
                  className="entry-main row"
                  data-row-id={e.id}
                  aria-selected={selectedIds.includes(e.id)}
                  style={selectedIds.includes(e.id) ? {
                    color: "var(--tint, var(--accent))",
                  } : undefined}
                  onMouseDown={(event) => {
                    // A pick leaves focus where it is, and no row moves.
                    if (ms && mode === "write" && event.shiftKey) event.preventDefault();
                  }}
                  onClick={(event) => clickEntry(event, e.id, entries.map((item) => item.id), ms)}
                  onDoubleClick={() => onRename(e)}
                  {...menuProps(
                    e.id,
                    e.title,
                    menuItems,
                    (event) =>
                      keyPick(event, e.id, entries.map((x) => x.id), ms)
                        ? undefined
                      : ms
                        ? chord(event, e.id, e.title, entries.map((x) => x.id), groupAll, onReorder)
                        : chord(
                            event,
                            e.id,
                            e.title,
                            fragmentEntries.map((x) => x.id),
                            allFragments.map((x) => x.id),
                            props.onReorderFragment,
                          ),
                    menuTarget,
                  )}
                >
                  <FileText size={16} />
                  <OverflowTip label={e.title} rowFocus><span>{e.title}</span></OverflowTip>
                </button>
                {/* The row buttons' own wrapper (kept as .reorder: its hover reveal and specs
                    predate the arrows' removal). HS9: "More" opens the row menu (Rename etc.); it is drawn
                    left of the split icon and comes before it in Tab order. */}
                <div className="reorder entry-trail row-trail cluster gap-0 flush-end">
                  <button
                    className="icon-button icon-grow entry-more slot"
                    aria-label={"More actions for " + e.title}
                    title="More actions"
                    onClick={(event) => {
                      const r = event.currentTarget.getBoundingClientRect();
                      setMenu({ x: r.left, y: r.bottom, rowId: e.id, label: `${e.title} actions`, items: menuItems(), target: menuTarget, viaKeyboard: event.detail === 0 });
                    }}
                  >
                    <MoreHorizontal size={16} />
                  </button>
                  {props.onOpenBeside && (
                    <button
                      className="open-beside slot"
                      aria-label={"Open " + e.title + " beside"}
                      title="Open beside"
                      disabled={onlyOpen(e.id)}
                      onClick={() =>
                        props.onOpenBeside?.({ kind: "entry", id: e.id })
                      }
                    >
                      <Columns2 size={16} />
                    </button>
                  )}
                </div>
              </div>
    );
    };
    return (
      <section
        className={
          "sidebar-group " +
          "list-view" +
          (collapsed[id] ? " is-collapsed" : "")
        }
        data-group={id}
        data-group-kind={ms ? "manuscript" : undefined}
        data-tint={customTint}
        data-open={open ? "" : undefined}
        key={id}
        {...dragGroup}
        style={customTint?.startsWith("#") ? { ...dragGroup.style, "--tint": tintPaint(customTint, document.documentElement.dataset.theme) } as CSSProperties : dragGroup.style}
        onPointerDown={
          dragGroup
            ? (e) => {
            // Only the heading lifts a group; its entries and buttons keep their own presses.
            if (
              e.target instanceof Element &&
              e.target.closest(".group-heading") &&
              !e.target.closest(".group-actions")
            )
              dragGroup.onPointerDown(e);
          }
            : undefined
        }
      >
        <div className="group-heading row gap-0">
          <button
            className={
              "group-title " + (titleSelected ? "selected" : "")
            }
            data-row-id={id}
            onClick={() => selectDestination(ms ? "manuscript" : id)}
            {...menuProps(
                  id,
                  labelOf(id),
                  () => [
                    ...(isTop(id) ? [
                    {
                      label: collapsed[id] ? "Expand" : "Collapse",
                      run: () => setCollapsed((c) => ({ ...c, [id]: !c[id] })),
                    },
                    ] : []),
                    ...moveItems(id, labelOf(id), reorderRows, reorderRows, reorder),
                    ...(isTop(id) ? [
                    ...(ms ? [{ label: "New section", run: () => onAdd("section", id) }] : []),
                    ...(props.onAddGroup ? [{ label: "Add header", run: props.onAddGroup }] : []),
                    ...(props.onRenameGroup ? [{ label: "Rename header", run: () => props.onRenameGroup?.(id) }] : []),
                    ...(props.onResetGroupName && !custom && project.groupTitles?.[id] !== undefined
                      ? [{ label: "Reset name", run: () => props.onResetGroupName?.(id) }]
                      : []),
                    ...(custom && props.onDeleteGroup
                      ? [{ label: "Delete header", danger: true, run: () => props.onDeleteGroup?.(id) }]
                      : []),
                    ...(props.headerColours && props.onHeaderColour
                      ? [headerColourRow(id, props.headerColours, props.onHeaderColour, project.groups?.find((g) => g.id === id)?.colour, openCustomColour)]
                      : []),
                    ] : []),
                  ],
                  (e) => chord(e, id, labelOf(id), reorderRows, reorderRows, reorder),
                )}
          >
            {ms && <FileText size={16} />}
            {id === "fragments" && <Layers size={16} />}
            {id === "research" && <BookMarked size={16} />}
            {id === "read" && <BookOpen size={16} />}
            {id === "comments" && <MessageSquare size={16} />}
            {id === "history" && <History size={16} />}
            <span className="group-label">{labelOf(id)}</span>
          </button>
          {isTop(id) && (
            <div className="row-trail">
            <div className="cluster gap-0 flush-end">
            <div className="group-actions cluster gap-0">
            {collection && (
              <>
                <button
                  className="group-add slot"
                  aria-label={
                    "New " +
                    (custom
                      ? "section in " + labelOf(id)
                      : id === "manuscript"
                      ? "section"
                      : id === "fragments"
                        ? "fragment"
                        : id === "comments"
                          ? "comment"
                          : id === "history"
                            ? "snapshot"
                            : "research note")
                  }
                  onClick={() => {
                    if (ms) onAdd("section", id);
                    else if (id === "fragments") onAdd("fragment");
                    else if (props.onCollectionAdd) props.onCollectionAdd(id);
                    else selectDestination(id);
                  }}
                >
                  <Plus size={16} />
                </button>
              </>
            )}
          </div>
            <button
              className="group-chevron slot"
              aria-label={(collapsed[id] ? "Show " : "Hide ") + labelOf(id)}
              aria-expanded={!collapsed[id]}
              data-collapsed={collapsed[id] ? "true" : undefined}
              onClick={() => setCollapsed((c) => ({ ...c, [id]: !c[id] }))}
            >
              <ChevronDown size={14} />
            </button>
            </div>
            </div>
          )}
        </div>
        {collection && !collapsed[id] && (
          <div className="entry-list">
            {id === "research" ? (
              <>
                {bibliographyRow &&
                  shownItem(bibliographyRow) &&
                  collectionRow(id, bibliographyRow)}
                <div className="entry-sublist" data-list="sources">
                  {shownSources.map((unit, i) => {
                    const drag = sourceDrag.rowProps(i);
                    return (
                      <div
                        className="entry-unit"
                        key={unit.id}
                        {...drag}
                        onPointerDown={onRow(drag.onPointerDown, ".collection-open-beside, .spy-line")}
                      >
                        {unit.rows.map((row) =>
                          collectionRow(
                            id,
                            row,
                            row.id === unit.id
                              ? (e) =>
                                  chord(
                                    e,
                                    row.id,
                                    row.title,
                                    shownSources.map((u) => u.id),
                                    allSourceIds,
                                    props.onReorderResearch &&
                                      ((x, to) => props.onReorderResearch?.("sources", x, to)),
                                  )
                              : undefined,
                            undefined,
                            // A PDF row's Move items move its source (the unit), like a drag.
                            () =>
                              moveItems(
                                unit.id,
                                unit.rows[0].title,
                                shownSources.map((u) => u.id),
                                allSourceIds,
                                props.onReorderResearch &&
                                  ((x, to) => props.onReorderResearch?.("sources", x, to)),
                                row.id,
                              ),
                          ),
                        )}
                      </div>
                    );
                  })}
                </div>
                {shownLoose.length > 0 && (
                  <div className="entry-sublist" data-list="pdfs">
                    {shownLoose.map((row) => collectionRow(id, row))}
                  </div>
                )}
                <div className="entry-sublist" data-list="notes">
                  {shownNotes.map((note, i) =>
                    collectionRow(
                      id,
                      note,
                      (e) =>
                        chord(
                          e,
                          note.id,
                          note.title,
                          shownNotes.map((n) => n.id),
                          allNoteIds,
                          props.onReorderResearch &&
                            ((x, to) => props.onReorderResearch?.("notes", x, to)),
                        ),
                      noteDrag.rowProps(i),
                      () =>
                        moveItems(
                          note.id,
                          note.title,
                          shownNotes.map((n) => n.id),
                          allNoteIds,
                          props.onReorderResearch &&
                            ((x, to) => props.onReorderResearch?.("notes", x, to)),
                        ),
                    ),
                  )}
                </div>
              </>
            ) : (
              (props.collectionItems?.[id] ?? [])
                .filter(shownItem)
                .map((item) => collectionRow(id, item))
            )}
            {ms ? (
              <DragScope
                key={"drag:" + id}
                items={entries}
                onReorder={(from, to) => {
                  const visibleIds = entries.map((entry) => entry.id);
                  const selected = selectedSections.map((entry) => entry.id);
                  if (selected.length < 2 || !selected.includes(visibleIds[from])) {
                    onReorder(visibleIds[from], groupAll.indexOf(visibleIds[to]));
                    return;
                  }
                  const crossHeader = selectedSections.filter((entry) => groupOf(project, entry) !== id);
                  const before = [...groupAll, ...crossHeader.map((entry) => entry.id)];
                  const next = reorderSelection(before, selected, visibleIds, from, to);
                  for (const entry of crossHeader) props.onMoveToGroup?.(entry.id, id);
                  next.forEach((entryId, index) => {
                    if (before[index] !== entryId) onReorder(entryId, index);
                  });
                }}
              >
                {(drag) => entries.map((e, i) => entryRow(e, i, drag))}
              </DragScope>
            ) : (
              entries.map((e, i) => entryRow(e, i, fragmentDrag))
            )}
            {railItems.length > 0 && <SpyRail items={railItems} label={labelOf(id)} />}
          </div>
        )}
      </section>
    );
  };
  return (
    <div
      ref={shell}
      className={
        "sidebar-shell " +
        (docked ? "is-pinned" : "is-overlay") +
        (props.tucked ? " is-tucked" : "") +
        (isFloating ? " is-floating" : "") +
        (expanded ? " is-revealed" : "")
      }
      style={
        {
          "--sidebar-width": prefs.width + "px",
          "--float-width": floatWidth + "px",
        } as React.CSSProperties
      }
      onMouseLeave={(event) => {
        const active = document.activeElement;
        // A mouse click can leave focus on a row. Only keyboard use or editing needs it kept in view.
        if (!docked && !isFloating && (menu || event.buttons)) return;
        if (active && aside.current?.contains(active) && (docked || isFloating || active.matches(":focus-visible, input, textarea"))) return;
        setRevealed(false);
      }}
    >
      {!docked && (
        <button
          className="sidebar-edge"
          aria-label="Show sidebar"
          aria-expanded={expanded}
          onMouseEnter={() => hoverReveal && reveal()}
          onClick={() => reveal(true)}
        />
      )}
      <aside
        ref={aside}
        className="sidebar"
        aria-label="Project sidebar"
        inert={!expanded}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            if (selectedIds.length) {
              e.preventDefault();
              setSelectedIds([]);
              selectionAnchor.current = null;
            } else if (!docked) {
              setRevealed(false);
              (
                e.currentTarget.parentElement?.querySelector(
                  ".sidebar-edge",
                ) as HTMLButtonElement
              )?.focus();
            }
          }
        }}
      >
        <div className="sidebar-title-row bar">
          {editingTitle ? (
            <input
              className="project-switch project-title-input"
              aria-label="Project title"
              autoFocus
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onFocus={(e) => e.currentTarget.select()}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  suppressTitleBlur.current = true;
                  commitTitle();
                  setTitleRefocus(true);
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  suppressTitleBlur.current = true;
                  setEditingTitle(false);
                  setTitleRefocus(true);
                }
              }}
              onBlur={() => {
                if (!suppressTitleBlur.current) commitTitle();
                suppressTitleBlur.current = false;
              }}
            />
          ) : (
            <button
              ref={titleButtonRef}
              className="project-switch"
              title="Rename project"
              onClick={() => {
                suppressTitleBlur.current = false;
                setTitleDraft(project.title);
                setEditingTitle(true);
              }}
            >
              <span>{project.title}</span>
            </button>
          )}
          <span className="cluster gap-0 flush-end">
            <button
              className="sidebar-pin slot"
              aria-label={docked ? "Unpin sidebar" : "Pin sidebar"}
              aria-pressed={docked}
              onClick={() => (props.tucked ? bringBack() : setPrefs((p) => ({ ...p, pinned: !p.pinned })))}
            >
              {docked ? <PinOff size={16} /> : <Pin size={16} />}
            </button>
          </span>
        </div>
        <div className="search bar gap-1">
          <Search size={16} />
          <input
            aria-label="Search project"
            placeholder="Find in project"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            onFocus={(e) => {
              if (e.relatedTarget instanceof HTMLElement) searchReturnTo.current = e.relatedTarget;
            }}
            onKeyDown={(e) => {
              // Escape empties a typed query and stays in the field. On an empty
              // field with the sidebar pinned and nothing picked it gives focus back
              // to where it was (the writing by default); otherwise it falls through
              // to the sidebar's own Escape handling.
              if (e.key === "Escape" && query) {
                e.stopPropagation();
                onQuery("");
              } else if (e.key === "Escape" && docked && !selectedIds.length) {
                e.stopPropagation();
                const back = searchReturnTo.current;
                focusByKey(
                  back && back.isConnected && !aside.current?.contains(back)
                    ? back
                    : document.querySelector<HTMLElement>(".ProseMirror"),
                );
              }
            }}
          />
          <span className="search-end flush-end">
            <button
              type="button"
              className="icon-button search-clear slot"
              aria-label="Clear search"
              data-shown={query ? "1" : undefined}
              tabIndex={query ? 0 : -1}
              onClick={(e) => {
                onQuery("");
                e.currentTarget
                  .closest(".search")
                  ?.querySelector("input")
                  ?.focus();
              }}
            >
              <X size={16} />
            </button>
          </span>
        </div>
        <div className="stack gap-4 sidebar-body">
        {(findHits.length > 0 || footnoteHits.length > 0) && (
          <div className="stack gap-0 find-hits" aria-label="Find in project results" ref={scrollFadeRef}>
            <button
              type="button"
              className="find-hit row"
              onClick={() => window.dispatchEvent(new CustomEvent(REPLACE_IN_PROJECT_EVENT, { detail: { query } }))}
            >
              <span className="row-label">{replaceLabel}</span>
            </button>
            {findHits.map((hit) => {
              const title = project.entries.find((e) => e.id === hit.entryId)?.title || "Untitled";
              return (
                <div key={hit.entryId} className="stack gap-0">
                  <button
                    type="button"
                    className="find-hit row"
                    aria-label={`${title} -- ${hit.count} ${hit.count === 1 ? "match" : "matches"}`}
                    onClick={() => {
                      requestFind(hit.entryId, query);
                      onSelect(hit.entryId);
                    }}
                  >
                    <span className="row-label">{title}</span>
                    <span className="row-trail">{hit.count}</span>
                  </button>
                  <span className="row">
                    <span className="row-label find-hit-snippet">{markHits(hit.snippets[0])}</span>
                  </span>
                </div>
              );
            })}
            {footnoteHits.map((hit) => {
              const title = project.entries.find((e) => e.id === hit.entryId)?.title || "Untitled";
              return (
                <div key={hit.footnoteId} className="stack gap-0">
                  <button
                    type="button"
                    className="find-hit row"
                    aria-label={`${title} footnote -- ${hit.count} ${hit.count === 1 ? "match" : "matches"}`}
                    onClick={() => {
                      if (props.onGoToFootnote) props.onGoToFootnote(hit.footnoteId);
                      else onSelect(hit.entryId);
                    }}
                  >
                    <span className="row-label">Footnote in {title}</span>
                    <span className="row-trail">{hit.count}</span>
                  </button>
                  <span className="row">
                    <span className="row-label find-hit-snippet">{markHits(hit.snippet)}</span>
                  </span>
                </div>
              );
            })}
          </div>
        )}
        <div
          className="sidebar-groups"
          ref={groupsContainer}
          {...sectionKeys}
          onContextMenu={(e) => {
            // Empty space below and between the sections (HS9): Add header.
            if (!props.onAddGroup || (e.target instanceof Element && e.target.closest(".sidebar-group, button")))
              return;
            e.preventDefault();
            setMenu({
              x: e.clientX,
              y: e.clientY,
              rowId: "",
              label: "Sidebar actions",
              items: [{ label: "Add header", run: props.onAddGroup }],
              viaKeyboard: false,
            });
          }}
        >
          {order
            .filter(isTop)
            .map((id) => group(id, order.indexOf(id)))}
          {props.onAddGroup && (
            <button className="entry-main row add-top-section" type="button" onClick={props.onAddGroup}>
              <Plus size={16} />
              <span>Add header</span>
            </button>
          )}
        </div>
        </div>
        <nav
          className="sidebar-bottom-groups"
          ref={bottomGroupsContainer}
          {...bottomKeys}
          aria-label="Project features"
        >
          {bottomOrder.map((id, index) => group(id, index))}
        </nav>
        {menu && (
          <ContextMenu
            key={menu.rowId + ":" + menu.x + ":" + menu.y}
            x={menu.x}
            y={menu.y}
            label={menu.label}
            items={menu.items}
            target={menu.target}
            viaKeyboard={menu.viaKeyboard}
            onClose={closeMenu}
          />
        )}
        <ColourInput ref={customInput} className="visually-hidden" aria-label="Choose custom colour" tabIndex={-1} defaultValue="#000000" />
        <div className="visually-hidden" role="status" aria-live="polite">
          {announcement}
        </div>
        <div
          className="sidebar-resize"
          role="separator"
          aria-label="Sidebar width"
          aria-orientation="vertical"
          aria-valuemin={190}
          aria-valuemax={520}
          aria-valuenow={prefs.width}
          tabIndex={0}
          onPointerDown={startResize}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
              e.preventDefault();
              setPrefs((p) => ({
                ...p,
                width: Math.max(
                  190,
                  Math.min(520, p.width + (e.key === "ArrowRight" ? 20 : -20)),
                ),
              }));
            }
          }}
        />
      </aside>
    </div>
  );
}

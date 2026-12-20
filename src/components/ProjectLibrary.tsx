import { FilePicker } from "./controls/FilePicker";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, FolderPlus, Search, Settings } from "lucide-react";
import type { Summary } from "../model";
import type { DamagedJournal } from "../save-queue";
import { desktop } from "../storage";
import { baseName, dropProblem, readDroppedPath } from "../import/dropImport";
import { DropTarget, type DropItem } from "./DropTarget";
import { Popover, PopoverItem } from "./Popover";
import { play } from "../motion";
import { getAction, runAction } from "../actions/registry";
import Notice from "./Notice";
import { OverflowTip } from "./OverflowTip";
import { useOptionalAppContext } from "../actions/context";
import {
  LIBRARY_SORTS,
  liveView,
  readLibraryPreferences,
  writeLibraryPreferences,
  type LibraryColumn,
  type LibraryPreferences,
} from "../libraryPreferences";
import { ContextMenu, type ContextMenuItem } from "./ContextMenu";
import { prune as pruneSelection, range as selectionRange, toggle as toggleSelection } from "../organization/selection";
import { projectSelectionLabels } from "../actions/defs/projectSelection";
import { focusByKey } from "./focusByKey";
import {
  ROOT,
  addFolder,
  emptyLibrary,
  containerOf,
  deleteFolder,
  fileProject,
  moveFolder,
  itemKey,
  parseKey,
  PIN_LIMIT,
  togglePin,
  placeBeside,
  renameFolder,
  savedItems,
  setFolderCollapsed,
  setFolderColour,
  type ItemKey,
  type LibraryFolder,
  type LibraryState,
} from "../library/folders";
import { buildOutline, siblings, type OutlineRow } from "../library/outline";
// Outline.tsx sits beside outline.ts; on a case-insensitive disk "../library/Outline" would
// resolve to outline.ts, so the component is imported with its extension.
import { Outline, type OutlineRowWiring } from "../library/Outline.tsx";
import { SortMenu } from "../library/SortMenu";
import { columnMenuItems, toggleColumn } from "../library/columnMenu";
import { moveColumn } from "../library/columnOrder";
import { addProperty, removeProperty, setValue, type PropertyDef } from "../library/properties";
import { PropertyEditor } from "../library/PropertyEditor";
import { SearchResults, useTextSearch } from "../library/SearchResults";
import { Peek } from "../library/Peek";
import { listTrash } from "../native/trash";
import { requestFind } from "../editor/find";
import { dropPins, stalePins } from "../library/pins";
import { useLibrary } from "../library/useLibrary";
import { useLibraryDrag, type DragRowInfo } from "../library/useLibraryDrag";
import type { Drop } from "../library/outlineDrag";
import { keyboardMove } from "./dragReorder";
import { folderDestinations, folderPath } from "../library/LibraryFolders";
import { LogoMark } from "./LogoMark";
import "./library.css";

const isPropertySort = (sort: LibraryPreferences["sort"]): sort is `prop:${string}` => sort.startsWith("prop:");

export function ProjectLibrary({
  projects,
  listed,
  onCreate,
  onOpen,
  onDelete,
  onTrashMany,
  onImport,
  onImportWriting,
  damagedJournals,
  onExportJournal,
  onDiscardJournal,
  damagedFolders,
  path,
  onSetAside,
  templates,
  dropEnabled,
  onDropError,
  onOpenSettings,
  colours,
}: {
  projects: Summary[];
  /** True after the first successful project listing; until then no project pin counts as stale. */
  listed: boolean;
  templates?: { id: string; name: string }[];
  /** `folderId`: file the new project in that folder (FB4 "New project here"). */
  onCreate: (templateId?: string, folderId?: string) => void;
  /** The folder colour swatches; passed only in the Color palette. */
  colours?: { id: string; label: string; colour: string }[];
  onOpen: (id: string) => void;
  onDelete: (project: Summary) => void;
  /** MY58: several projects to the Trash with one notice and one Undo. Without it the selection
   *  menu does not offer the Trash row. */
  onTrashMany?: (projects: Summary[]) => void;
  onImport: (file: File) => void;
  onImportWriting: (file: File) => void;
  damagedJournals: DamagedJournal[];
  onExportJournal: (d: DamagedJournal) => void;
  onDiscardJournal: (d: DamagedJournal) => void;
  damagedFolders: string[];
  path: string;
  onSetAside: (id: string) => void;
  dropEnabled: boolean;
  onDropError: (message: string) => void;
  /** The Settings popover is App's; this opens it. */
  onOpenSettings?: () => void;
}) {
  const appContext = useOptionalAppContext();
  const [prefs, setPrefs] = useState<LibraryPreferences>(() =>
    readLibraryPreferences(window.localStorage),
  );
  const { reverse, fallbackSort, foldersFirst } = prefs;
  const changePrefs = (change: Partial<LibraryPreferences>) => {
    const next = { ...prefs, ...change };
    // Choosing Custom remembers the sort the owner came from; that is what Custom shows
    // until the first hand-made order exists.
    if (change.sort === "custom")
      next.fallbackSort = prefs.sort === "custom" || isPropertySort(prefs.sort) ? prefs.fallbackSort : prefs.sort;
    setPrefs(next);
    writeLibraryPreferences(window.localStorage, next);
  };
  const [creating, setCreating] = useState(false);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const [trashCount, setTrashCount] = useState<number | null>(null);
  const [peek, setPeek] = useState<{ projectId: string; anchor: DOMRect } | null>(null);
  const createButton = useRef<HTMLButtonElement>(null);
  const createPanel = useRef<HTMLDivElement>(null);
  const writingInput = useRef<HTMLInputElement>(null);
  const openDropPicker = useRef<(() => void) | null>(null);
  const projectInput = useRef<HTMLInputElement>(null);
  const createFade = useRef<Animation | null>(null);
  const searchButton = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const templateChoices: [string, string][] = templates?.map((t) => [t.id, t.name]) ?? [
    ["blank", "Blank"],
    ["chicago", "Chicago"],
    ["apa", "APA 7 student paper"],
    ["screenplay", "Screenplay"],
  ];
  const needle = query.trim().toLocaleLowerCase();
  const textSearch = useTextSearch(query);

  useEffect(() => {
    let current = true;
    const refresh = () => {
      void listTrash().then((items) => {
        if (current) setTrashCount(items.length);
      }).catch(() => {
        if (current) setTrashCount(null);
      });
    };
    refresh();
    window.addEventListener("personal-word:trash-changed", refresh);
    return () => {
      current = false;
      window.removeEventListener("personal-word:trash-changed", refresh);
    };
  }, [projects]);

  // Folders (FB4). Until the library has been read, and for good if the read failed, every
  // project shows at the top level and nothing about folders can be changed.
  const { state: lib, update, ready } = useLibrary(onDropError);
  const properties = lib.properties ?? [];
  // What the page draws: a column, filter or sort for a property that is gone (or not read yet) is
  // ignored here, never removed from the saved preferences.
  const view = liveView(prefs, properties.map((p) => p.id), ready);
  const { sort, columns } = view;
  const activeFilters = Object.fromEntries(Object.entries(view.filters).filter(([, value]) => value.trim()));
  const hasColumnFilter = Object.keys(activeFilters).length > 0;
  const clearFilters = () => changePrefs({ filters: {} });
  const clearFiltersLabel = getAction("library.clearFilters")?.label ?? "Clear all filters";
  useEffect(() => {
    // The palette's "Clear all filters" (src/actions/defs/library.ts) reaches the page this way.
    const clear = () => setPrefs((now) => {
      const next = { ...now, filters: {} };
      writeLibraryPreferences(window.localStorage, next);
      return next;
    });
    window.addEventListener("pw:library-clear-filters", clear);
    return () => window.removeEventListener("pw:library-clear-filters", clear);
  }, []);
  const tree = useRef<HTMLDivElement>(null);
  const newFolderButton = useRef<HTMLButtonElement>(null);
  /** The folder whose name field is showing; `fresh` = just made (Escape removes it). */
  const [editing, setEditing] = useState<{ id: string; fresh: boolean } | null>(null);
  const [propertyEditor, setPropertyEditor] = useState<{
    mode: "add" | "edit" | "choices" | "filter";
    property?: PropertyDef;
    column?: "name" | LibraryColumn;
    label?: string;
  } | null>(null);
  const [undoNotice, setUndoNotice] = useState<{ text: string; run: () => void } | null>(null);
  type Point = { x: number; y: number; viaKeyboard: boolean };
  const [menu, setMenu] = useState<
    (Point & { key: number; label: string; items: ContextMenuItem[]; focus: string; target?: { kind: "project"; id: string } }) | null
  >(null);
  // MY58: the selected rows (item keys) and the row a Shift-click counts from.
  const [picked, setPicked] = useState<string[]>([]);
  const pickAnchor = useRef<string | null>(null);
  // Escape clears the picks. It listens on the document: macOS WebKit leaves focus on the page body
  // after a click (FP44), so a handler on <main> never heard it. Focus elsewhere, a key already
  // handled, an open menu or an open dialog leave the picks alone.
  const libraryRoot = useRef<HTMLElement>(null);
  const hasPicks = picked.length > 0;
  useEffect(() => {
    if (!hasPicks || menu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector('[role="dialog"]')) return;
      const at = document.activeElement;
      if (at && at !== document.body && !libraryRoot.current?.contains(at)) return;
      setPicked([]);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [hasPicks, menu]);
  const menuSeq = useRef(0);
  const menuFocus = useRef<string | null>(null);
  menuFocus.current = menu?.focus ?? null;
  const closeMenu = useCallback((restore: boolean) => {
    const selector = menuFocus.current;
    setMenu(null);
    if (restore && selector) focusByKey(tree.current?.querySelector<HTMLElement>(selector), { preventScroll: true });
  }, []);
  const openMenu = (at: Point, label: string, focus: string, items: ContextMenuItem[], target?: { kind: "project"; id: string }) =>
    setMenu({ ...at, key: ++menuSeq.current, label, focus, items, target });
  /** Right-click, Shift+F10 and the ContextMenu key; a keyboard open sits below the target.
   *  Option+Up / Option+Down run `step` (FB5 keyboard reorder). */
  const menuHandlers = (open: (at: Point) => void, step: (dir: -1 | 1) => void) => ({
    onContextMenu: (e: React.MouseEvent<HTMLElement>) => {
      e.preventDefault();
      open({ x: e.clientX, y: e.clientY, viaKeyboard: false });
    },
    onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
      if (e.target instanceof HTMLInputElement) return;
      // Shift+Space selects or deselects the focused row (MY58, the keyboard way to select).
      if (e.key === " " && e.shiftKey && !e.repeat && e.target instanceof HTMLElement && e.target.closest(".outline-open, .folder-chevron")) {
        e.preventDefault();
        e.stopPropagation();
        const key = e.currentTarget.dataset.key as ItemKey | undefined;
        if (key) selectItem(key);
        return;
      }
      if (e.key === " " && !e.repeat && e.target instanceof HTMLElement && e.target.closest(".outline-open")) {
        e.preventDefault();
        e.stopPropagation();
        const row = e.currentTarget.closest<HTMLElement>("[data-project-id]");
        const projectId = row?.dataset.projectId;
        if (projectId) setPeek({ projectId, anchor: e.target.closest(".outline-open")!.getBoundingClientRect() });
        return;
      }
      const dir = keyboardMove(e);
      if (dir) {
        e.preventDefault();
        step(dir);
      } else if ((e.shiftKey && e.key === "F10") || e.key === "ContextMenu") {
        e.preventDefault();
        const r = (e.target as HTMLElement).getBoundingClientRect();
        open({ x: r.left, y: r.bottom, viaKeyboard: true });
      }
    },
  });
  const projectFocus = (id: string) => `[data-project-id="${CSS.escape(id)}"] .row-label`;
  const folderFocus = (id: string) => `[data-folder-id="${CSS.escape(id)}"] .folder-chevron`;
  const focusLater = (selector: string, fallback?: HTMLElement | null) =>
    requestAnimationFrame(() =>
      (tree.current?.querySelector<HTMLElement>(selector) ?? fallback)?.focus(),
    );
  /** "Move to folder…": replaces the open menu, at the same point, with the destinations. */
  const moveMenu = (
    at: Point,
    label: string,
    focus: string,
    current: string | null | undefined,
    moving: string | undefined,
    move: (to: string | null) => void,
  ) =>
    openMenu(
      at,
      label,
      focus,
      folderDestinations(lib, moving).map((d) => ({
        label: d.label,
        disabled: d.id === current,
        run: () => move(d.id),
      })),
    );
  const startFolder = (parent: string | null) => {
    if (!ready) return;
    if (query) {
      setQuery("");
      setSearching(false);
    }
    let id = "";
    update((s) => {
      const opened = parent && s.folders.find((f) => f.id === parent)?.collapsed
        ? setFolderCollapsed(s, parent, false)
        : s;
      const added = addFolder(opened, "New folder", parent);
      id = added.id;
      return added.state;
    });
    if (id) setEditing({ id, fresh: true });
  };
  const finishEditing = (id: string, fresh: boolean, name: string | null, viaKey: boolean) => {
    setEditing(null);
    if (name !== null) update((s) => renameFolder(s, id, name));
    else if (fresh) update((s) => deleteFolder(s, id));
    if (!viaKey) return;
    if (name === null && fresh) newFolderButton.current?.focus();
    else focusLater(folderFocus(id));
  };
  // Custom order (OB5, Decision 4). Every hand reorder -- menu, Option+arrows or a drag, under any
  // sort -- moves just that row inside its container's saved order (or, with none, the order on
  // screen) and switches the sort to Custom (changePrefs records the sort it came from). Off while
  // searching (a filtered list is never saved as an order) and until the library has loaded.
  const canReorder = ready && !needle && !hasColumnFilter;
  const toCustom = () => {
    if (sort !== "custom") changePrefs({ sort: "custom" });
  };
  const [announcement, setAnnouncement] = useState("");
  const announceFrame = useRef(0);
  // Clear, then write on the next frame, so the same text twice is read again (as the sidebar does).
  const announce = (text: string) => {
    cancelAnimationFrame(announceFrame.current);
    setAnnouncement("");
    announceFrame.current = requestAnimationFrame(() => setAnnouncement(text));
  };
  useEffect(() => () => cancelAnimationFrame(announceFrame.current), []);
  // A project that was in the listing and is gone (not damaged) was deleted: its pin goes with it.
  // Not "missing from the listing" alone: that list is empty until the first load.
  const seen = useRef<string[]>([]);
  useEffect(() => {
    const gone = seen.current.filter((id) => !projects.some((p) => p.id === id) && !damagedFolders.includes(id));
    seen.current = projects.map((p) => p.id);
    if (ready && listed && gone.length) update((s) => dropPins(s, gone.map((id) => itemKey("project", id))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projects, ready, listed, damagedFolders]);
  // What the pin menu's click needs, read at click time (a menu opened earlier keeps its old items).
  const live = useRef({ ids: [] as string[], damaged: [] as string[], listed });
  live.current = { ids: projects.map((p) => p.id), damaged: damagedFolders, listed };
  // A listing that came back empty proves nothing about which projects exist (a slow or partial read
  // looks the same), so project pins are only judged stale against a non-empty, successful listing.
  const knowsProjects = (now: { ids: string[]; listed: boolean }) => now.listed && now.ids.length > 0;
  // The page (OB1 model): one flat list of rows with depths. Search is a flat list of matches in
  // the active sort (Custom shows its fallback sort), with no folders and no pinned rows.
  const outline = buildOutline({ projects, lib, sort, fallbackSort, reverse, foldersFirst, filters: view.filters, dateStyle: prefs.dateStyle });
  const matches = needle
    ? buildOutline({
        projects: projects.filter((p) => p.title.toLocaleLowerCase().includes(needle)),
        // Flat, so a project in a collapsed folder is found; the owner's columns still sort and filter.
        lib: { ...emptyLibrary, properties: lib.properties, values: lib.values },
        sort: sort === "custom" ? fallbackSort : sort,
        fallbackSort,
        reverse,
        foldersFirst,
        filters: view.filters,
        dateStyle: prefs.dateStyle,
      }).rows.map((row): OutlineRow => {
        const at = containerOf(lib, row.id);
        return { ...row, container: at, path: at === ROOT ? undefined : folderPath(lib, at) };
      })
    : [];
  // Hand reorder (OB5). "Shown" is a container's order as the page draws it in the current sort,
  // with every folder open (so a collapsed folder has its would-be order) and without the rows
  // lifted into the pinned band (they are not on screen in their container).
  const opened = (s: LibraryState): LibraryState => ({
    ...s,
    folders: s.folders.map((f) => (f.collapsed ? { ...f, collapsed: false } : f)),
  });
  const layout = (s: LibraryState, asCustom = false) => {
    const o = buildOutline({
      projects,
      lib: opened(s),
      sort: asCustom ? "custom" : sort,
      // As toCustom/changePrefs: Custom falls back to the sort it came from.
      fallbackSort: asCustom && sort !== "custom" && !isPropertySort(sort) ? sort : fallbackSort,
      reverse,
      foldersFirst,
    });
    return [...o.pinned.filter((r) => r.depth > 0), ...o.rows];
  };
  const shownIn = (container: string, s = lib, asCustom = false) => siblings(layout(s, asCustom), container);
  const containerOfKey = (key: ItemKey) => {
    const { kind, id } = parseKey(key);
    return kind === "project" ? containerOf(lib, id) : (lib.folders.find((f) => f.id === id)?.parent ?? ROOT);
  };
  /** The neighbour a step of `dir` would pass, or null at the end of the container or, under
   *  Folders on top, where a project would pass a folder (or a folder a project). */
  const stepTarget = (key: ItemKey, dir: -1 | 1, shown: ItemKey[]): ItemKey | null => {
    const at = shown.indexOf(key);
    const next = at < 0 ? undefined : shown[at + dir];
    if (!next) return null;
    return foldersFirst && next[0] !== key[0] ? null : next;
  };
  /** Move up (-1) / down (1) past the neighbouring on-screen sibling; focus stays on the row. */
  const stepItem = (key: ItemKey, name: string, dir: -1 | 1, focus: string) => {
    if (!canReorder) return;
    const container = containerOfKey(key);
    const shown = shownIn(container);
    // Rows in the pinned band are not in their container's on-screen order: no step.
    if (!shown.includes(key)) return;
    const next = stepTarget(key, dir, shown);
    if (!next) {
      // Under Folders on top a step also stops where a folder would pass a project (or the reverse):
      // say which kind of row it is the end of, since rows of the other kind follow or precede it.
      const beyond = shown[shown.indexOf(key) + dir];
      const kind = beyond && foldersFirst && beyond[0] !== key[0] ? (key[0] === "f" ? " folder" : " project") : "";
      announce(`${name} is already ${kind ? "the " : ""}${dir < 0 ? "first" : "last"}${kind}`);
      return;
    }
    const side = dir < 0 ? "before" : "after";
    const result = placeBeside(lib, container, shown, key, next, side);
    update((s) => placeBeside(s, container, shown, key, next, side));
    toCustom();
    focusLater(focus);
    // The place it lands in the saved order, which the page shows now that the sort is Custom.
    const after = shownIn(container, result, true);
    announce(`Moved ${name} to position ${after.indexOf(key) + 1} of ${after.length}`);
  };
  const stepProject = (p: Summary, dir: -1 | 1) => stepItem(itemKey("project", p.id), p.title, dir, projectFocus(p.id));
  const stepFolder = (f: LibraryFolder, dir: -1 | 1) => stepItem(itemKey("folder", f.id), f.name, dir, folderFocus(f.id));
  /** Move up / Move down, disabled at the ends, where Folders on top stops it, in the pinned band
   *  and whenever reordering is off. */
  const stepItems = (key: ItemKey, step: (dir: -1 | 1) => void): ContextMenuItem[] => {
    const shown = canReorder ? shownIn(containerOfKey(key)) : [];
    return ([-1, 1] as const).map((dir) => ({
      label: dir < 0 ? "Move up" : "Move down",
      disabled: !canReorder || !stepTarget(key, dir, shown),
      run: () => step(dir),
    }));
  };
  /** A drag released on a target (useLibraryDrag). `sources` is the dragged row, or the whole
   *  selection in drawn order (MY58): each moves in turn, the first where the drop says and every
   *  later one right after the one before it, so the block keeps its order. Rows changing container
   *  are filed or moved and placed in one write. A drop where nothing changes writes nothing (the
   *  sort stays). */
  const applyDrop = (sources: ItemKey[], drop: Drop) => {
    if (!canReorder) return;
    const target = drop.kind === "end" ? ROOT : drop.kind === "into" ? drop.folder : drop.container;
    // `custom`: the rows after the first are placed in the order they will show once the sort is
    // Custom (the first row sees the order on screen, as a single drag always did).
    const place = (s: LibraryState, source: ItemKey, at: Drop, custom: boolean): LibraryState => {
      const { kind, id } = parseKey(source);
      const from = kind === "project" ? containerOf(s, id) : (s.folders.find((f) => f.id === id)?.parent ?? ROOT);
      const here = at.kind === "end" ? ROOT : at.kind === "into" ? at.folder : at.container;
      const shown = shownIn(here, s, custom);
      const rest = shown.filter((k) => k !== source);
      const side = at.kind === "after" || at.kind === "end" ? "after" : "before";
      // Same place on screen: before its own next sibling, after its previous one, into its folder
      // when it is already first there, end when it is already last at the top level.
      if (here === from) {
        const beside = at.kind === "into" ? (rest[0] ?? null) : at.kind === "end" ? null : at.key;
        const position = beside === null ? rest.length : rest.indexOf(beside) + (side === "after" ? 1 : 0);
        if (shown.indexOf(source) === position) return s;
      }
      // Into: first in the folder's saved order, so before the head of the list placeBeside saves
      // (rows not yet saved come first, then the saved ones). End: last at the top level.
      const saved = savedItems(s, here) ?? [];
      const head = [...rest.filter((k) => !saved.includes(k)), ...saved.filter((k) => rest.includes(k))][0];
      const neighbour = at.kind === "into" ? (head ?? null) : at.kind === "end" ? null : at.key;
      const parent = here === ROOT ? null : here;
      // moveFolder refuses a folder into its own subtree (the drop rules never offer one).
      if (kind === "folder" && here !== from && moveFolder(s, id, parent) === s) return s;
      const moved = here === from ? s : kind === "project" ? fileProject(s, id, parent) : moveFolder(s, id, parent);
      return placeBeside(moved, here, shown, source, neighbour, side);
    };
    const plan = (s: LibraryState): LibraryState => {
      let at: Drop = drop;
      return sources.reduce((state, source, i) => {
        const next = place(state, source, at, i > 0);
        at = { kind: "after", key: source, container: target };
        return next;
      }, s);
    };
    if (plan(lib) === lib) return;
    update(plan);
    toCustom();
  };
  // What the drag needs from the model about each drawn row (OB5a RowRect less its box).
  const all = needle ? [] : [...outline.pinned, ...outline.rows];
  // A selected row that is no longer on screen (collapsed, filtered, searched) leaves the selection.
  const shownKeys = all.map((row) => row.key);
  useEffect(() => {
    setPicked((now) => pruneSelection(now, shownKeys) as string[]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownKeys.join("|")]);
  const dragInfo = new Map<ItemKey, DragRowInfo>();
  all.forEach((row, i) => {
    const ancestors: string[] = [];
    for (let at = row.container; at !== ROOT; ) {
      if (ancestors.includes(at)) break;
      ancestors.unshift(at);
      at = lib.folders.find((f) => f.id === at)?.parent ?? ROOT;
    }
    dragInfo.set(row.key, {
      key: row.key,
      kind: row.kind,
      container: row.container,
      depth: row.depth,
      expandedWithRows: row.kind === "folder" && all[i + 1]?.container === row.id,
      // The band's own rows: lifted, so depth 0 inside `pinned` (their children are deeper).
      pinnedTop: i < outline.pinned.length && row.depth === 0,
      ancestors,
    });
  });
  const { drag, onPointerDown: startDrag } = useLibraryDrag({
    tree,
    enabled: canReorder,
    info: (key) => dragInfo.get(key),
    foldersFirst,
    selected: picked as ItemKey[],
    onDrop: applyDrop,
  });
  const lastKey = all[all.length - 1]?.key;
  /** The drag state a row draws (outline.css): lifted, the drop line, "into", the end line. */
  const dragAttrs = (row: OutlineRow) => {
    const drop = drag?.drop;
    const edge =
      drop && (drop.kind === "before" || drop.kind === "after") && drop.key === row.key
        ? drop.kind === "before" ? "start" : "end"
        : drop?.kind === "end" && row.key === lastKey ? "end" : undefined;
    return {
      "data-drag-state": drag?.sources.includes(row.key) ? "lifted" : undefined,
      "data-drag-edge": edge,
      "data-drop-into": drop?.kind === "into" && row.kind === "folder" && drop.folder === row.id ? "" : undefined,
      "data-drop-end": drop?.kind === "end" && row.key === lastKey ? "" : undefined,
    };
  };
  /** "Pin to top" / "Unpin" (OB6); at the limit an unpinned row's item is disabled and says so.
   *  Only live pins count: one whose project was deleted (or folder removed) holds no slot, and is
   *  dropped when the next pin is made. Damaged projects are kept (they may come back). */
  const pinItem = (key: ItemKey): ContextMenuItem => {
    const pins = lib.pins ?? [];
    const pinned = pins.includes(key);
    const stale = stalePins(lib, live.current.ids, damagedFolders, knowsProjects(live.current));
    const used = pins.length - stale.length;
    const full = !pinned && used >= PIN_LIMIT;
    return {
      label: pinned ? "Unpin" : full ? `Pin to top (${used} of ${PIN_LIMIT} used)` : "Pin to top",
      disabled: full,
      // Stale pins are worked out at click time from the state being changed, never from the menu's build.
      run: () =>
        update((s) => {
          const now = live.current;
          return togglePin(dropPins(s, stalePins(s, now.ids, now.damaged, knowsProjects(now))), key);
        }),
    };
  };
  /** MY58 selection. A plain click clears it and acts as before; Cmd-click toggles one row;
   *  Shift-click takes every row from the last Cmd-click to this one. True when the selection took the click. */
  const selectItem = (key: string) => {
    setPicked((now) => toggleSelection(now, key));
    pickAnchor.current = key;
  };
  const pickClick = (key: string, e: React.MouseEvent<Element>): boolean => {
    if (e.metaKey) {
      selectItem(key);
      return true;
    }
    const from = pickAnchor.current;
    if (e.shiftKey && from) {
      setPicked((now) => selectionRange(now, shownKeys, from, key));
      return true;
    }
    // Shift-click with no anchor yet (a fresh page) picks the row and starts the range.
    if (e.shiftKey) {
      selectItem(key);
      return true;
    }
    pickAnchor.current = key;
    setPicked((now) => (now.length ? [] : now));
    return false;
  };
  const selectMenuItem = (key: ItemKey): ContextMenuItem => ({
    label: picked.includes(key) ? projectSelectionLabels.deselect : projectSelectionLabels.select,
    run: () => selectItem(key),
  });
  /** Puts back what a selection move changed: each moved row's folder or parent, and the saved
   *  order of each container the move touched. A folder goes back through moveFolder, so a parent
   *  deleted or moved inside it since the move leaves it where it is; a project whose old folder
   *  is gone stays put too. */
  const undoMove = (before: LibraryState, after: LibraryState, keys: ItemKey[]) => (s: LibraryState): LibraryState => {
    let next: LibraryState = { ...s, placement: { ...s.placement }, folders: [...s.folders], order: { ...s.order } };
    for (const key of keys) {
      const { kind, id } = parseKey(key);
      if (kind === "project") {
        const was = before.placement[id];
        if (was === undefined) delete next.placement[id];
        else if (next.folders.some((f) => f.id === was)) next.placement[id] = was;
      } else {
        next = moveFolder(next, id, before.folders.find((f) => f.id === id)?.parent ?? null);
      }
    }
    for (const container of new Set([...Object.keys(before.order), ...Object.keys(after.order)])) {
      if (JSON.stringify(before.order[container]) === JSON.stringify(after.order[container])) continue;
      if (before.order[container] === undefined) delete next.order[container];
      else next.order[container] = before.order[container];
    }
    return next;
  };
  /** The row menu on a selection of several: the whole selection moves, or goes to the Trash. */
  const selectionItems = (focus: string, at: Point): ContextMenuItem[] => {
    const keys = picked as ItemKey[];
    const chosen = projects.filter((p) => keys.includes(itemKey("project", p.id)));
    const homes = new Set(keys.map(containerOfKey));
    const home = homes.size === 1 ? ([...homes][0] === ROOT ? null : [...homes][0]) : undefined;
    return [
      {
        label: projectSelectionLabels.moveToFolder(keys.length),
        disabled: !ready,
        run: () =>
          // A destination is disabled only when every selected row already sits in it.
          moveMenu(at, projectSelectionLabels.moveTitle(keys.length), focus, home, undefined, (to) => {
            const moveAll = (s: LibraryState) =>
              keys.reduce((state, key) => {
                const { kind, id } = parseKey(key);
                return kind === "project" ? fileProject(state, id, to) : moveFolder(state, id, to);
              }, s);
            // One notice and one Undo for the whole selection (MY58).
            const before = lib;
            const after = moveAll(before);
            update(moveAll);
            const place = to === null ? projectSelectionLabels.topLevel : (lib.folders.find((f) => f.id === to)?.name ?? "");
            setUndoNotice({ text: projectSelectionLabels.moved(keys.length, place), run: () => update(undoMove(before, after, keys)) });
            focusLater(focus);
          }),
      },
      ...(onTrashMany && chosen.length
        ? [{
          label: projectSelectionLabels.trash(chosen.length),
          danger: true,
          run: () => {
            onTrashMany(chosen);
            setPicked([]);
          },
        }]
        : []),
    ];
  };
  /** A row's menu: on a selection of several it is the selection's menu; otherwise the row's own
   *  items. While a selection exists the row's items also offer Select / Deselect after the first. */
  const withSelection = (key: ItemKey, focus: string, at: Point, items: ContextMenuItem[]): ContextMenuItem[] => {
    if (picked.length > 1 && picked.includes(key)) return [...selectionItems(focus, at), selectMenuItem(key)];
    if (!picked.length) return items;
    return [...items.slice(0, 1), selectMenuItem(key), ...items.slice(1)];
  };
  const folderItems = (f: LibraryFolder, at: Point): ContextMenuItem[] =>
    withSelection(itemKey("folder", f.id), folderFocus(f.id), at, folderPlainItems(f, at));
  const projectItems = (p: Summary, at: Point): ContextMenuItem[] =>
    withSelection(itemKey("project", p.id), projectFocus(p.id), at, projectPlainItems(p, at));
  const folderPlainItems = (f: LibraryFolder, at: Point): ContextMenuItem[] => [
    {
      label: f.collapsed ? "Expand" : "Collapse",
      run: () => update((s) => setFolderCollapsed(s, f.id, !f.collapsed)),
    },
    pinItem(itemKey("folder", f.id)),
    { label: "New project here", run: () => onCreate(undefined, f.id) },
    { label: "New subfolder", run: () => startFolder(f.id) },
    { label: "Rename", run: () => setEditing({ id: f.id, fresh: false }) },
    ...stepItems(itemKey("folder", f.id), (dir) => stepFolder(f, dir)),
    {
      label: "Move to folder…",
      run: () =>
        moveMenu(at, `Move ${f.name} to`, folderFocus(f.id), f.parent, f.id, (to) => {
          update((s) => moveFolder(s, f.id, to));
          focusLater(folderFocus(f.id));
        }),
    },
    { label: "Delete folder", danger: true, run: () => update((s) => deleteFolder(s, f.id)) },
    ...(colours
      ? [
          {
            kind: "swatches" as const,
            label: "Colour",
            value: f.colour ?? "",
            options: colours,
            // Picking the current colour clears it.
            onPick: (colour: string) =>
              update((s) =>
                setFolderColour(
                  s,
                  f.id,
                  s.folders.find((x) => x.id === f.id)?.colour === colour ? undefined : colour,
                ),
              ),
          },
        ]
      : []),
  ];
  const projectPlainItems = (p: Summary, at: Point): ContextMenuItem[] => {
    const current = containerOf(lib, p.id);
    return [
      { label: "Open", run: () => onOpen(p.id) },
      pinItem(itemKey("project", p.id)),
      ...stepItems(itemKey("project", p.id), (dir) => stepProject(p, dir)),
      {
        label: "Move to folder…",
        disabled: !ready,
        run: () =>
          moveMenu(at, `Move ${p.title} to`, projectFocus(p.id), current === ROOT ? null : current, undefined, (to) => {
            update((s) => fileProject(s, p.id, to));
            focusLater(projectFocus(p.id));
          }),
      },
    ];
  };
  /** A header click: another column sorts by it in its natural direction; the same one flips. */
  const sortBy = (column: "name" | LibraryColumn) => {
    const known = column === "name" || LIBRARY_SORTS.some((s) => s === column) ||
      (column.startsWith("prop:") && properties.some((p) => `prop:${p.id}` === column));
    if (known) changePrefs(sort === column ? { reverse: !reverse } : { sort: column, reverse: false });
  };
  const reorderColumn = (from: LibraryColumn, to: LibraryColumn) => {
    const start = columns.indexOf(from);
    const end = columns.indexOf(to);
    if (start < 0 || end < 0 || start === end) return;
    changePrefs({ columns: moveColumn(prefs.columns, columns, from, to) });
    announce(`Moved ${columnLabel(from)} to position ${end + 1} of ${columns.length}`);
  };
  const columnLabel = (column: "name" | LibraryColumn) => {
    if (column === "name") return "Name";
    if (column.startsWith("prop:")) return properties.find((p) => p.id === column.slice(5))?.name ?? "Column";
    const labels: Record<Exclude<LibraryColumn, `prop:${string}`>, string> = {
      edited: "Edited", words: "Words", sections: "Sections", added: "Added",
    };
    return labels[column as Exclude<LibraryColumn, `prop:${string}`>];
  };
  const headerMenu = (at: Point, column: "name" | LibraryColumn) => {
    const items: ContextMenuItem[] = [
      ...columnMenuItems(columns, properties, (c) => changePrefs({ columns: toggleColumn(prefs.columns, c) })),
      { label: "Add column…", ruleBefore: true, disabled: !ready, run: () => setPropertyEditor({ mode: "add" }) },
      {
        label: view.filters[column]?.trim() ? "Edit filter…" : "Filter…",
        ruleBefore: true,
        run: () => setPropertyEditor({ mode: "filter", column, label: columnLabel(column) }),
      },
      ...(view.filters[column]?.trim() ? [{ label: "Clear filter", run: () => {
        const filters = { ...prefs.filters };
        delete filters[column];
        changePrefs({ filters });
      } }] : []),
      ...(hasColumnFilter ? [{ label: clearFiltersLabel, run: clearFilters }] : []),
      ...properties.flatMap((entry): ContextMenuItem[] => [
        { label: `Rename ${entry.name}…`, ruleBefore: true, disabled: !ready, run: () => setPropertyEditor({ mode: "edit", property: entry }) },
        ...(entry.kind === "choice" ? [{ label: `Edit choices for ${entry.name}…`, disabled: !ready, run: () => setPropertyEditor({ mode: "choices", property: entry }) }] : []),
        { label: `Remove column ${entry.name}`, danger: true, disabled: !ready, run: () => {
          const propertyIndex = properties.findIndex((item) => item.id === entry.id);
          const savedValues = Object.fromEntries(Object.entries(lib.values ?? {}).flatMap(([projectId, values]) =>
            values[entry.id] === undefined ? [] : [[projectId, values[entry.id]]],
          ));
          update((state) => removeProperty(state, entry.id));
          setUndoNotice({ text: `Removed ${entry.name}`, run: () => update((state) => {
            const nextProperties = [...(state.properties ?? [])];
            if (!nextProperties.some((item) => item.id === entry.id)) nextProperties.splice(Math.max(0, propertyIndex), 0, entry);
            const values = { ...(state.values ?? {}) };
            for (const [projectId, value] of Object.entries(savedValues)) values[projectId] = { ...(values[projectId] ?? {}), [entry.id]: value };
            return { ...state, properties: nextProperties, ...(Object.keys(values).length ? { values } : {}) };
          }) });
        } },
      ]),
    ];
    openMenu(at, "Columns", "button.outline-sort", items);
  };
  const savePropertyEditor = (result: PropertyDef | string | undefined) => {
    const editor = propertyEditor;
    setPropertyEditor(null);
    if (!editor) return;
    if (editor.mode === "filter") {
      const filters = { ...prefs.filters };
      if (typeof result === "string" && result) filters[editor.column!] = result;
      else delete filters[editor.column!];
      changePrefs({ filters });
      return;
    }
    if (!result || typeof result === "string") return;
    if (editor.mode === "add") {
      const id = `prop-${crypto.randomUUID()}`;
      update((state) => addProperty(state, { ...result, id }));
      changePrefs({ columns: [...prefs.columns, `prop:${id}`] });
      return;
    }
    update((state) => ({
      ...state,
      properties: (state.properties ?? []).map((item) => item.id === result.id ? { ...result } : item),
    }));
  };
  /** A row's selection mark and its click: a modifier click selects and never opens or toggles. */
  const rowPick = (key: ItemKey) => ({
    "data-selected": picked.includes(key) ? "" : undefined,
    "aria-selected": picked.includes(key),
    onClickCapture: (e: React.MouseEvent<HTMLDivElement>) => {
      if (!pickClick(key, e)) return;
      e.preventDefault();
      e.stopPropagation();
    },
  });
  const wiring = (row: OutlineRow): OutlineRowWiring => {
    if (row.kind === "folder") {
      const f = row.folder!;
      return {
        attrs: {
          ...menuHandlers(
            (at) => openMenu(at, `${f.name} actions`, folderFocus(f.id), folderItems(f, at)),
            (dir) => stepFolder(f, dir),
          ),
          ...dragAttrs(row),
          ...rowPick(row.key),
        },
        onActivate: () => update((s) => setFolderCollapsed(s, f.id, !f.collapsed)),
        tint: colours?.find((c) => c.id === f.colour)?.colour,
        rename:
          editing?.id === f.id
            ? (name, viaKey) => finishEditing(f.id, editing.fresh, name, viaKey)
            : undefined,
      };
    }
    const p = row.project!;
    return {
      attrs: {
        ...menuHandlers(
          // The selection's menu gets no target: the registry's single-row items would act on this row alone.
          (at) => openMenu(at, `${p.title} actions`, projectFocus(p.id), projectItems(p, at),
            picked.length > 1 && picked.includes(itemKey("project", p.id)) ? undefined : { kind: "project", id: p.id }),
          (dir) => stepProject(p, dir),
        ),
        ...dragAttrs(row),
        ...rowPick(row.key),
      },
      onActivate: () => onOpen(p.id),
      onDelete: () => onDelete(p),
    };
  };
  useLayoutEffect(() => {
    if (!creating) return;
    createPanel.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }, [creating]);
  const previousCreating = useRef(creating);
  useEffect(() => {
    if (previousCreating.current === creating) return;
    previousCreating.current = creating;
    const trigger = createButton.current;
    // The menu covers the trigger; fade it out on open and back in on close.
    // Under reduced motion the menu simply covers it with no animation.
    if (!trigger) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      createFade.current?.cancel();
      createFade.current = null;
      trigger.style.removeProperty("opacity");
      return;
    }
    if (createFade.current) {
      createFade.current.reverse();
      return;
    }
    createFade.current = play(trigger, [{ opacity: 1 }, { opacity: 0 }], {
      speed: "fast",
      easing: "out",
      fill: "both",
    });
  }, [creating]);
  useEffect(() => () => createFade.current?.cancel(), []);
  useEffect(() => {
    // Browser preview: a file dropped outside the drop region must not replace the page.
    // (In the Mac app, Tauri takes file drags before the page sees them.)
    if (desktop) return;
    const block = (e: DragEvent) => e.preventDefault();
    document.addEventListener("dragover", block);
    document.addEventListener("drop", block);
    return () => {
      document.removeEventListener("dragover", block);
      document.removeEventListener("drop", block);
    };
  }, []);
  // Browsers hide a dragged file's name until the drop, so an empty name passes here.
  const acceptWriting = (file: DropItem) =>
    !dropEnabled
      ? "Finish the open step first."
      : file.name
        ? dropProblem([file.name])
        : null;
  const importDropped = (files: File[] | string[]) => {
    const names = files.map((f) => (typeof f === "string" ? baseName(f) : f.name));
    const problem = dropProblem(names);
    if (problem) return onDropError(problem);
    const first = files[0];
    if (typeof first === "string")
      readDroppedPath(first).then(onImportWriting, (error) => onDropError(String(error)));
    else onImportWriting(first);
  };
  const closeCreate = (refocus: boolean) => {
    setCreating(false);
    if (refocus) createButton.current?.focus();
  };
  const onPanelKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      return closeCreate(true);
    }
    const items = [
      ...(createPanel.current?.querySelectorAll<HTMLButtonElement>("button") ??
        []),
    ];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const target =
      e.key === "ArrowDown"
        ? items[(at + 1) % items.length]
        : e.key === "ArrowUp"
          ? items[(at - 1 + items.length) % items.length]
          : e.key === "Home"
            ? items[0]
            : e.key === "End"
              ? items[items.length - 1]
              : null;
    if (!target) return;
    e.preventDefault();
    target.focus();
  };
  const closeSearch = (refocus: boolean) => {
    setQuery("");
    setSearching(false);
    if (refocus) searchButton.current?.focus();
  };
  return (
    <main ref={libraryRoot} className="library" aria-label="Projects">
      <div className="brand" role="img" aria-label="Writing Software">
        <LogoMark />
      </div>
      <div className="library-toolbar bar">
        <div
          className="create-project"
          onKeyDown={(e) => {
            if (e.key === "Escape" && creating) {
              e.stopPropagation();
              closeCreate(true);
            }
          }}
          onBlur={(e) => {
            const next = e.relatedTarget as Node | null;
            if (creating && next && !e.currentTarget.contains(next))
              setCreating(false);
          }}
        >
          <button
            ref={createButton}
            tabIndex={0}
            type="button"
            className="primary"
            aria-expanded={creating}
            aria-controls="create-panel"
            onClick={() => setCreating((value) => !value)}
          >
            Start new project <ChevronDown size={14} />
          </button>
          <Popover
            open={creating}
            anchor={createButton}
            morph="anchor"
            highlight="follow"
            role="group"
            className="menu"
            id="create-panel"
            label="Start new project"
            onDismiss={() => setCreating(false)}
            onKeyDown={onPanelKeyDown}
            ref={createPanel}
          >
            {templateChoices.map(([id, label]) => (
              <PopoverItem
                key={id}
                onClick={() => {
                  setCreating(false);
                  onCreate(id);
                }}
              >
                {label}
              </PopoverItem>
            ))}
            <div className="menu-rule" role="separator" />
            <PopoverItem
              onClick={() => {
                setCreating(false);
                writingInput.current?.click();
              }}
            >
              Import a file…
            </PopoverItem>
            <PopoverItem
              onClick={() => {
                setCreating(false);
                projectInput.current?.click();
              }}
            >
              Recover from a project.json file…
            </PopoverItem>
          </Popover>
        </div>
        <button
          type="button"
          className="library-import"
          aria-label="Import writing (text, Markdown, Word, HTML or a .zip bundle)"
          onClick={() => openDropPicker.current?.()}
        >
          Import writing
        </button>
        {picked.length > 1 && (
          <span className="library-selected" role="status">{projectSelectionLabels.selected(picked.length)}</span>
        )}
        <div className="library-display cluster gap-2 flush-end">
          <div className="library-search" data-open={searching || undefined}>
            <div className="library-search-field">
              <OverflowTip label="Search projects" always={!searching}>
                <button
                  tabIndex={0}
                  ref={searchButton}
                  type="button"
                  className="icon-grow"
                  aria-label="Search projects"
                  aria-expanded={searching}
                  aria-controls="library-search-input"
                  onClick={() => {
                    if (searching && !query) return closeSearch(false);
                    setSearching(true);
                    searchInput.current?.focus();
                  }}
                >
                  <Search size={16} />
                </button>
              </OverflowTip>
              <input
                ref={searchInput}
                id="library-search-input"
                type="text"
                role="searchbox"
                aria-label="Filter projects by title"
                placeholder="Search projects"
                tabIndex={searching ? 0 : -1}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    // With text in the box, the first Escape only closes the search.
                    if (query) e.stopPropagation();
                    closeSearch(true);
                  }
                }}
                onBlur={(e) => {
                  if (!query && e.relatedTarget !== searchButton.current)
                    setSearching(false);
                }}
              />
            </div>
          </div>
          <SortMenu
            sort={sort}
            reverse={reverse}
            foldersFirst={foldersFirst}
            properties={properties}
            dateStyle={prefs.dateStyle}
            onChange={changePrefs}
          />
          <OverflowTip label="New folder" always>
            <button
              ref={newFolderButton}
              type="button"
              className="icon-button icon-grow slot"
              aria-label="New folder"
              disabled={!ready}
              onClick={() => startFolder(null)}
            >
              <FolderPlus size={16} />
            </button>
          </OverflowTip>
          {onOpenSettings && (
            <OverflowTip label="Settings" always>
              <button
                type="button"
                className="library-settings icon-grow slot"
                aria-label="Settings"
                onClick={onOpenSettings}
              >
                <Settings size={16} aria-hidden="true" />
              </button>
            </OverflowTip>
          )}
        </div>
      </div>
      {needle && matches.length > 0 && textSearch.hits.length > 0 && <h2 className="eyebrow">Project names</h2>}
      <div hidden={Boolean(needle) && !matches.length}>
      <DropTarget
        accept={acceptWriting}
        onFiles={importDropped}
        onReject={(reason) => dropEnabled && onDropError(reason)}
        label="Drop to import"
        openPicker={openDropPicker}
        searching={Boolean(needle)}
      >
      <Outline
        pinned={needle ? [] : outline.pinned}
        rows={needle ? matches : outline.rows}
        columns={columns}
        properties={properties}
        columnWidths={prefs.columnWidths}
        sort={sort}
        reverse={reverse}
        filters={view.filters}
        filterLabels={Object.keys(activeFilters).map((key) => columnLabel(key as "name" | LibraryColumn))}
        onClearFilters={clearFilters}
        clearFiltersLabel={clearFiltersLabel}
        dateStyle={prefs.dateStyle}
        hasFolders={lib.folders.length > 0}
        showPaths={!!needle}
        onSort={sortBy}
        onResizeColumn={(column, width) => changePrefs({ columnWidths: { ...prefs.columnWidths, [column]: width } })}
        onReorderColumn={reorderColumn}
        onPropertyChange={(projectId, propertyId, value) => update((state) => setValue(state, projectId, propertyId, value))}
        onHeaderMenu={headerMenu}
        renderRowProps={wiring}
        rootRef={tree}
        rootAttrs={{
          "data-dragging": drag ? "" : undefined,
          onPointerDown: startDrag,
        }}
      >
        {needle
          ? null
          : hasColumnFilter && projects.length > 0
            ? !outline.pinned.length && !outline.rows.length && (
              <p className="library-empty">
                No matching projects. <button type="button" className="text-action" onClick={clearFilters}>{clearFiltersLabel}</button>
              </p>
            )
            : !projects.length && (
              <div className="library-empty">
                <p>
                  Start with a blank page or a template, or bring in writing you
                  already have.
                </p>
                <div className="library-empty-actions">
                  {templateChoices.map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className="text-action"
                      aria-label={"Start a " + label + " project"}
                      onClick={() => onCreate(id)}
                    >
                      {label}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="text-action"
                    aria-label="Import writing from a file"
                    onClick={() => writingInput.current?.click()}
                  >
                    Import writing
                  </button>
                </div>
              </div>
            )}
        {menu && (
          <ContextMenu
            key={menu.key}
            x={menu.x}
            y={menu.y}
            label={menu.label}
            items={menu.items}
            target={menu.target}
            viaKeyboard={menu.viaKeyboard}
            onClose={closeMenu}
          />
        )}
      </Outline>
      </DropTarget>
      </div>
      <div className="stack gap-5">
      {needle && (textSearch.hits.length > 0 || textSearch.error || textSearch.truncated) && (
        <section className="library-text-search stack gap-3" aria-label="In the text">
          <h2 className="eyebrow">In the text</h2>
          <SearchResults
            {...textSearch}
            onOpen={(resultProjectId, entryId) => {
              const open = appContext?.app.openProjectLink;
              if (open) {
                void open(resultProjectId, entryId).then(() => {
                  requestFind(entryId, query);
                });
              } else onOpen(resultProjectId);
            }}
          />
        </section>
      )}
      {needle && !textSearch.pending && !textSearch.error && !matches.length && !textSearch.hits.length && (
        <p className="library-empty">No matches in project names or text.</p>
      )}
      {trashCount !== null && trashCount > 0 && (
        <div className="library-trash-row row">
          <button type="button" tabIndex={0} className="text-action" onClick={() => { if (appContext) runAction("projects.showTrash", appContext); }}>
            Recently deleted ({trashCount})
          </button>
        </div>
      )}
      </div>
      {peek && <Peek
        projectId={peek.projectId}
        anchor={peek.anchor}
        onClose={() => {
          const id = peek.projectId;
          setPeek(null);
          requestAnimationFrame(() => focusByKey(tree.current?.querySelector<HTMLElement>(projectFocus(id)), { preventScroll: true }));
        }}
      />}
      <div className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </div>
      {propertyEditor && <PropertyEditor
        key={`${propertyEditor.mode}:${propertyEditor.property?.id ?? propertyEditor.column ?? "new"}`}
        mode={propertyEditor.mode}
        property={propertyEditor.property}
        initialFilter={propertyEditor.column ? view.filters[propertyEditor.column] : ""}
        columnName={propertyEditor.label}
        onSave={savePropertyEditor}
        onCancel={() => setPropertyEditor(null)}
      />}
      {undoNotice && <Notice
        text={undoNotice.text}
        action={{ label: "Undo", run: () => { undoNotice.run(); setUndoNotice(null); } }}
        onDismiss={() => setUndoNotice(null)}
      />}
      {(damagedJournals.length > 0 || damagedFolders.length > 0) && (
        <div className="damaged" role="region" aria-label="Needs attention">
          <div className="eyebrow">NEEDS ATTENTION</div>
          {damagedJournals.map((d) => (
            <div className="damaged-row" key={d.key}>
              <span>
                <strong>Damaged recovery journal</strong>
                <small>
                  {d.key.replace("folio.recovery.", "")} -- {d.message}
                </small>
              </span>
              <button onClick={() => onExportJournal(d)}>Export</button>
              <button onClick={() => onDiscardJournal(d)}>Discard</button>
            </div>
          ))}
          {damagedFolders.map((id) => (
            <div className="damaged-row" key={id}>
              <span>
                <strong>Project folder cannot be opened</strong>
                <small>
                  Keep a copy of {path}/{id}, then recover it from its
                  project.json or a snapshots/ file using Recover from a project.json file in the Start new project panel.
                </small>
              </span>
              <button onClick={() => onSetAside(id)}>Set aside</button>
            </div>
          ))}
        </div>
      )}
      <span id="import-project-label" className="visually-hidden">
        Recover from a project.json file
      </span>
      <FilePicker
        inputRef={projectInput}
        id="import-project-json"
        label="Recover from a project.json file"
        accept=".json"
        onFiles={([file]) => { if (file) onImport(file); }}
      >{() => null}</FilePicker>
      <span id="import-writing-label" className="visually-hidden">
        Import writing -- text or Markdown (up to 5 MB), Word, HTML or Markdown bundle (.zip) (up to 20 MB)
      </span>
      <FilePicker
        inputRef={writingInput}
        id="import-writing-text"
        label="Import writing -- text or Markdown (up to 5 MB), Word, HTML or Markdown bundle (.zip) (up to 20 MB)"
        accept=".txt,.md,.markdown,.zip,.docx,.html,.htm,text/plain,application/zip,text/markdown,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/html"
        onFiles={([file]) => { if (file) onImportWriting(file); }}
      >{() => null}</FilePicker>
      <p className="storage-note">
        <span>
          {desktop
            ? "Your writing stays on this Mac."
            : "Browser preview -- writing is stored in this browser only."}
        </span>
        {/* The maker's credit, right-aligned on the same line (owner, 2026-12-07). */}
        <em className="row-trail">ECMS</em>
      </p>
    </main>
  );
}

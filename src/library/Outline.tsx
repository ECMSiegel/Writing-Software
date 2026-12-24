import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type HTMLAttributes, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { ChevronDown, ChevronRight, Folder as FolderIcon, Pin, Trash2 } from "lucide-react";
import { formatCount as count, formatDate as date, type OutlineRow } from "./outline";
import { keyboardMove } from "../components/dragReorder";
import { OverflowTip } from "../components/OverflowTip";
import { useRovingLists } from "../components/rovingList";
import type { LibraryColumn, LibrarySort } from "../libraryPreferences";
import { PropertyCell } from "./PropertyCell";
import type { PropertyDef, PropertyValue } from "./properties";
import { FolderNameInput } from "./LibraryFolders";
import "./outline.css";

/** What `ProjectLibrary` wires onto one row (OB2 contract; OB5 and OB6 add to `attrs`). */
export type OutlineRowWiring = {
  /** Spread on the row element: context menu, Option+arrows, Shift+F10, later drag state. */
  attrs: HTMLAttributes<HTMLDivElement> & { [data: `data-${string}`]: string | undefined };
  /** Project: open it. Folder: expand or collapse it. */
  onActivate: () => void;
  /** Projects only: the trash button. */
  onDelete?: () => void;
  /** Folders: the icon colour (Color palette with a colour set); otherwise the icon is muted. */
  tint?: string;
  /** Folders: set while the rename field shows; called with the name, or null when cancelled. */
  rename?: (name: string | null, viaKey: boolean) => void;
};

const LABELS: Record<"name" | Exclude<LibraryColumn, `prop:${string}`>, string> = {
  name: "Name",
  edited: "Edited",
  words: "Words",
  sections: "Sections",
  added: "Added",
};

const plural = (n: number, one: string) => `${count(n)} ${n === 1 ? one : one + "s"}`;

/** One cell: the value only (the header labels it), with the full phrase as its label. */
function Cell({ column, value, label }: { column: LibraryColumn; value: string; label?: string }) {
  return (
    <span className={`outline-cell col-${column}`} aria-label={value ? label : undefined}>
      {value}
    </span>
  );
}

function cells(
  row: OutlineRow,
  columns: LibraryColumn[],
  properties: PropertyDef[],
  dateStyle: "exact" | "relative",
  onPropertyChange?: (projectId: string, propertyId: string, value: PropertyValue | undefined) => void,
): ReactNode[] {
  return columns.map((column, index) => {
    if (column.startsWith("prop:")) {
      const id = column.slice(5);
      const property = properties.find((p) => p.id === id);
      if (!property || row.kind === "folder")
        return <span key={column} className="outline-cell col-prop cell-inset" data-prop={id} style={{ gridColumn: `prop-${index}` }} />;
      return <PropertyCell key={column} property={property} value={row.values?.[id]} projectTitle={row.project!.title}
        style={{ gridColumn: `prop-${index}` }} onChange={(value) => onPropertyChange?.(row.project!.id, id, value)} />;
    }
    if (row.kind === "folder") {
      const t = row.totals ?? { words: 0, projects: 0 };
      if (column === "edited") return <Cell key={column} column={column} value={date(t.edited, dateStyle)} label={`Edited ${date(t.edited, dateStyle)}`} />;
      if (column === "words") return <Cell key={column} column={column} value={count(t.words)} label={plural(t.words, "word")} />;
      if (column === "sections") {
        const text = plural(t.projects, "project");
        return <Cell key={column} column={column} value={text} label={text} />;
      }
      return <Cell key={column} column={column} value="" />;
    }
    const p = row.project!;
    if (column === "edited") return <Cell key={column} column={column} value={date(p.updatedAt, dateStyle)} label={`Edited ${date(p.updatedAt, dateStyle)}`} />;
    if (column === "added") return <Cell key={column} column={column} value={date(p.createdAt, dateStyle)} label={`Added ${date(p.createdAt, dateStyle)}`} />;
    const n = column === "words" ? p.wordCount : p.sectionCount;
    return (
      <Cell
        key={column}
        column={column}
        value={n === undefined ? "" : count(n)}
        label={n === undefined ? undefined : plural(n, column === "words" ? "word" : "section")}
      />
    );
  });
}

/** The sort each header column stands for; Name and Edited read A to Z / newest first at rest. */
const ascendingAtRest = (sort: LibrarySort) => sort === "name" || sort.startsWith("prop:");

/**
 * The Projects page outline (OB2): a header row, then `pinned` and `rows` drawn alike, every row on
 * one grid template shared with the header, so names and columns line up at every depth.
 * Row skeleton, left to right: depth indent (`.depth`, one `--slot` per level), arrow slot (only
 * when the library has folders), icon slot, name, the visible columns, trash slot.
 */
export function Outline({
  pinned,
  rows,
  columns,
  properties = [],
  columnWidths = {},
  sort,
  reverse,
  filters = {},
  filterLabels = [],
  onClearFilters,
  clearFiltersLabel = "Clear all filters",
  dateStyle = "exact",
  hasFolders,
  showPaths = false,
  onSort,
  onResizeColumn,
  onReorderColumn,
  onPropertyChange,
  onHeaderMenu,
  renderRowProps,
  rootRef,
  rootAttrs,
  children,
}: {
  pinned: OutlineRow[];
  rows: OutlineRow[];
  columns: LibraryColumn[];
  properties?: PropertyDef[];
  columnWidths?: Record<string, number>;
  dateStyle?: "exact" | "relative";
  sort: LibrarySort;
  reverse: boolean;
  filters?: Record<string, string>;
  /** Names of the columns that have a filter on, hidden ones too: shown above the list. */
  filterLabels?: string[];
  onClearFilters?: () => void;
  clearFiltersLabel?: string;
  hasFolders: boolean;
  /** Search results: show each project's folder path ("-- Essays / Drafts") after its name. */
  showPaths?: boolean;
  onSort: (column: "name" | LibraryColumn) => void;
  onResizeColumn?: (column: LibraryColumn, width: number) => void;
  onReorderColumn?: (from: LibraryColumn, to: LibraryColumn) => void;
  onPropertyChange?: (projectId: string, propertyId: string, value: PropertyValue | undefined) => void;
  onHeaderMenu: (at: { x: number; y: number; viaKeyboard: boolean }, column: "name" | LibraryColumn) => void;
  renderRowProps: (row: OutlineRow) => OutlineRowWiring;
  /** The list root (`.outline.library-tree`): measured by drag and used to restore focus. */
  rootRef?: Ref<HTMLDivElement>;
  rootAttrs?: HTMLAttributes<HTMLDivElement> & { [data: `data-${string}`]: string | undefined };
  /** Drawn under the list: the empty state, "No matching projects.", the context menu. */
  children?: ReactNode;
}) {
  // The real width of each header cell, for the resize handle (a column with no saved width is
  // sized by the grid, not by a number we know).
  const headerRef = useRef<HTMLDivElement>(null);
  // The rows (the pinned band and the main list) are one Tab stop each; arrows move between rows and cells.
  const ownRoot = useRef<HTMLDivElement | null>(null);
  const roving = useRovingLists(ownRoot, { lists: ".outline-body", rows: ".outline-row" });
  const setRoot = useCallback((el: HTMLDivElement | null) => {
    ownRoot.current = el;
    if (typeof rootRef === "function") rootRef(el);
    else if (rootRef) (rootRef as { current: HTMLDivElement | null }).current = el;
  }, [rootRef]);
  // OW-3: the header row is one Tab stop (sort buttons and resize handles in DOM order).
  const headerRoving = useRovingLists(headerRef, { lists: ".outline-header", rows: ".outline-header", line: true });
  const helpId = useId();
  // Keyboard resizing (Enter or Space on a handle starts it), one run at a time: the width it began at and,
  // once an arrow is pressed, the width being tried. The tried width is shown at once and saved only when it
  // is kept (Enter, leaving the handle, or a mouse press on any handle), so Escape leaves the saved widths as they were.
  const [keyRun, setKeyRun] = useState<{ column: string; start: number; width?: number } | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const announceFrame = useRef(0);
  // Clear, then write on the next frame, so the same text twice is read again (as ProjectLibrary does).
  const announce = (text: string) => {
    cancelAnimationFrame(announceFrame.current);
    setAnnouncement("");
    announceFrame.current = requestAnimationFrame(() => setAnnouncement(text));
  };
  useEffect(() => () => cancelAnimationFrame(announceFrame.current), []);
  const endKeyResize = (keep: boolean) => {
    setKeyRun(null);
    if (keep && keyRun?.width !== undefined && keyRun.width !== keyRun.start)
      onResizeColumn?.(keyRun.column as LibraryColumn, keyRun.width);
  };
  const resized = useRef(false);
  const [measured, setMeasured] = useState<Record<string, number>>({});
  const measure = useCallback(() => {
    const next: Record<string, number> = {};
    headerRef.current?.querySelectorAll<HTMLElement>("[data-col]").forEach((el) => {
      next[el.dataset.col!] = Math.round(el.getBoundingClientRect().width);
    });
    setMeasured((now) => (JSON.stringify(now) === JSON.stringify(next) ? now : next));
  }, []);
  useLayoutEffect(measure);
  useEffect(() => {
    const header = headerRef.current;
    if (!header || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(measure);
    watch.observe(header);
    return () => watch.disconnect();
  }, [measure, rows.length, pinned.length]);
  const lead = hasFolders ? "[arrow] var(--slot) [icon] var(--icon-size)" : "[icon] var(--icon-size)";
  // The deepest row's indent (.depth, one --slot per level) comes out of the name track, so its floor
  // drops by that much; otherwise a deep row overflows the template and its columns sit a few px right.
  const deepest = Math.max(0, ...[...pinned, ...rows].map((row) => row.depth));
  const tracks = (shown: LibraryColumn[]) =>
    `${lead} [name] minmax(max(0px, calc(var(--col-name) - ${deepest} * var(--slot))), 1fr) ${shown.map((c, i) => c.startsWith("prop:")
      ? `[prop-${i}] var(--col-prop-${i}, var(--col-prop))`
      : `[${c}] var(--col-${c})`).join(" ")} [trash] var(--slot) [end]`;
  const widthVars = Object.fromEntries(columns.flatMap((column, i) => {
    const width = keyRun?.column === column && keyRun.width !== undefined ? keyRun.width : columnWidths[column];
    return width ? [[`--col-${column.startsWith("prop:") ? `prop-${i}` : column}`, `${width}px`]] : [];
  }));
  const style = {
    "--outline-template": tracks(columns),
    "--outline-template-narrow": tracks(columns.filter((c) => c === "edited")),
    ...widthVars,
  } as CSSProperties;
  const all = [...pinned, ...rows];
  // The band's own rows (OB6). Every pinned row in the band wears the pin mark in its icon slot (a
  // pinned item inside a pinned folder uses a slot too; on a folder it stands in for the folder
  // icon); only the lifted top rows (depth 0) also show the folder path.
  const bandTop = new Set(pinned.filter((r) => r.depth === 0).map((r) => r.key));
  const bandPinned = new Set(pinned.filter((r) => r.pinned).map((r) => r.key));
  const pinMark = (tint?: string) => (
    <Pin size={16} className="outline-icon outline-pin" role="img" aria-label="Pinned" style={tint ? { color: tint } : undefined} />
  );
  /** The name cell: the title, then "-- <folder path>" (search, or a lifted row from a folder). The path
   *  is cut first, then the title; the shared tip has both in full. */
  const nameCell = (row: OutlineRow, title: string, className: string) => {
    const path = (showPaths || bandTop.has(row.key)) && row.path;
    return (
      <OverflowTip label={path ? `${title} -- ${path}` : title} rowFocus cut=".outline-title, .project-path">
        <span className={`outline-name ${className} cluster gap-1`}>
          <span className="outline-title">{title}</span>
          {path && <span className="project-path">{" "}-- {path}</span>}
        </span>
      </OverflowTip>
    );
  };

  const headerCell = (column: "name" | LibraryColumn, index = -1) => {
    const active = sort === column;
    const ascending = active && ascendingAtRest(sort) !== reverse;
    const arrow = active ? <span className="outline-sort-arrow" aria-hidden="true">{ascending ? "↑" : "↓"}</span> : null;
    const property = column.startsWith("prop:") ? properties.find((p) => p.id === column.slice(5)) : undefined;
    const label = column === "name" ? LABELS.name : property?.name ?? LABELS[column as Exclude<LibraryColumn, `prop:${string}`>];
    const width = measured[column] || columnWidths[column] || 120;
    return (
      <div
        key={column}
        role="columnheader"
        className={`outline-heading ${column.startsWith("prop:") ? "col-prop cell-inset" : `col-${column}`}`}
        data-prop={property?.id}
        data-col={column}
        data-filtered={filters[column]?.trim() ? "" : undefined}
        style={column === "name" || !column.startsWith("prop:") ? undefined : { gridColumn: `prop-${index}` } as CSSProperties}
        onContextMenu={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onHeaderMenu({ x: event.clientX, y: event.clientY, viaKeyboard: false }, column);
        }}
        onDragOver={(event) => { if (column !== "name") event.preventDefault(); }}
        onDrop={(event) => {
          event.preventDefault();
          const from = event.dataTransfer.getData("text/plain");
          if (column !== "name" && from.length > 0)
            onReorderColumn?.(from as LibraryColumn, column as LibraryColumn);
        }}
        aria-sort={active ? (ascending ? "ascending" : "descending") : undefined}
      >
        <button
          type="button"
          className="outline-sort"
          data-active={active || undefined}
          // Only the label drags a column, so the resize handle beside it is never taken as a drag.
          draggable={column !== "name"}
          onDragStart={(event) => {
            if (column === "name") return;
            event.dataTransfer.setData("text/plain", column);
            event.dataTransfer.effectAllowed = "move";
          }}
          onClick={() => onSort(column)}
          onKeyDown={(e) => {
            const dir = column !== "name" && index >= 0 ? keyboardMove(e, "x") : 0;
            if (dir) {
              // Keyboard way to reorder: Option+Left/Right swaps this column with its neighbour.
              const neighbour = columns[index + dir];
              e.preventDefault();
              if (neighbour) {
                onReorderColumn?.(column as LibraryColumn, neighbour);
                requestAnimationFrame(() =>
                  headerRef.current?.querySelector<HTMLElement>(`[data-col="${CSS.escape(column)}"] .outline-sort`)?.focus());
              }
              return;
            }
            if ((e.shiftKey && e.key === "F10") || e.key === "ContextMenu") {
              e.preventDefault();
              const r = e.currentTarget.getBoundingClientRect();
              onHeaderMenu({ x: r.left, y: r.bottom, viaKeyboard: true }, column);
            }
          }}
        >
          <span className="outline-sort-label cluster gap-2">
            {column !== "name" && arrow}
            {label}
            {!!filters[column]?.trim() && <span className="outline-filter-mark" aria-label="Filter on">●</span>}
            {column === "name" && arrow}
          </span>
        </button>
        {column !== "name" && onResizeColumn && <button
          type="button"
          className="outline-resize"
          role="separator"
          aria-orientation="vertical"
          aria-label={`Resize ${label} column`}
          aria-valuenow={width}
          aria-describedby={`${helpId}-${column}`}
          data-resizing={keyRun?.column === column || undefined}
          onBlur={() => { if (keyRun?.column === column) endKeyResize(true); }}
          onClick={(event) => {
            // Enter and Space belong to keyboard resizing, not to sorting.
            if (event.detail === 0) return;
            // A click that did not drag is a click on the header it landed in: the edge is 4 px
            // inside this header and 4 px into the next one.
            if (resized.current) return;
            const edge = event.currentTarget.parentElement!.getBoundingClientRect().right;
            const target = event.clientX <= edge ? column : columns[index + 1];
            if (target) onSort(target);
          }}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            // A press on any handle keeps an open keyboard run first, so the drag starts from what is shown and wins.
            endKeyResize(true);
            resized.current = false;
            event.currentTarget.dataset.startX = String(event.clientX);
            event.currentTarget.dataset.startWidth = String(event.currentTarget.parentElement?.getBoundingClientRect().width ?? width);
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerUp={(event) => {
            const startX = Number(event.currentTarget.dataset.startX);
            const startWidth = Number(event.currentTarget.dataset.startWidth);
            if (Number.isFinite(startX) && Number.isFinite(startWidth) && Math.abs(event.clientX - startX) > 2) {
              resized.current = true;
              onResizeColumn(column as LibraryColumn, Math.max(64, Math.min(600, startWidth + event.clientX - startX)));
            }
            delete event.currentTarget.dataset.startX;
            delete event.currentTarget.dataset.startWidth;
          }}
          onKeyDown={(event) => {
            if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
            const run = keyRun?.column === column ? keyRun : null;
            if (!run) {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                setKeyRun({ column, start: width });
                announce(`Resizing ${label} column. Arrow keys change the width, Enter keeps it, Escape puts the old width back.`);
              }
              return;
            }
            if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
              event.preventDefault();
              const next = Math.max(64, Math.min(600, (run.width ?? run.start) + (event.key === "ArrowRight" ? 8 : -8)));
              setKeyRun({ ...run, width: next });
            } else if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              endKeyResize(true);
              announce(`${label} column width kept.`);
            } else if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              endKeyResize(false);
              announce(`${label} column width put back.`);
            }
          }}
        />}
        {column !== "name" && onResizeColumn && (
          <span id={`${helpId}-${column}`} className="visually-hidden" aria-hidden="true">
            {keyRun?.column === column
              ? "Resizing. Left and Right change the width, Enter keeps it, Escape puts the old width back."
              : "Press Enter or Space to resize with the arrow keys."}
          </span>
        )}
      </div>
    );
  };

  const folderRow = (row: OutlineRow, wiring: OutlineRowWiring) => {
    const f = row.folder!;
    const expanded = !f.collapsed;
    const onChevronKey = (e: KeyboardEvent<HTMLButtonElement>) => {
      if (e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return;
      if ((e.key === "ArrowLeft" && expanded) || (e.key === "ArrowRight" && !expanded)) {
        e.preventDefault();
        wiring.onActivate();
      }
    };
    return (
      <div
        key={row.key}
        {...wiring.attrs}
        className="outline-row folder-row row depth"
        style={{ "--depth": row.depth } as CSSProperties}
        data-kind="folder"
        data-key={row.key}
        data-depth={row.depth}
        data-container={row.container}
        data-folder-id={f.id}
        data-folder-heading={f.id}
        data-pinned={row.pinned ? "" : undefined}
        data-path={row.path}
        onClick={wiring.rename ? undefined : wiring.onActivate}
      >
        <button
          type="button"
          className="folder-chevron icon-button icon-grow slot flush-start"
          aria-label={f.name}
          aria-expanded={expanded}
          onKeyDown={onChevronKey}
        >
          {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>
        {bandPinned.has(row.key) ? (
          pinMark(wiring.tint)
        ) : (
          <FolderIcon size={16} className="outline-icon folder-icon" aria-hidden="true" style={wiring.tint ? { color: wiring.tint } : undefined} />
        )}
        {wiring.rename ? (
          <FolderNameInput initial={f.name} onDone={wiring.rename} />
        ) : (
          nameCell(row, f.name, "folder-name")
        )}
        {cells(row, columns, properties, dateStyle, onPropertyChange)}
      </div>
    );
  };

  const projectRow = (row: OutlineRow, wiring: OutlineRowWiring) => {
    const p = row.project!;
    return (
      <div
        key={row.key}
        {...wiring.attrs}
        className="outline-row project-row row depth"
        style={{ "--depth": row.depth } as CSSProperties}
        data-kind="project"
        data-key={row.key}
        data-depth={row.depth}
        data-container={row.container}
        data-project-id={p.id}
        data-pinned={row.pinned ? "" : undefined}
        data-path={row.path}
      >
        <button type="button" className="outline-open emph-row row-label" onClick={wiring.onActivate}>
          {bandPinned.has(row.key) && pinMark()}
          {nameCell(row, p.title, "project-name emph-label")}
        </button>
        {cells(row, columns, properties, dateStyle, onPropertyChange)}
        <button
          type="button"
          className="delete-entry icon-grow slot flush-end"
          aria-label={"Delete project " + p.title}
          title="Delete project"
          onClick={wiring.onDelete}
        >
          <Trash2 size={16} />
        </button>
      </div>
    );
  };

  const drawRow = (row: OutlineRow) => {
    const wiring = renderRowProps(row);
    return row.kind === "folder" ? folderRow(row, wiring) : projectRow(row, wiring);
  };

  return (
    <div {...rootAttrs} {...roving} ref={setRoot} className="outline library-tree" style={style}>
      <div role="status" className="visually-hidden">{announcement}</div>
      {all.length > 0 && filterLabels.length > 0 && (
        <div className="outline-filter-note cluster gap-2" role="status">
          <span>Filtered by {filterLabels.join(", ")}</span>
          <button type="button" className="text-action" onClick={onClearFilters}>{clearFiltersLabel}</button>
        </div>
      )}
      {all.length > 0 && (
        <div
          ref={headerRef}
          className="outline-header row"
          role="row"
          {...headerRoving}
          onContextMenu={(e) => {
            e.preventDefault();
            onHeaderMenu({ x: e.clientX, y: e.clientY, viaKeyboard: false }, "name");
          }}
        >
          {headerCell("name")}
          {columns.map((column, index) => headerCell(column, index))}
        </div>
      )}
      {/* With pins: the band, then the list straight under it, one row rule between them. */}
      {pinned.length > 0 && <div className="outline-body outline-band">{pinned.map(drawRow)}</div>}
      {(rows.length > 0 || pinned.length === 0) && <div className="outline-body">{rows.map(drawRow)}</div>}
      {children}
    </div>
  );
}

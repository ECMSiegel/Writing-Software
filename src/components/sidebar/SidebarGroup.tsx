import { useDragReorder } from "../useDragReorder";
import type { CSSProperties } from "react";
import { ChevronDown, Columns2, FileText, MoreHorizontal, Plus } from "lucide-react";
import type { Entry } from "../../model";
import { tintPaint } from "../../looks/controls";
import { setCommentView, useCommentView } from "../../comments/commentViewStore";
import { reorderSelection } from "../../organization/selection";
import { groupOf, groupTitle, isManuscriptGroup } from "../../organization/groups";
import { SWATCHES, type SectionColours, type Swatch } from "../../appearance";
import type { ContextMenuSwatches, ContextMenuItem } from "../ContextMenu";
import { OverflowTip } from "../OverflowTip";
import { SpyRail, type RailItem } from "../SpyRail";
import { collectionRow, ResearchList } from "./ResearchList";
import { rowById, type SidebarCtx } from "./types";
import { onRow } from "./useSidebarMenu";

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

/** One top-level section (or a bottom row): its heading, its rows, and its research or comment list. */
export function SidebarGroup({ id, index, ctx }: { id: string; index: number; ctx: SidebarCtx }) {
  const {
    props,
    project,
    mode,
    active,
    collapsed,
    toggleFold,
    selectedIds,
    setSelectedIds,
    selectionAnchor,
    topOrder,
    bottomOrder,
    isTop,
    labelOf,
    moveGroup,
    moveBottom,
    groupDrag,
    bottomDrag,
    fragmentDrag,
    msGroups,
    selectDestination,
    collectionRailItem,
    clickEntry,
    keyPick,
    openCustomColour,
  } = ctx;
  const { sections, fragmentEntries, allFragments, shownIn, allIn, bibliographyRow, shownItem, shownSources, shownLoose, shownNotes } = ctx.find;
  const { setMenu, menuProps, moveItems, chord, openBesideItem } = ctx.menu;
  const { onSelect, onRename, onAdd, onReorder } = props;
  const ms = isManuscriptGroup(project, id);
  const custom = ms && id !== "manuscript";
  const row = rowById.get(id);
  const commentView = useCommentView();
  const customTint = custom ? project.groups?.find((g) => g.id === id)?.colour : undefined;
  // Read and Settings open a page of their own and Comments is a switch: none lists anything under itself.
  const collection = ms || (!!row && !row.toggles && id !== "read" && id !== "settings");
  const RowIcon = ms ? FileText : row?.icon;
  const press = () => {
    if (!row?.toggles) return selectDestination(ms ? "manuscript" : id);
    // From Read, Bibliography, History or the old page, the click comes back to the manuscript with the view on.
    const away = mode === "read" || ["bibliography", "comments", "history"].includes(props.activeDestination ?? "");
    setCommentView(away || !commentView.on);
    if (away) selectDestination("manuscript");
  };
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
    (props.activeDestination === id && !ms && !(id === "research" && props.cardOpen) && id !== props.stoodAside) ||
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
      ? [openBesideItem({ kind: "entry", id: e.id }, () => props.onOpenBeside?.({ kind: "entry", id: e.id }), onlyOpen(e.id))]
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
        <OverflowTip
          always
          closed={id !== props.stoodAside}
          label={`${id === "research" ? "Research" : "The fragment library"} steps aside while three panes need the room. Click to bring it back.`}
        >
        <button
          className={
            "group-title " + (titleSelected ? "selected" : "")
          }
          data-row-id={id}
          aria-pressed={row?.toggles ? commentView.on : undefined}
          onClick={press}
          {...menuProps(
                id,
                labelOf(id),
                () => [
                  ...(isTop(id) ? [
                  {
                    label: collapsed[id] ? "Expand" : "Collapse",
                    run: () => toggleFold(id),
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
          {RowIcon && <RowIcon size={16} />}
          <span className="group-label">{labelOf(id)}</span>
        </button>
        </OverflowTip>
        {row?.count && (
          <div className="row-trail" onClick={press}>
            <span className="row-value">{row.count(project)}</span>
          </div>
        )}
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
            onClick={() => toggleFold(id)}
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
            <ResearchList ctx={ctx} />
          ) : (
            (props.collectionItems?.[id] ?? [])
              .filter(shownItem)
              .map((item) => collectionRow(ctx, id, item))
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
}

import type { ContextMenuItem } from "../ContextMenu";
import { Book, Columns2, FileText, StickyNote } from "lucide-react";
import { OverflowTip } from "../OverflowTip";
import { NOTE_KINDS, rowById, type CollectionRow, type DragHandle, type SidebarCtx } from "./types";
import { onRow } from "./useSidebarMenu";

/** The leading 16 px icon of a collection row. Every row in the three list
 *  groups carries one, so their labels start where Manuscript rows start.
 *  Sources and notes are only distinguishable here by `detail`, which App.tsx
 *  sets from `ResearchNote["kind"]` (wave-5 plan, A1). */
function collectionRowIcon(group: string, item: CollectionRow) {
  if (item.id.startsWith("pdf:")) return FileText;
  if (item.id === "bibliography") return rowById.get("bibliography")!.icon!;
  if (group === "comments" || group === "history") return rowById.get(group)!.icon!;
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

/** One Research, Comments or History row. Research passes the chord handler
 *  (sources, notes) and, for a note, its drag props (a source's unit carries its own). */
export function collectionRow(
  ctx: SidebarCtx,
  group: string,
  item: CollectionRow,
  onKeyDown?: (e: React.KeyboardEvent) => void,
  drag?: ReturnType<DragHandle["rowProps"]>,
  moves?: () => ContextMenuItem[],
) {
  const { props, selectDestination, menu } = ctx;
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
          ? menu.menuProps(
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
}

/** The Research section's body: Bibliography, the sources with their PDFs, the standalone PDFs, then the notes. */
export function ResearchList({ ctx }: { ctx: SidebarCtx }) {
  const { props, find, menu, sourceDrag, noteDrag } = ctx;
  const { bibliographyRow, shownItem, shownSources, shownLoose, shownNotes, allSourceIds, allNoteIds } = find;
  const id = "research";
  const chord = menu.chord;
  const moveItems = menu.moveItems;
  return (
    <>
      {bibliographyRow &&
        shownItem(bibliographyRow) &&
        collectionRow(ctx, id, bibliographyRow)}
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
                  ctx,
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
          {shownLoose.map((row) => collectionRow(ctx, id, row))}
        </div>
      )}
      <div className="entry-sublist" data-list="notes">
        {shownNotes.map((note, i) =>
          collectionRow(
            ctx,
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
  );
}

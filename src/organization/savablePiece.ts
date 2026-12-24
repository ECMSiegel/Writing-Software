// A piece cut from a section to be stored on its own (Move to Fragments, Split section), made fit to be saved.
import { Fragment, Slice, type Node as ProseMirrorNode } from "@tiptap/pm/model";
import { EditorState } from "@tiptap/pm/state";
import { fixTables } from "@tiptap/pm/tables";
import { ReplaceAroundStep, Transform } from "@tiptap/pm/transform";
import { entry, newProject, validateProject } from "../model";

/** The save check itself, on a project that holds nothing but this piece. */
function saves(piece: ProseMirrorNode): boolean {
  try {
    // A copy: the check tidies values in place, and toJSON hands out the page's own.
    const content = structuredClone(piece.toJSON());
    validateProject({ ...newProject("Check"), order: [], entries: [{ ...entry("fragment", "Check"), content }] });
    return true;
  } catch {
    return false;
  }
}

/** The outermost list item that does not start with a line: a cut that starts inside an inner item leaves one. */
function headlessItem(doc: ProseMirrorNode): number | null {
  let found: number | null = null;
  doc.descendants((node, pos) => {
    if (found === null && node.type.name === "listItem" && node.firstChild?.type.name !== "paragraph") found = pos;
    return found === null;
  });
  return found;
}

/**
 * A cut can start inside an inner list item or a table cell and leave what the save check refuses, and then nothing in
 * the project could be saved again. Such a piece is mended with steps that keep every word (their mapping carries the
 * comments through); a valid one is left exactly as it is. Null: it cannot be made fit, so nothing may be cut.
 */
export function savablePiece(piece: ProseMirrorNode): Transform | null {
  const tr = new Transform(piece);
  if (saves(piece)) return tr;
  try {
    for (let at = headlessItem(tr.doc); at !== null; at = headlessItem(tr.doc)) {
      const item = tr.doc.nodeAt(at)!, inner = item.firstChild, end = at + item.nodeSize;
      const paragraph = item.type.schema.nodes.paragraph;
      if (!inner || !/List$/.test(inner.type.name)) tr.insert(at + 1, paragraph.create());
      // The inner list takes the place of a list that held nothing else, and stays the kind of list it was.
      else if (item.childCount === 1 && tr.doc.resolve(at).parent.childCount === 1)
        tr.step(new ReplaceAroundStep(at - 1, end + 1, at + 1, end - 1, Slice.empty, 0, true));
      // Its items become items of the list around it.
      else if (item.childCount === 1) tr.step(new ReplaceAroundStep(at, end, at + 2, end - 2, Slice.empty, 0, true));
      // The same, and what else the item held stays an item after them.
      else {
        const rest = item.type.create(item.attrs, item.child(1).type === paragraph ? null : paragraph.create());
        tr.step(new ReplaceAroundStep(at, at + 1 + inner.nodeSize, at + 2, at + inner.nodeSize, new Slice(Fragment.from(rest), 0, 1), 0, true));
      }
    }
    // The table library's repair: rows are evened out with empty cells, spans that reach past the cut are trimmed. With
    // merged cells one round can uncover the next gap.
    for (let round = 0; round < 9; round++)
      for (const step of fixTables(EditorState.create({ doc: tr.doc }))?.steps ?? []) tr.step(step);
  } catch (error) {
    console.error("Piece not mended", error);
    return null;
  }
  return saves(tr.doc) ? tr : null;
}

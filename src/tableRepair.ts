import { getSchema, type JSONContent } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { EditorState, type Transaction } from "@tiptap/pm/state";
import { fixTables } from "@tiptap/pm/tables";
import { documentExtensions } from "./editor/extensions";
import { repairTables, tableIsValid } from "./editor/tables";
import { migrateLegacyCommentAnchor, resolveCommentAnchor, withCommentRevisions } from "./editor/commentAnchors";
import { TableShapeError, textOf, validateProject, type Project } from "./model";

// OW-2 (owner, 2026-12-16): a stored project refused only because a table's grid does not fit opens with that grid
// completed, after the untouched original is kept as a snapshot (storage.open). Nothing here writes anything.

/** The snapshot that keeps a project as it was before its tables were repaired on opening. */
export const TABLE_REPAIR_SNAPSHOT = "Before repairing a table";

const schema = getSchema(documentExtensions());
const isCell = (n: PMNode) => n.type.spec.tableRole === "cell" || n.type.spec.tableRole === "header_cell";
/** Spans and widths the table library can lay out safely (the native save's own ranges). */
const spanInRange = (v: unknown) => v == null || (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 50);
const widthsInRange = (w: unknown) =>
  w == null || (Array.isArray(w) && w.length <= 50 && w.every((n) => typeof n === "number" && n >= 0 && n <= 100_000));

function tables(doc: PMNode): PMNode[] {
  const found: PMNode[] = [];
  doc.descendants((n) => {
    if (n.type.name === "table") found.push(n);
    return n.type.name !== "table" && !n.isTextblock;
  });
  return found;
}

/** Every text (with its formatting) and every leaf (picture, note mark, break, rule) in reading order. */
function writing(doc: PMNode): string {
  const parts: unknown[] = [];
  doc.descendants((n) => {
    if (n.isText) parts.push([n.text, n.marks.map((m) => m.toJSON())]);
    else if (n.isLeaf) parts.push([n.type.name, n.attrs]);
  });
  return JSON.stringify(parts);
}

/**
 * The repair of one section: the table library's fixTables when every span and width is in range (it adds the
 * missing cells and trims spans that overlap or run past the last row, so merges are kept), else tables.ts's
 * repairTables (bad widths dropped, spans back to 1, short rows padded). Accepted only when every table is then
 * valid and every word, mark and picture is where it was; otherwise null.
 */
function repairDoc(doc: PMNode): { tr: Transaction; count: number } | null {
  const bad = tables(doc).filter((t) => !tableIsValid(t));
  if (!bad.length) return null;
  const inRange = bad.every((t) => {
    let ok = true;
    t.descendants((n) => {
      if (isCell(n) && !(spanInRange(n.attrs.colspan) && spanInRange(n.attrs.rowspan) && widthsInRange(n.attrs.colwidth))) ok = false;
      return ok && !n.isTextblock;
    });
    return ok;
  });
  const state = EditorState.create({ doc });
  for (const attempt of inRange ? [fixTables, repairTables] : [repairTables]) {
    let tr: Transaction | null | undefined;
    try {
      tr = attempt(state);
    } catch {
      continue;
    }
    if (tr && tables(tr.doc).every(tableIsValid) && writing(tr.doc) === writing(doc)) return { tr, count: bad.length };
  }
  return null;
}

/**
 * The stored content with each table the repair changed swapped for its repaired copy, everything else kept as it
 * was stored (so the history compare shows only the table); null if the two do not line up.
 */
function splice(content: JSONContent, before: PMNode, after: PMNode): JSONContent | null {
  const [was, now] = [tables(before), tables(after)];
  if (was.length !== now.length) return null;
  let i = 0;
  const walk = (node: JSONContent): JSONContent => {
    if (node.type === "table") {
      const k = i++;
      return was[k].eq(now[k]) ? node : now[k].toJSON();
    }
    return node.content ? { ...node, content: node.content.map(walk) } : node;
  };
  const spliced = walk(content);
  return i === now.length && schema.nodeFromJSON(spliced).eq(after) ? spliced : null;
}

/**
 * Comments the repair detached (repairTables replaces a whole table) are put back on their words when the quote is found
 * exactly once. Only those that stood on them before: with an older section under them, the quote is another sentence's.
 */
function reattach(before: Project, after: Project, entryId: string, old: PMNode, doc: PMNode): Project {
  const revision = after.entries.find((e) => e.id === entryId)?.contentRevision ?? 0;
  let changed = false;
  const annotations = after.annotations?.map((a, i) => {
    const was = before.annotations?.[i];
    if (a.entryId !== entryId || was?.id !== a.id || !resolveCommentAnchor(was, old) || a.anchor?.status === "attached") return a;
    const found = migrateLegacyCommentAnchor({ ...a, anchor: undefined }, doc, revision);
    if (found.anchor?.status !== "attached") return a;
    changed = true;
    return found;
  });
  return changed ? { ...after, annotations } : after;
}

/**
 * A repaired copy of a project that validateProject refuses only for a table grid (TableShapeError), as the next
 * revision, with the repaired sections' titles and the number of tables; null for any other refusal, a valid
 * project, or a repair that would not keep every word. `stored` is never changed.
 */
export function repairProjectTables(stored: Project): { project: Project; sections: string[]; tables: number } | null {
  try {
    validateProject(structuredClone(stored));
    return null;
  } catch (refusal) {
    if (!(refusal instanceof TableShapeError)) return null;
  }
  let project = structuredClone(stored);
  const sections: string[] = [];
  let count = 0;
  // OW-7: a private copy, since the repaired content shares its unchanged nodes with it and validation cleans them in place.
  for (const e of structuredClone(stored).entries) {
    const doc = schema.nodeFromJSON(e.content);
    const repair = repairDoc(doc);
    if (!repair) continue;
    const content = splice(e.content, doc, repair.tr.doc);
    if (!content) return null;
    const next = { ...project, entries: project.entries.map((x) => (x.id === e.id ? { ...x, content, text: textOf(content) } : x)) };
    project = reattach(project, withCommentRevisions(project, next, { entryId: e.id, transaction: repair.tr }), e.id, doc, repair.tr.doc);
    sections.push(e.title);
    count += repair.count;
  }
  project = { ...project, revision: stored.revision + 1 };
  try {
    validateProject(project);
  } catch {
    return null;
  }
  return sections.length ? { project, sections, tables: count } : null;
}

/** The one sentence the writer sees after opening a repaired project (or restoring one: `kept` names the version). */
export function tableRepairNotice(sections: string[], tables = sections.length, kept = TABLE_REPAIR_SNAPSHOT): string {
  const names = sections.map((title) => `“${title}”`);
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
  return `Repaired ${tables > 1 ? "tables" : "a table"} in ${list} -- the earlier version is kept in Snapshots & history as “${kept}”.`;
}

/**
 * OW-5. A version about to be restored (whole, or the project a section or passage restore would leave) whose
 * only fault is a table's grid, with that grid repaired as on opening, and the sentence to show; null when there
 * is nothing to repair or another fault (the restore then goes ahead exactly as before). `kept` is the version's name.
 */
export function repairForRestore(target: Project, kept: string): { project: Project; notice: string } | null {
  const repair = repairProjectTables(target);
  return repair && { project: { ...repair.project, revision: target.revision }, notice: tableRepairNotice(repair.sections, repair.tables, kept) };
}

/** True when two copies of a project hold the same data, whatever the order of their keys. */
export function sameProject(a: unknown, b: unknown): boolean {
  const canonical = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(canonical)
      : v && typeof v === "object"
        ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical((v as Record<string, unknown>)[k])]))
        : v;
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}

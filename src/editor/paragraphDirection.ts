import { Extension } from "@tiptap/core";
import type { Node as ProseNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

// FX-16: a paragraph or heading that holds a right-to-left letter is drawn with dir="auto", so a Hebrew or Arabic
// paragraph reads right to left and a Latin one left to right, each by its own first strong letter. A paragraph
// with no such letter is left alone: dir="auto" would resolve it to ltr, which it already is (nothing above the
// editor sets a direction), so a Latin document carries no decoration at all and typing in it costs nothing.
// Display only: a decoration is not an attribute of the document, so saved content, imports and every export are
// unchanged, and nothing enters either undo stack. Code blocks are left alone.

// Any letter that can be strong right to left, or a mark that makes text so: Hebrew, Arabic, Syriac, Thaana, NKo,
// Samaritan, Mandaic and the Arabic extensions; their presentation forms; RLM, RLE, RLO, RLI; and the
// right-to-left blocks beyond the first plane. A superset: the browser still decides by the first strong letter.
const RIGHT_TO_LEFT = /[֐-ࣿיִ-﷿ﹰ-﻿‏‫‮⁧\u{10800}-\u{10FFF}\u{1E800}-\u{1EFFF}]/u;

const isDirected = (node: ProseNode) => node.type.name === "paragraph" || node.type.name === "heading";

/** The decorations for every paragraph and heading between `from` and `to` (the whole document by default). */
function decorationsBetween(doc: ProseNode, from = 0, to = doc.content.size): Decoration[] {
  const decorations: Decoration[] = [];
  doc.nodesBetween(from, to, (node, pos) => {
    if (!isDirected(node)) return true;
    if (RIGHT_TO_LEFT.test(node.textContent)) decorations.push(Decoration.node(pos, pos + node.nodeSize, { dir: "auto" }));
    return false;
  });
  return decorations;
}

export function directionDecorations(doc: ProseNode): DecorationSet {
  return DecorationSet.create(doc, decorationsBetween(doc));
}

/** The span of the new document that the transaction's steps touched, widened to whole top-level blocks. */
function changedBlocks(tr: Transaction): { from: number; to: number } | null {
  let from = Infinity;
  let to = -Infinity;
  tr.mapping.maps.forEach((map, i) => {
    const rest = tr.mapping.slice(i + 1);
    map.forEach((_oldStart, _oldEnd, start, end) => {
      from = Math.min(from, rest.map(start, -1));
      to = Math.max(to, rest.map(end, 1));
    });
  });
  if (from > to) return null;
  const doc = tr.doc;
  const $from = doc.resolve(Math.max(0, Math.min(from, doc.content.size)));
  const $to = doc.resolve(Math.max(0, Math.min(to, doc.content.size)));
  return { from: $from.depth > 0 ? $from.before(1) : $from.pos, to: $to.depth > 0 ? $to.after(1) : $to.pos };
}

/**
 * The old set mapped through the transaction, with only the changed top-level blocks worked out again. Whole
 * blocks, not only the steps' own ranges: a wrap or lift moves paragraphs without touching their text, and the
 * mapped decorations of moved paragraphs would sit at the wrong level of the set.
 */
function nextDecorations(tr: Transaction, old: DecorationSet): DecorationSet {
  const mapped = old.map(tr.mapping, tr.doc);
  const span = changedBlocks(tr);
  if (!span) return mapped;
  const stale = mapped.find(span.from, span.to).filter((d) => d.from >= span.from && d.to <= span.to);
  const fresh = decorationsBetween(tr.doc, span.from, span.to);
  // Typing inside a right-to-left paragraph leaves its mapped decoration right: keep the set as mapped.
  if (stale.length === fresh.length && stale.every((d, i) => d.from === fresh[i].from && d.to === fresh[i].to)) return mapped;
  return mapped.remove(stale).add(tr.doc, fresh);
}

const key = new PluginKey<DecorationSet>("paragraphDirection");

export const ParagraphDirection = Extension.create({
  name: "paragraphDirection",
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key,
        state: {
          init: (_config, state) => directionDecorations(state.doc),
          // Kept as it is when the document does not change (a selection or scroll changes nothing).
          apply: (tr, old) => (tr.docChanged ? nextDecorations(tr, old) : old),
        },
        props: { decorations: (state) => key.getState(state) },
      }),
    ];
  },
});

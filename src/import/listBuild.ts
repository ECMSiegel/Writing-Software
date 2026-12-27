// Lists from flat list lines, each with its level: used by the Word import and by a paste from Word.
import type { JSONContent } from "@tiptap/react";

export type ListItemAcc = {
  kind: "ordered" | "bullet";
  ilvl: number;
  /** First number of an ordered list (Word's start value); 1 when absent. */
  start?: number;
  paragraph: JSONContent;
  /** Which count of the file an ordered item's number comes from (Word import): another one begins another list. */
  list?: string;
  /** A later paragraph of the item before it, at that item's level; never the first of the lines. */
  continued?: true;
};

export function buildNestedList(items: ListItemAcc[]): JSONContent[] {
  const rootLists: JSONContent[] = [];
  type StackEntry = {
    ilvl: number;
    kind: "ordered" | "bullet";
    listNode: JSONContent;
    currentListItem: JSONContent;
    list?: string;
  };
  const stack: StackEntry[] = [];

  for (const item of items) {
    if (item.continued && stack.length) {
      while (stack.length > 1 && stack[stack.length - 1].ilvl > item.ilvl) stack.pop();
      stack[stack.length - 1].currentListItem.content!.push(item.paragraph);
      continue;
    }
    while (stack.length > 0 && stack[stack.length - 1].ilvl > item.ilvl) {
      stack.pop();
    }

    const listItem: JSONContent = { type: "listItem", content: [item.paragraph] };
    const top = stack.at(-1);
    const sameLevel = top?.ilvl === item.ilvl;
    if (sameLevel && top.kind === item.kind && top.list === item.list) {
      top.listNode.content!.push(listItem);
      top.currentListItem = listItem;
      continue;
    }
    const listNode: JSONContent = { type: item.kind === "ordered" ? "orderedList" : "bulletList", content: [listItem] };
    if (item.kind === "ordered") listNode.attrs = { start: item.start ?? 1 };
    // Another list at the same level takes the place of the one there.
    if (sameLevel) stack.pop();
    const parent = stack.at(-1);
    if (parent) parent.currentListItem.content!.push(listNode);
    else rootLists.push(listNode);
    stack.push({ ilvl: item.ilvl, kind: item.kind, listNode, currentListItem: listItem, list: item.list });
  }

  return rootLists;
}

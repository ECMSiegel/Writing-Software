// Lists from flat list lines, each with its level: used by the Word import and by a paste from Word.
import type { JSONContent } from "@tiptap/react";

export type ListItemAcc = {
  kind: "ordered" | "bullet";
  ilvl: number;
  /** First number of an ordered list (Word's start value); 1 when absent. */
  start?: number;
  paragraph: JSONContent;
};

export function buildNestedList(items: ListItemAcc[]): JSONContent[] {
  if (items.length === 0) return [];

  const rootLists: JSONContent[] = [];
  type StackEntry = {
    ilvl: number;
    kind: "ordered" | "bullet";
    listNode: JSONContent;
    currentListItem: JSONContent | null;
  };
  const stack: StackEntry[] = [];

  for (const item of items) {
    while (stack.length > 0 && stack[stack.length - 1].ilvl > item.ilvl) {
      stack.pop();
    }

    if (stack.length === 0) {
      const listNode: JSONContent = {
        type: item.kind === "ordered" ? "orderedList" : "bulletList",
        content: [],
      };
      if (item.kind === "ordered") listNode.attrs = { start: item.start ?? 1 };
      const listItem: JSONContent = {
        type: "listItem",
        content: [item.paragraph],
      };
      listNode.content!.push(listItem);
      rootLists.push(listNode);
      stack.push({
        ilvl: item.ilvl,
        kind: item.kind,
        listNode,
        currentListItem: listItem,
      });
    } else {
      const top = stack[stack.length - 1];
      if (top.ilvl === item.ilvl) {
        if (top.kind === item.kind) {
          const listItem: JSONContent = {
            type: "listItem",
            content: [item.paragraph],
          };
          top.listNode.content!.push(listItem);
          top.currentListItem = listItem;
        } else {
          const listNode: JSONContent = {
            type: item.kind === "ordered" ? "orderedList" : "bulletList",
            content: [],
          };
          if (item.kind === "ordered") listNode.attrs = { start: item.start ?? 1 };
          const listItem: JSONContent = {
            type: "listItem",
            content: [item.paragraph],
          };
          listNode.content!.push(listItem);

          if (stack.length === 1) {
            stack.pop();
            rootLists.push(listNode);
            stack.push({
              ilvl: item.ilvl,
              kind: item.kind,
              listNode,
              currentListItem: listItem,
            });
          } else {
            stack.pop();
            const parent = stack[stack.length - 1];
            parent.currentListItem!.content!.push(listNode);
            stack.push({
              ilvl: item.ilvl,
              kind: item.kind,
              listNode,
              currentListItem: listItem,
            });
          }
        }
      } else {
        const listNode: JSONContent = {
          type: item.kind === "ordered" ? "orderedList" : "bulletList",
          content: [],
        };
        if (item.kind === "ordered") listNode.attrs = { start: item.start ?? 1 };
        const listItem: JSONContent = {
          type: "listItem",
          content: [item.paragraph],
        };
        listNode.content!.push(listItem);
        if (top.currentListItem) {
          top.currentListItem.content!.push(listNode);
        } else {
          top.listNode.content!.push(listNode);
        }
        stack.push({
          ilvl: item.ilvl,
          kind: item.kind,
          listNode,
          currentListItem: listItem,
        });
      }
    }
  }

  return rootLists;
}

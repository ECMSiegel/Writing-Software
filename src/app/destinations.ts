/** Where the app is: the text, a side panel or a page. Open, so a later card can add one. */
export type Destination =
  | "manuscript"
  | "fragment-editor"
  | "fragments"
  | "research"
  | "bibliography"
  | "contents"
  | "comments"
  | "history"
  | "read"
  | (string & {});

/** True for the destinations drawn as a side panel beside the text. */
export function isAside(d: string): boolean {
  return d === "fragments" || d === "research";
}

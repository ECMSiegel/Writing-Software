import type { Entry } from "../model";

type FragmentLabelEntry = Pick<Entry, "kind" | "title" | "text">;

function collapsedText(entry: FragmentLabelEntry) {
  return entry.text.trim().split(/\s+/).join(" ");
}

function collapsedTitle(entry: FragmentLabelEntry) {
  return entry.title.trim().split(/\s+/).join(" ");
}

function hasAutomaticTitle(entry: FragmentLabelEntry) {
  if (entry.kind !== "fragment") return false;
  const text = collapsedText(entry);
  const title = collapsedTitle(entry);
  return text.startsWith(title) && text.length > title.length;
}

export function fragmentLabel(entry: FragmentLabelEntry): string {
  return hasAutomaticTitle(entry) ? `${entry.title}…` : entry.title;
}

export function fragmentRest(entry: FragmentLabelEntry): string {
  const text = collapsedText(entry);
  if (entry.kind === "fragment" && text === collapsedTitle(entry)) return "";
  return hasAutomaticTitle(entry) ? text.slice(collapsedTitle(entry).length).trim() : text;
}

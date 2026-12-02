import markdown from "../../docs/changelog.md?raw";

/** Drop markdown markers so the notes read as plain text: keep the words and a link's text. */
const plain = (text: string) =>
  text.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/`([^`]*)`/g, "$1");

/** Return the text under a single version heading from the changelog shipped with the app. */
export function changelogSection(version: string, contents = markdown): string | null {
  const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`^##\\s+${escaped}\\s*$`, "m").exec(contents);
  if (!match) return null;
  const start = match.index + match[0].length;
  const next = contents.slice(start).search(/^##\s+/m);
  const text = contents.slice(start, next < 0 ? undefined : start + next).trim();
  return plain(text) || null;
}

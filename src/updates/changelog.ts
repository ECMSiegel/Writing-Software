import markdown from "../../docs/changelog.md?raw";

/** Drop markdown markers so the notes read as plain text: keep the words and a link's text. */
const plain = (text: string) =>
  text.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/`([^`]*)`/g, "$1");

/** The raw markdown under a single version heading. */
function rawSection(version: string, contents: string): string | null {
  const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`^##\\s+${escaped}\\s*$`, "m").exec(contents);
  if (!match) return null;
  const start = match.index + match[0].length;
  const next = contents.slice(start).search(/^##\s+/m);
  return contents.slice(start, next < 0 ? undefined : start + next).trim();
}

/** Return the text under a single version heading from the changelog shipped with the app. */
export function changelogSection(version: string, contents = markdown): string | null {
  const text = rawSection(version, contents);
  return text === null ? null : plain(text) || null;
}

/** The bullet lines under a "### Highlights" heading inside that version's section, or null when there are none. */
export function changelogHighlights(version: string, contents = markdown): string[] | null {
  const section = rawSection(version, contents);
  if (section === null) return null;
  const heading = /^###\s+Highlights\s*$/m.exec(section);
  if (!heading) return null;
  const after = section.slice(heading.index + heading[0].length);
  const next = after.search(/^###?\s+/m);
  const body = next < 0 ? after : after.slice(0, next);
  const lines = body
    .split("\n")
    .map((line) => /^\s*[-*]\s+(.*)$/.exec(line)?.[1])
    .filter((line): line is string => !!line)
    .map((line) => plain(line).trim())
    .filter(Boolean);
  return lines.length ? lines : null;
}

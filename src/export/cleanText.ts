import type { JSONContent } from "@tiptap/react";
import type { ExportProject } from "./document";

// Signs that show nothing on the page and that XML 1.0 cannot hold (one of them and Word opens no page of the file),
// or that no font draws. The four that part lines or pages in other programs become a line break, the rest go.
const ANY = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u2028\u2029\uFFFE\uFFFF]/;
const DROPPED = /[\u0000-\u0008\u000E-\u001F\uFFFE\uFFFF]/g;
const PARTING = /[\u000B\u000C\u2028\u2029]+/;

const plain = (value: string, parting: string) => value.replace(DROPPED, "").split(PARTING).join(parting);

/** A text of the page: a line break node where a sign parted it, but none at the edge of its paragraph. */
function pieces(node: JSONContent, first: boolean, last: boolean): JSONContent[] {
  const lines = node.text!.replace(DROPPED, "").split(PARTING);
  if (first && !lines[0]) lines.shift();
  if (last && !lines.at(-1)) lines.pop();
  const rest = clean(node) as JSONContent; // its marks too: a link's address may hold a sign
  return lines.flatMap((text, i) => [...(i ? [{ type: "hardBreak" }] : []), ...(text ? [{ ...rest, text }] : [])]);
}

function clean(value: unknown, code = false): unknown {
  if (typeof value === "string") return ANY.test(value) ? plain(value, code ? "\n" : " ") : value;
  if (Array.isArray(value)) {
    const next = value.flatMap((item, i) =>
      !code && item?.type === "text" && typeof item.text === "string" && ANY.test(item.text)
        ? pieces(item, i === 0, i === value.length - 1)
        : [clean(item, code)],
    );
    return next.length === value.length && next.every((item, i) => item === value[i]) ? value : next;
  }
  if (!value || typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype) return value;
  const inCode = code || (value as JSONContent).type === "codeBlock";
  let changed = false;
  const entries = Object.entries(value).map(([key, item]) => {
    const next = clean(item, inCode);
    changed ||= next !== item;
    return [key, next];
  });
  return changed ? Object.fromEntries(entries) : value;
}

/** The project as an export may print it. The stored one is never changed, and one with nothing to clean is given back itself. */
export const cleanText = (project: ExportProject): ExportProject => clean(project) as ExportProject;

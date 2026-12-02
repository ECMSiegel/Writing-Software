import { decodeEntities } from "./lookup";
import { createPendingPageCopy } from "../assets/assets";
import { storage } from "../storage";

const rawText = new Set(["script", "style", "noscript", "template"]);
const blocks = new Set(
  "address article aside blockquote br dd div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr li main nav ol p pre section table tbody td tfoot th thead tr ul".split(" "),
);
const isLetter = (c: string) => (c >= "a" && c <= "z") || (c >= "A" && c <= "Z");

/** Index just past the ">" that ends the tag starting at `from`, or -1. One pass; quotes count only after "=". */
function tagEnd(html: string, from: number): number {
  let quote = "";
  let last = "";
  for (let i = from; i < html.length; i++) {
    const c = html[i];
    if (quote) {
      if (c === quote) quote = "";
    } else if (c === ">") return i + 1;
    else if ((c === '"' || c === "'") && last === "=") quote = c;
    if (c > " ") last = c;
  }
  return -1;
}

/**
 * Extracts readable text only; stored source HTML is never rendered by the app.
 * One linear pass (no backtracking), so a hostile page cannot stall it. Scripts, styles, comments and every
 * tag (with its attributes, event handlers, forms, meta refresh and resource addresses) are dropped.
 */
export function readablePage(html: string): string {
  const lower = html.toLowerCase();
  let out = "";
  let from = 0; // start of text not yet copied to `out`
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (lt < 0) break;
    const next = html[lt + 1] ?? "";
    const comment = html.startsWith("<!--", lt);
    if (!comment && !isLetter(next) && next !== "/" && next !== "!" && next !== "?") { i = lt + 1; continue; } // a bare "<" is text
    out += html.slice(from, lt);
    if (comment) {
      const end = html.indexOf("-->", lt + 4);
      i = from = end < 0 ? html.length : end + 3;
      continue;
    }
    const end = tagEnd(html, lt + 1);
    if (end < 0) { i = from = html.length; break; } // an unfinished tag at the end of the page is dropped, as browsers do
    const name = /^<\/?([a-z][a-z0-9]*)/.exec(lower.slice(lt, lt + 40))?.[1] ?? "";
    i = end;
    if (name && next !== "/" && rawText.has(name)) {
      const close = lower.indexOf("</" + name, i);
      const closeEnd = close < 0 ? -1 : tagEnd(html, close + 2);
      i = closeEnd < 0 ? html.length : closeEnd;
    } else if (blocks.has(name)) out += "\n";
    from = i;
  }
  out += html.slice(from);
  return decodeEntities(out)
    .replace(/\r\n?/g, "\n")
    .replace(/[\t\f\v ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function keepPageCopy(
  projectId: string,
  sourceId: string,
  html: string,
  fetchedAt = new Date().toISOString(),
): Promise<{ assetId: string; fetchedAt: string }> {
  const date = new Date(fetchedAt);
  if (!projectId.trim() || !sourceId.trim() || !Number.isFinite(date.getTime()))
    throw new Error("A project, source, and valid fetch date are required.");
  const asset = await createPendingPageCopy(html);
  const savedAt = date.toISOString();
  await storage.stagePageCopy(projectId, sourceId, asset);
  return { assetId: asset.id, fetchedAt: savedAt };
}

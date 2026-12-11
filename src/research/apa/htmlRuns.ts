import type { CitationPart } from "../chicago/types";

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decode(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(+d))
    .replace(/&([a-z]+);/gi, (all, name: string) => ENTITIES[name.toLowerCase()] ?? all)
    .replace(/ /g, " ");
}

/**
 * The engine's HTML output as runs of text with an italic flag. Reads <i>, a span that turns italics off inside italics
 * (`font-style:normal`) or on (`font-style:italic`), and entities; every other tag is looked through. The result is trimmed.
 */
export function htmlToRuns(html: string): CitationPart[] {
  const runs: CitationPart[] = [];
  const stack: boolean[] = [false];
  for (const token of html.split(/(<[^>]+>)/)) {
    if (!token) continue;
    if (token.startsWith("<")) {
      const closing = token.startsWith("</");
      const name = /^<\/?\s*([a-z0-9]+)/i.exec(token)?.[1]?.toLowerCase() ?? "";
      if (closing) {
        if (stack.length > 1) stack.pop();
      } else if (name === "br" || name === "hr" || name === "img" || token.endsWith("/>")) {
        // Nothing to close.
      } else if (name === "i" || name === "em") {
        stack.push(true);
      } else if (name === "span" && /font-style:\s*normal/.test(token)) {
        stack.push(false);
      } else if (name === "span" && /font-style:\s*italic/.test(token)) {
        stack.push(true);
      } else {
        stack.push(stack[stack.length - 1]);
      }
      continue;
    }
    const text = decode(token);
    if (!text) continue;
    const italic = stack[stack.length - 1];
    const last = runs[runs.length - 1];
    if (last && !!last.italic === italic) last.text += text;
    else runs.push(italic ? { text, italic: true } : { text });
  }
  if (runs.length) {
    runs[0].text = runs[0].text.replace(/^\s+/, "");
    runs[runs.length - 1].text = runs[runs.length - 1].text.replace(/\s+$/, "");
  }
  return runs.filter((run) => run.text !== "");
}

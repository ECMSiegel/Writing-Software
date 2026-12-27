// Raised and lowered words in Markdown: <sup> and <sub>, and no other HTML. Both Markdown importers read them here.
import type { MarkdownIt, Token } from "markdown-it";

/** Takes the four tags as `script_tag` tokens. Escapes and code spans are read first, so a tag in either stays words. */
export function readScriptTags(md: MarkdownIt): MarkdownIt {
  md.inline.ruler.after("backticks", "script_tag", (state, silent) => {
    const tag = /^<\/?su[bp]>/.exec(state.src.slice(state.pos, state.pos + 6))?.[0];
    if (!tag) return false;
    if (!silent) state.push("script_tag", "", 0).content = tag;
    state.pos += tag.length;
    return true;
  });
  return md;
}

/** The tags of one line that have a partner; any other is words. */
export function pairedTags(tokens: Token[]): Set<Token> {
  const open: Token[] = [];
  const paired = new Set<Token>();
  for (const token of tokens) {
    if (token.type === "softbreak" || token.type === "hardbreak") open.length = 0;
    else if (token.type !== "script_tag") continue;
    else if (token.content[1] !== "/") open.push(token);
    else {
      const at = open.map((o) => o.content).lastIndexOf(token.content.replace("/", ""));
      if (at >= 0) {
        paired.add(open[at]).add(token);
        open.length = at;
      }
    }
  }
  return paired;
}

export const scriptMark = (tag: string) => (tag.includes("sup") ? "superscript" : "subscript");

/** A piece of text takes at most one of the two, the inner one. Code takes neither: it allows no other mark. */
export function oneScript<M extends { type: string }>(marks: M[]): M[] {
  const script = (mark: M) => mark.type === "superscript" || mark.type === "subscript";
  const inner = marks.some((mark) => mark.type === "code") ? undefined : marks.filter(script).at(-1);
  return marks.filter((mark) => !script(mark) || mark === inner);
}

/** What one piece of text may carry: each mark once, and beside code none, but a link's address before the code face. */
export function allowedMarks<M extends { type: string }>(marks: M[]): M[] {
  const code = marks.some((mark) => mark.type === "code");
  const link = marks.some((mark) => mark.type === "link");
  const kept = code ? marks.filter((mark) => (link ? mark.type !== "code" : mark.type === "code")) : marks;
  return [...new Map(oneScript(kept).map((mark) => [mark.type, mark])).values()];
}

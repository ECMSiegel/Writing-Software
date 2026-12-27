import MarkdownIt, { type Token } from "markdown-it";
import { newProject, textOf, validateProject, type Project } from "../model";
import { emptyResearch } from "../research/types";
import { parseMarkdownNotes } from "./markdownNotes";
import { allowedMarks, pairedTags, readScriptTags, scriptMark } from "./scriptTags";
import { cutAtPictures } from "./htmlImport";
import { strictText, titleFromFilename } from "./importLimits";
import type { JSONContent } from "@tiptap/react";

export const MAX_MANUSCRIPT_BYTES = 5 * 1024 * 1024;
const markdown = readScriptTags(new MarkdownIt({ html: false, linkify: false, typographer: false }).disable("table"));
export type ManuscriptPreview = { project: Project; warnings: string[]; format: "Markdown" | "Plain text"; filename: string };
/** Last matching index; avoids a runtime dependency on Array.prototype.findLastIndex. */
function lastIndexWhere(items: readonly { type: string }[], match: (type: string) => boolean) {
  for (let at = items.length - 1; at >= 0; at--) if (match(items[at].type)) return at;
  return -1;
}
/** What a picture in the text becomes: a node of its own, or words. */
type Picture = (token: Token) => JSONContent | string;
const BR = /<\s*br\s*\/?>/i;

/** A table cell's one line, parted where it says `<br>`. */
function cellLines(tokens: Token[]): Token[][] {
  const lines: Token[][] = [[]];
  for (const token of tokens) {
    if (token.type !== "text" || !BR.test(token.content)) {
      lines.at(-1)!.push(token);
      continue;
    }
    token.content.split(BR).forEach((part, i) => {
      if (i) lines.push([]);
      if (part) lines.at(-1)!.push(Object.assign(new (token.constructor as new (type: string, tag: string, nesting: number) => Token)("text", "", 0), { content: part }));
    });
  }
  return lines;
}

/** A paragraph or heading with pictures among its words: each picture is a block of its own beside them. */
function besidePictures(block: JSONContent): JSONContent[] {
  const run = block.content ?? [];
  const isPicture = (node: JSONContent) => node.type === "image";
  if (!run.some(isPicture)) return [block];
  if (block.type === "paragraph") return cutAtPictures(run);
  const words = run.filter((node) => !isPicture(node));
  return [...(words.some((node) => node.text?.trim()) ? [{ ...block, content: words }] : []), ...run.filter(isPicture)];
}

/** Markdown's tokens as the editor's document, however deep lists and quotes go. Both Markdown importers read here. */
export function readMarkdownTokens(tokens: Token[], warn: (warning: string) => void, picture: Picture): JSONContent {
  const marks: Record<string, string> = { strong: "bold", em: "italic", s: "strike" };
  function inline(tokens: Token[]): JSONContent[] {
    const result: JSONContent[] = [];
    const active: { type: string; attrs?: Record<string, unknown> }[] = [];
    const pushText = (value: string, extra?: { type: string }) => {
      if (value) result.push({ type: "text", text: value, marks: allowedMarks([...active, ...(extra ? [extra] : [])]) });
    };
    const paired = pairedTags(tokens);
    for (const t of tokens) {
      const kind = t.type.replace(/_(open|close)$/, "");
      if (marks[kind] && t.nesting) {
        if (t.nesting === 1) active.push({ type: marks[kind] });
        else { const at = lastIndexWhere(active, (type) => type === marks[kind]); if (at >= 0) active.splice(at, 1); }
      } else if (t.type === "script_tag") {
        if (!paired.has(t)) pushText(t.content);
        else if (t.content[1] !== "/") active.push({ type: scriptMark(t.content) });
        else active.splice(lastIndexWhere(active, (type) => type === scriptMark(t.content)), 1);
      } else if (t.type === "link_open") {
        const href = String(t.attrGet("href") ?? "");
        if (/^(https?:|mailto:)/i.test(href)) active.push({ type: "link", attrs: { href, title: t.attrGet("title") } });
        else { active.push({ type: "unsupportedLink" }); warn("Relative or unsupported links are retained as text."); }
      } else if (t.type === "link_close") {
        const at = lastIndexWhere(active, (type) => type === "link" || type === "unsupportedLink");
        if (at >= 0) active.splice(at, 1);
      } else if (t.type === "image") {
        const image = picture(t);
        if (typeof image === "string") pushText(image);
        else result.push(image);
      } else if (t.type === "hardbreak" || t.type === "softbreak") result.push({ type: "hardBreak" });
      else if (t.type === "code_inline") pushText(t.content, { type: "code" });
      else if (t.type === "text" || t.type === "html_inline") pushText(t.content);
      else if (t.content) { pushText(t.content); warn("Unsupported content is retained as text."); }
    }
    return result.map((n) => n.marks ? { ...n, marks: n.marks.filter((m) => m.type !== "unsupportedLink") } : n);
  }
  const doc: JSONContent = { type: "doc", content: [] };
  const stack: JSONContent[] = [doc];
  const add = (node: JSONContent) => stack.at(-1)!.content!.push(node);
  const types: Record<string, string> = { paragraph: "paragraph", heading: "heading", bullet_list: "bulletList", ordered_list: "orderedList", list_item: "listItem", blockquote: "blockquote", table: "table", tr: "tableRow", th: "tableHeader", td: "tableCell" };
  const cell = (node: JSONContent) => node.type === "tableCell" || node.type === "tableHeader";
  for (const token of tokens) {
    const kind = token.type.replace(/_(open|close)$/, "");
    if (types[kind] && token.nesting === 1) {
      const node: JSONContent = { type: types[kind], content: [] };
      if (kind === "heading") node.attrs = { level: Number(token.tag.slice(1)) };
      if (kind === "ordered_list") node.attrs = { start: Number(token.attrGet("start") ?? 1) };
      if (cell(node)) node.attrs = { colspan: 1, rowspan: 1 };
      add(node); stack.push(node);
    } else if (types[kind] && token.nesting === -1) {
      const node = stack.pop()!;
      // What the editor needs: an item opens with a paragraph, and a quote or a cell holds a block.
      if (node.type === "listItem" && node.content![0]?.type !== "paragraph") node.content!.unshift({ type: "paragraph" });
      if ((node.type === "blockquote" || cell(node)) && !node.content!.length) node.content!.push({ type: "paragraph" });
      if (node.type === "paragraph" || node.type === "heading") stack.at(-1)!.content!.splice(-1, 1, ...besidePictures(node));
    } else if (token.type === "inline") {
      // One by one: as arguments of one call a very long paragraph's pieces are more than the engine takes.
      if (!cell(stack.at(-1)!)) for (const node of inline(token.children ?? [])) add(node);
      else for (const line of cellLines(token.children ?? [])) for (const node of besidePictures({ type: "paragraph", content: inline(line) })) add(node);
    } else if (token.type === "fence" || token.type === "code_block") {
      const text = token.content.replace(/\n$/, ""); // the line end before the closing fence is the file's
      add({ type: "codeBlock", attrs: { language: token.info.split(/\s/)[0] || null }, content: text ? [{ type: "text", text }] : [] });
    } else if (token.type === "hr") add({ type: "horizontalRule" });
    else if (token.content) { add({ type: "paragraph", content: [{ type: "text", text: token.content }] }); warn("Unsupported content is retained as text."); }
  }
  if (!doc.content?.length) doc.content = [{ type: "paragraph" }];
  return doc;
}
function markdownDocument(text: string, warnings: Set<string>): JSONContent {
  const warn = (warning: string) => warnings.add(warning);
  const doc = readMarkdownTokens(markdown.parse(text, {}), warn, (t) => {
    warn("Images are retained as Markdown text; no image is fetched.");
    return `![${t.content}](${t.attrGet("src") ?? ""})`;
  });
  if (/<\/?[a-z][^>]*>/i.test(text.replace(/<\/?su[bp]>/g, ""))) warnings.add("HTML is kept as text and never run, but for <sup> and <sub>: they raise and lower the words between them.");
  if (/^\s*\|?.+\|.+\n\s*\|?\s*:?-{3,}/m.test(text)) warnings.add("Tables are retained as literal Markdown text.");
  return doc;
}
function inspectText(text: string, filename: string): ManuscriptPreview {
  const warnings = new Set<string>();
  const project = newProject(titleFromFilename(filename, /\.(txt|md|markdown)$/i));
  const normalized = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const isMarkdown = /\.(md|markdown)$/i.test(filename);
  if (isMarkdown) {
    const notes = parseMarkdownNotes(normalized, markdown, (md) => markdownDocument(md, warnings));
    project.entries[0].content = notes.document;
    if (notes.footnotes.length > 0) {
      project.research = { ...(project.research ?? emptyResearch()), footnotes: notes.footnotes };
    }
    for (const warning of notes.warnings) warnings.add(warning);
  } else {
    const paragraphs: JSONContent[] = normalized.split(/\n\s*\n/).map((p) => ({
      type: "paragraph", content: p ? p.split("\n").flatMap((line, i) => [...(i ? [{ type: "hardBreak" }] : []), ...(line ? [{ type: "text", text: line }] : [])]) : [],
    }));
    project.entries[0].content = { type: "doc", content: paragraphs };
  }
  project.entries[0].text = textOf(project.entries[0].content);
  validateProject(project);
  return { project, warnings: [...warnings], format: isMarkdown ? "Markdown" : "Plain text", filename };
}
export function parseManuscript(text: string, filename: string): Project { return inspectText(text, filename).project; }
export function previewManuscript(bytes: ArrayBuffer, filename: string): ManuscriptPreview {
  if (bytes.byteLength > MAX_MANUSCRIPT_BYTES) throw new Error("Manuscripts must be 5 MB or smaller.");
  return inspectText(strictText(bytes), filename);
}

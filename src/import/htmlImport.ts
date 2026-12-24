import type { JSONContent } from "@tiptap/react";
import { newProject, textOf, validateProject } from "../model";
import { emptyResearch, type Footnote } from "../research/types";
import { createPendingAsset, inspectImage } from "../assets/assets";
import type { PendingAsset } from "../assets/types";
import {
  MAX_TEXT_IMPORT_BYTES,
  MAX_IMPORT_IMAGE_BYTES,
  MAX_IMAGE_PIXELS,
  MAX_STAGED_IMAGES_TOTAL_BYTES,
  assertTreeDepth,
  checkAbortSignal,
  type ImportDraft,
} from "./importLimits";
import { BACK, NOTE, goalOf, isWordy } from "./pasteHtml";
import { markerIdsIn } from "../research/pastedNotes";
import { oneScript } from "./scriptTags";

export function htmlTitle(filename: string): string {
  return filename.replace(/\.(html|htm)$/i, "").trim() || "Imported writing";
}

const BLOCK_TAGS = new Set([
  "P",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "BLOCKQUOTE",
  "PRE",
  "UL",
  "OL",
  "LI",
  "HR",
  "TABLE",
  "DIV",
  "ARTICLE",
  "SECTION",
  "HEADER",
  "FOOTER",
  "NAV",
  "ASIDE",
  "FIGURE",
  "FIGCAPTION",
]);

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;

function isBlockElement(node: Node): boolean {
  return node.nodeType === ELEMENT_NODE && BLOCK_TAGS.has((node as Element).tagName);
}

function hasBlockChildren(element: Element): boolean {
  for (let i = 0; i < element.childNodes.length; i++) {
    const child = element.childNodes[i];
    if (isBlockElement(child)) return true;
  }
  return false;
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function previewHtml(
  input: string | ArrayBuffer,
  filename: string,
  options?: { signal?: AbortSignal },
): Promise<ImportDraft> {
  const signal = options?.signal;
  checkAbortSignal(signal);

  let htmlText: string;
  if (typeof input === "string") {
    htmlText = input;
  } else {
    htmlText = new TextDecoder("utf-8").decode(input);
  }

  if (htmlText.length > MAX_TEXT_IMPORT_BYTES) {
    throw new RangeError("HTML file exceeds 20MB limit.");
  }

  // 1. Inert DOM Parsing (never attached to live DOM)
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlText, "text/html");
  checkAbortSignal(signal);

  const warnings: string[] = [];
  let hadActiveContent = false;
  let hasMergedCells = false;

  // 2. Sanitize and strip active/forbidden elements & attributes
  function sanitizeNode(node: Node, depth: number) {
    assertTreeDepth(depth);
    if (node.nodeType !== ELEMENT_NODE) return;
    const el = node as Element;
    const tagName = el.tagName.toUpperCase();

    // Strip unsafe elements
    if (
      tagName === "SCRIPT" ||
      tagName === "STYLE" ||
      tagName === "IFRAME" ||
      tagName === "OBJECT" ||
      tagName === "EMBED" ||
      tagName === "FORM" ||
      tagName === "INPUT" ||
      tagName === "BUTTON" ||
      tagName === "SELECT" ||
      tagName === "TEXTAREA"
    ) {
      hadActiveContent = true;
      el.remove();
      return;
    }

    // Strip event handler attributes (on*) and javascript: URIs
    const attrsToRemove: string[] = [];
    for (let i = 0; i < el.attributes.length; i++) {
      const attr = el.attributes[i];
      if (/^on/i.test(attr.name)) {
        hadActiveContent = true;
        attrsToRemove.push(attr.name);
      } else if (
        (attr.name.toLowerCase() === "href" || attr.name.toLowerCase() === "src") &&
        /^javascript:/i.test(attr.value.trim())
      ) {
        hadActiveContent = true;
        attrsToRemove.push(attr.name);
      }
    }
    for (const name of attrsToRemove) {
      el.removeAttribute(name);
    }

    // Recurse children
    const children = Array.from(el.childNodes);
    for (const child of children) {
      sanitizeNode(child, depth + 1);
    }
  }

  sanitizeNode(doc.body, 1);
  if (hadActiveContent) {
    warnings.push("Active content and embedded scripts were removed for security.");
  }
  checkAbortSignal(signal);

  // 3. Staging assets & footnotes
  const assets: PendingAsset[] = [];
  let totalStagedBytes = 0;

  // Detect footnote sections (e.g. <section class="footnotes"> or <div class="footnotes">)
  const footnotes: Footnote[] = [];
  const footnoteIdMap = new Map<string, string>(); // htmlRefId -> internalUUID

  const footnoteContainers = Array.from(doc.querySelectorAll(
    "section.footnotes, div.footnotes, section[role='doc-endnotes'], .footnotes-list",
  ));
  const seenListItems = new Set<Element>();
  for (const container of footnoteContainers) {
    const listItems = container.querySelectorAll("li");
    for (const li of listItems) {
      if (seenListItems.has(li)) continue;
      seenListItems.add(li);
      const id = li.getAttribute("id") || (li as any).id || li.getAttribute("data-footnote-id") || "";
      // Extract text, excluding back-links
      const clone = li.cloneNode(true) as HTMLElement;
      const backLinks = Array.from(clone.querySelectorAll("a")).filter((a) => {
        const goal = goalOf(a);
        const label = (a.textContent ?? "").replace(/\s+/g, " ").trim();
        const shortReturn = /^(?:up|back|return|back to note|return to note)$/i.test(label);
        const isBack =
          a.classList.contains("footnote-back") ||
          a.getAttribute("role") === "doc-backlink" ||
          BACK.test(goal) ||
          /^fnref/i.test(goal);
        return isBack && (!isWordy(a) || shortReturn);
      });
      for (const bl of backLinks) bl.remove();
      const text = (clone.textContent ?? "").trim();
      if (text) {
        const internalId = crypto.randomUUID();
        if (id) footnoteIdMap.set(id, internalId);
        // Also map numeric or raw id like "fn:1" or "fn1"
        const numMatch = id.match(/\d+/);
        if (numMatch) footnoteIdMap.set(numMatch[0], internalId);
        footnotes.push({ id: internalId, text });
      }
    }
    container.remove(); // Remove footnote container from main body flow
  }

  /** The note a link leads to, when its address has a note's shape and the file holds that note (K9.1). */
  const noteAt = (a: Element) => {
    const goal = goalOf(a);
    // "#fn-1" was a note before this test existed, and counts as "#fn1" does.
    if (!NOTE.test(goal.replace(/^fn-/, "fn"))) return undefined;
    // "#fn2" also finds a note that is known by its number only; no other shape does.
    return footnoteIdMap.get(goal) ?? (goal.startsWith("fn") ? footnoteIdMap.get(goal.match(/\d+/)![0]) : undefined);
  };

  // 4. Transform DOM nodes into ProseMirror AST
  async function parseInlineNodes(
    nodes: Iterable<Node>,
    depth: number,
    inheritedMarks: { type: string; attrs?: Record<string, unknown> }[] = [],
    includeImages = false,
  ): Promise<JSONContent[]> {
    assertTreeDepth(depth);
    const inlines: JSONContent[] = [];

    for (const child of nodes) {

      if (child.nodeType === TEXT_NODE) {
        const text = child.textContent ?? "";
        const marks = oneScript(inheritedMarks);
        if (text) {
          inlines.push({
            type: "text",
            text,
            ...(marks.length > 0 ? { marks } : {}),
          });
        }
      } else if (child.nodeType === ELEMENT_NODE) {
        const el = child as Element;
        const tag = el.tagName.toUpperCase();

        if (tag === "BR") {
          inlines.push({ type: "hardBreak" });
          continue;
        }
        if (tag === "IMG" && includeImages) {
          const image = await parseImageElement(el);
          if (image) inlines.push(image);
          continue;
        }

        // Footnote references: a marker that says it is one, or a link to a note the file holds.
        const footnoteAttr = el.getAttribute("data-footnote-id");
        const href = el.getAttribute("href") ?? "";
        const declared = footnoteAttr !== null || el.classList.contains("footnote-ref");
        const declaredAt = (a: Element) => {
          const id = a.getAttribute("data-footnote-id");
          return (id ? footnoteIdMap.get(id) : undefined) ?? noteAt(a);
        };
        // A declaration on either the raised box or its link takes precedence over the link's words.
        const markerAt = (a: Element) => {
          const saysMarker = declared || a.getAttribute("data-footnote-id") !== null || a.classList.contains("footnote-ref");
          return saysMarker ? declaredAt(a) : isWordy(a) ? undefined : noteAt(a);
        };
        // A <sup> with nothing but brackets round such a link is the marker itself; other words in it stay.
        const held = tag === "SUP" ? Array.from(el.querySelectorAll("a")).find(markerAt) : undefined;
        const alone = held && /^[\s[\]()]*$/.test((el.textContent ?? "").replace(held.textContent ?? "", ""));
        const linked = tag === "A" ? markerAt(el) : alone ? markerAt(held) : undefined;

        if (declared || linked) {
          const rawId =
            footnoteAttr ||
            href.replace(/^#fn:?/, "") ||
            el.querySelector("a[href^='#fn']")?.getAttribute("href")?.replace(/^#fn:?/, "") ||
            el.textContent?.trim() ||
            "";
          const numMatch = rawId.match(/\d+/);
          const key = numMatch ? numMatch[0] : rawId;
          let internalId = linked ?? (declared ? footnoteIdMap.get(key) ?? footnoteIdMap.get(rawId) : undefined);

          if (!internalId && el.textContent?.trim()) {
            // Self-contained footnote reference without endnotes section
            internalId = crypto.randomUUID();
            footnoteIdMap.set(key, internalId);
            footnotes.push({ id: internalId, text: el.textContent.trim() });
          }

          if (internalId) {
            inlines.push({
              type: "footnoteReference",
              attrs: { id: internalId },
            });
            continue;
          }
        }

        const currentMarks = [...inheritedMarks];
        if (tag === "SUP") currentMarks.push({ type: "superscript" });
        if (tag === "SUB") currentMarks.push({ type: "subscript" });
        if (tag === "STRONG" || tag === "B") currentMarks.push({ type: "bold" });
        if (tag === "EM" || tag === "I") currentMarks.push({ type: "italic" });
        if (tag === "U") currentMarks.push({ type: "underline" });
        if (tag === "S" || tag === "DEL" || tag === "STRIKE") currentMarks.push({ type: "strike" });
        if (tag === "CODE") currentMarks.push({ type: "code" });

        if (tag === "A") {
          const aHref = el.getAttribute("href") ?? "";
          if (/^(https?:|mailto:)/i.test(aHref)) {
            currentMarks.push({ type: "link", attrs: { href: aHref } });
          } else if (aHref && !aHref.startsWith("#")) {
            warnings.push(
              `Relative or unsupported link '${aHref}' was retained as plain text.`,
            );
          } else if (
            // A raised or lowered in-page link keeps its address; elsewhere only its words come, as before.
            goalOf(el) && oneScript(currentMarks).some((m) => m.type.endsWith("script")) && !el.querySelector("code")
          ) {
            currentMarks.push({ type: "link", attrs: { href: aHref } });
          }
        }

        const childInlines = await parseInlineChildren(el, depth + 1, currentMarks, includeImages);
        inlines.push(...childInlines);
      }
    }

    return inlines;
  }

  async function parseInlineChildren(
    parentElement: Element,
    depth: number,
    inheritedMarks: { type: string; attrs?: Record<string, unknown> }[] = [],
    includeImages = false,
  ): Promise<JSONContent[]> {
    return parseInlineNodes(Array.from(parentElement.childNodes), depth, inheritedMarks, includeImages);
  }

  async function parseMixedBlocks(parentElement: Element, depth: number): Promise<JSONContent[]> {
    const blocks: JSONContent[] = [];
    let inlineRun: Node[] = [];
    const flush = async () => {
      if (inlineRun.length === 0) return;
      const content = await parseInlineNodes(inlineRun, depth + 1, [], true);
      inlineRun = [];
      const [first, last] = [content[0], content[content.length - 1]];
      if (first?.type === "text") first.text = first.text?.trimStart();
      if (last?.type === "text") last.text = last.text?.trimEnd();
      const trimmed = content.filter((node) => node.type !== "text" || !!node.text);
      let paragraph: JSONContent[] = [];
      const flushParagraph = () => {
        if (paragraph.some((node) => node.type === "footnoteReference" || (node.type === "text" && !!node.text?.trim()))) {
          blocks.push({ type: "paragraph", content: paragraph });
        }
        paragraph = [];
      };
      for (const node of trimmed) {
        if (node.type === "image") {
          flushParagraph();
          blocks.push(node);
        } else {
          paragraph.push(node);
        }
      }
      flushParagraph();
    };

    for (const child of Array.from(parentElement.childNodes)) {
      checkAbortSignal(signal);
      if (isBlockElement(child)) {
        await flush();
        blocks.push(...(await parseBlockElement(child as Element, depth + 1)));
      } else if (child.nodeType === ELEMENT_NODE && (child as Element).tagName.toUpperCase() === "IMG") {
        await flush();
        const image = await parseImageElement(child as Element);
        if (image) blocks.push(image);
      } else if (child.nodeType === ELEMENT_NODE || child.nodeType === TEXT_NODE) {
        inlineRun.push(child);
      }
    }
    await flush();
    return blocks;
  }

  async function parseTableElement(tableEl: Element, depth: number): Promise<JSONContent> {
    assertTreeDepth(depth);
    const rows: JSONContent[][] = [];
    const trElements = tableEl.querySelectorAll("tr");

    for (let rIdx = 0; rIdx < trElements.length; rIdx++) {
      const tr = trElements[rIdx];
      const cells: JSONContent[] = [];
      const cellElements = tr.querySelectorAll("th, td");

      for (const cellEl of cellElements) {
        const isHeader = cellEl.tagName.toUpperCase() === "TH";
        const colspan = Number(cellEl.getAttribute("colspan") || "1");
        const rowspan = Number(cellEl.getAttribute("rowspan") || "1");
        if (colspan > 1 || rowspan > 1) {
          hasMergedCells = true;
        }

        const cellBlocks: JSONContent[] = [];
        if (hasBlockChildren(cellEl)) {
          cellBlocks.push(...(await parseMixedBlocks(cellEl, depth)));
        } else {
          const inlines = await parseInlineChildren(cellEl, depth + 1);
          cellBlocks.push({
            type: "paragraph",
            content: inlines.length > 0 ? inlines : undefined,
          });
        }

        if (cellBlocks.length === 0) {
          cellBlocks.push({ type: "paragraph" });
        }

        cells.push({
          type: isHeader ? "tableHeader" : "tableCell",
          attrs: { colspan: 1, rowspan: 1 },
          content: cellBlocks,
        });
      }

      if (cells.length > 0) {
        rows.push(cells);
      }
    }

    // Rectangular grid
    let maxCols = 0;
    for (const r of rows) {
      if (r.length > maxCols) maxCols = r.length;
    }
    if (maxCols === 0) maxCols = 1;

    for (const r of rows) {
      while (r.length < maxCols) {
        r.push({
          type: "tableCell",
          attrs: { colspan: 1, rowspan: 1 },
          content: [{ type: "paragraph" }],
        });
      }
    }

    return {
      type: "table",
      content: rows.map((cells) => ({
        type: "tableRow",
        content: cells,
      })),
    };
  }

  async function parseImageElement(imgEl: Element): Promise<JSONContent | null> {
    const src = imgEl.getAttribute("src") ?? "";
    const alt = imgEl.getAttribute("alt") ?? "";
    const title = imgEl.getAttribute("title") || null;
    const widthAttr = imgEl.getAttribute("width");
    const heightAttr = imgEl.getAttribute("height");
    const width = widthAttr && !isNaN(Number(widthAttr)) ? Math.round(Number(widthAttr)) : null;
    const height = heightAttr && !isNaN(Number(heightAttr)) ? Math.round(Number(heightAttr)) : null;

    if (/^https?:/i.test(src)) {
      warnings.push(
        `Remote image (${src}) was omitted; remote network resources are never fetched.`,
      );
      return null;
    }

    if (/^data:image\/(png|jpeg|jpg);base64,/i.test(src)) {
      try {
        const parts = src.split(",");
        const bytes = base64ToBytes(parts[1]);

        if (bytes.byteLength > MAX_IMPORT_IMAGE_BYTES) {
          warnings.push("Data URI image exceeds 10MB limit and was omitted.");
          return null;
        }
        if (totalStagedBytes + bytes.byteLength > MAX_STAGED_IMAGES_TOTAL_BYTES) {
          warnings.push("Total staged images exceed 50MB limit; image was omitted.");
          return null;
        }

        const meta = inspectImage(bytes);
        if (meta.width * meta.height > MAX_IMAGE_PIXELS) {
          warnings.push("Data URI image exceeds 25 megapixel limit and was omitted.");
          return null;
        }

        const pending = await createPendingAsset(bytes);
        assets.push(pending);
        totalStagedBytes += bytes.byteLength;

        return {
          type: "image",
          attrs: {
            assetId: pending.id,
            alt,
            title,
            width: width || meta.width,
            height: height || meta.height,
          },
        };
      } catch {
        warnings.push(
          "Unsupported or invalid inline data image was omitted. Only PNG and JPEG images are supported.",
        );
        return null;
      }
    }

    if (src) {
      warnings.push(`Image reference (${src}) was omitted.`);
    }
    return null;
  }

  async function parseBlockElement(el: Element, depth: number): Promise<JSONContent[]> {
    assertTreeDepth(depth);
    const tag = el.tagName.toUpperCase();

    if (/^H([1-6])$/.test(tag)) {
      const level = Number(tag.charAt(1));
      const inlines = await parseInlineChildren(el, depth + 1);
      return [
        {
          type: "heading",
          attrs: { level },
          content: inlines.length > 0 ? inlines : undefined,
        },
      ];
    }

    if (tag === "HR") {
      return [{ type: "horizontalRule" }];
    }

    if (tag === "PRE") {
      const codeChild = el.querySelector("code");
      const text = (codeChild ? codeChild.textContent : el.textContent) ?? "";
      return [
        {
          type: "codeBlock",
          content: text ? [{ type: "text", text }] : undefined,
        },
      ];
    }

    if (tag === "BLOCKQUOTE") {
      const childBlocks = await parseMixedBlocks(el, depth);
      return [
        {
          type: "blockquote",
          content: childBlocks.length > 0 ? childBlocks : [{ type: "paragraph" }],
        },
      ];
    }

    if (tag === "UL" || tag === "OL") {
      const isOrdered = tag === "OL";
      const start = isOrdered ? Number(el.getAttribute("start") || "1") : undefined;
      const listItems: JSONContent[] = [];
      const liElements = el.children;

      for (let i = 0; i < liElements.length; i++) {
        const li = liElements[i];
        if (li.tagName.toUpperCase() !== "LI") continue;

        const liBlocks: JSONContent[] = [];
        if (hasBlockChildren(li)) {
          liBlocks.push(...(await parseMixedBlocks(li, depth)));
        } else {
          const inlines = await parseInlineChildren(li, depth + 1);
          liBlocks.push({
            type: "paragraph",
            content: inlines.length > 0 ? inlines : undefined,
          });
        }

        if (liBlocks.length === 0) {
          liBlocks.push({ type: "paragraph" });
        }

        listItems.push({
          type: "listItem",
          content: liBlocks,
        });
      }

      return [
        {
          type: isOrdered ? "orderedList" : "bulletList",
          ...(isOrdered ? { attrs: { start } } : {}),
          content: listItems,
        },
      ];
    }

    if (tag === "TABLE") {
      return [await parseTableElement(el, depth)];
    }

    if (tag === "IMG") {
      const imgBlock = await parseImageElement(el);
      return imgBlock ? [imgBlock] : [];
    }

    // Default container or paragraph (P, DIV, SECTION, ARTICLE, etc.)
    if (hasBlockChildren(el)) {
      return parseMixedBlocks(el, depth);
    }

    // Check if element contains any images
    const imgChild = el.querySelector("img");
    if (imgChild) {
      const blocks: JSONContent[] = [];
      // Extract inlines before and after image
      const inlines = await parseInlineChildren(el, depth + 1);
      const imgBlock = await parseImageElement(imgChild);
      if (inlines.length > 0) {
        blocks.push({ type: "paragraph", content: inlines });
      }
      if (imgBlock) {
        blocks.push(imgBlock);
      }
      return blocks.length > 0 ? blocks : [{ type: "paragraph" }];
    }

    const inlines = await parseInlineChildren(el, depth + 1);
    return [
      {
        type: "paragraph",
        content: inlines.length > 0 ? inlines : undefined,
      },
    ];
  }

  // 5. Parse root body children
  const documentBlocks = await parseMixedBlocks(doc.body, 0);

  if (hasMergedCells) {
    warnings.push("Merged table cells were flattened to standard cells.");
  }

  const finalBlocks =
    documentBlocks.length > 0 ? documentBlocks : [{ type: "paragraph" }];

  const project = newProject(htmlTitle(filename));
  project.entries[0].content = { type: "doc", content: finalBlocks };
  project.entries[0].text = textOf(project.entries[0].content);

  // Its raised number stayed as words: the note is in the project, and an export prints only notes with a marker.
  const marked = markerIdsIn(project.entries[0].content);
  const loose = footnotes.filter((note) => !marked.has(note.id)).length;
  if (loose > 0) {
    warnings.push(
      loose === 1
        ? "1 note has no marker in the text. It is kept with the project, but exports leave it out."
        : `${loose} notes have no marker in the text. They are kept with the project, but exports leave them out.`,
    );
  }

  if (footnotes.length > 0) {
    project.research = { ...(project.research ?? emptyResearch()), footnotes };
  }

  validateProject(project);

  function countItems(nodes: JSONContent[]): {
    paragraphs: number;
    images: number;
    tables: number;
  } {
    let paragraphs = 0;
    let images = 0;
    let tables = 0;

    function walk(n: JSONContent) {
      if (n.type === "paragraph") paragraphs++;
      else if (n.type === "image") images++;
      else if (n.type === "table") tables++;

      if (Array.isArray(n.content)) {
        for (const c of n.content) walk(c);
      }
    }

    for (const b of nodes) walk(b);
    return { paragraphs, images, tables };
  }

  const counts = countItems(finalBlocks);

  return {
    project,
    assets,
    warnings: [...new Set(warnings)],
    counts: {
      paragraphs: counts.paragraphs,
      images: assets.length,
      tables: counts.tables,
      notes: footnotes.length,
    },
    format: "HTML",
    filename,
  };
}

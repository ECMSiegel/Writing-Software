import JSZip from "jszip";
import type { JSONContent } from "@tiptap/react";
import { newProject, textOf, validateProject } from "../model";
import { emptyResearch, type Footnote } from "../research/types";
import { createPendingAsset, inspectImage } from "../assets/assets";
import type { PendingAsset } from "../assets/types";
import {
  MAX_DOCX_COMPRESSED_BYTES,
  MAX_IMPORT_IMAGE_BYTES,
  MAX_IMAGE_PIXELS,
  MAX_STAGED_IMAGES_TOTAL_BYTES,
  assertTreeDepth,
  checkAbortSignal,
  validateXmlSafe,
  validateZipContainer,
  type ImportDraft,
} from "./importLimits";
import { previewManuscript } from "./manuscript";
import { previewHtml } from "./htmlImport";
import { COLOURS, type ColourName } from "../editor/colours";

export function docxTitle(filename: string): string {
  return filename.replace(/\.docx$/i, "").trim() || "Imported writing";
}

function findChildByLocalName(parent: Element | null, name: string): Element | null {
  if (!parent) return null;
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    if (child.localName === name) return child;
  }
  return null;
}

function getChildrenByLocalName(parent: Element | Document | null, name: string): Element[] {
  if (!parent) return [];
  const result: Element[] = [];
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    if (child.localName === name) result.push(child);
  }
  return result;
}

/** What a content control (w:sdt) or custom XML wrapper holds, or null: not a wrapper, or a control still showing Word's prompt ("Click or tap here to enter text."), which is not writing. */
function wrapperContent(child: Element): Element | null {
  if (child.localName === "customXml") return child;
  if (child.localName !== "sdt") return null;
  const placeholder = findChildByLocalName(findChildByLocalName(child, "sdtPr"), "showingPlcHdr");
  if (placeholder && isBooleanPropTrue(placeholder)) return null;
  return findChildByLocalName(child, "sdtContent");
}

/** Children named `name`, including those Word wraps in content controls (w:sdt / w:sdtContent) or custom XML, in document order. */
function childrenThroughControls(parent: Element, name: string): Element[] {
  const result: Element[] = [];
  for (const child of Array.from(parent.children)) {
    if (child.localName === name) result.push(child);
    else {
      const content = wrapperContent(child);
      if (content) result.push(...childrenThroughControls(content, name));
    }
  }
  return result;
}

/** The text of a footnote paragraph, through the wrappers Word puts around runs (controls, links, tags, insertions). */
function noteInlineText(parent: Element, depth: number): string {
  assertTreeDepth(depth);
  let text = "";
  for (const child of Array.from(parent.children)) {
    const name = child.localName;
    if (name === "r") {
      for (const t of getChildrenByLocalName(child, "t")) text += t.textContent ?? "";
    } else if (name === "sdt" || name === "customXml") {
      const content = wrapperContent(child);
      if (content) text += noteInlineText(content, depth + 1);
    } else if (name === "smartTag" || name === "fldSimple" || name === "hyperlink" || name === "ins") {
      text += noteInlineText(child, depth + 1);
    }
  }
  return text;
}

function getValAttr(elem: Element | null): string | null {
  if (!elem) return null;
  return (
    elem.getAttribute("w:val") ??
    elem.getAttribute("val") ??
    elem.getAttributeNS("http://schemas.openxmlformats.org/wordprocessingml/2006/main", "val")
  );
}

function isBooleanPropTrue(elem: Element | null): boolean {
  if (!elem) return false;
  const val = getValAttr(elem);
  if (val === null) return true;
  return val !== "0" && val !== "false" && val !== "off";
}

/** Word text colours: the swatch is chosen by hue, then dropped if the colour is still far from it. Black, white and greys carry no colour. */
const NEUTRAL_SPREAD = 40; // channels within 40 of each other: black, white, grey
const MAX_SWATCH_DISTANCE = 180; // RGB distance to the chosen swatch (bright FFFF00 is about 210 from yellow: dropped)
const HUE_SECTORS: [number, ColourName][] = [
  [15, "red"], [38, "orange"], [75, "yellow"], [160, "green"], [195, "teal"], [250, "blue"], [290, "purple"], [345, "pink"], [360, "red"],
];

function textSwatch(hex: string | null): ColourName | null {
  if (!hex || !/^[0-9a-f]{6}$/i.test(hex)) return null;
  const [r, g, b] = [0, 2, 4].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
  const max = Math.max(r, g, b);
  const spread = max - Math.min(r, g, b);
  if (spread < NEUTRAL_SPREAD) return null;
  const sector = max === r ? ((g - b) / spread + 6) % 6 : max === g ? (b - r) / spread + 2 : (r - g) / spread + 4;
  const hue = sector * 60;
  const name = HUE_SECTORS.find(([end]) => hue < end)![1];
  const swatch = [1, 3, 5].map((offset) => parseInt(COLOURS[name].text.light.slice(offset, offset + 2), 16));
  return Math.hypot(r - swatch[0], g - swatch[1], b - swatch[2]) <= MAX_SWATCH_DISTANCE ? name : null;
}

/** Word's sixteen highlight names; black, white and the greys (and unknown names) import with no highlight. */
const WORD_HIGHLIGHTS: Record<string, ColourName> = {
  yellow: "yellow", darkYellow: "yellow", green: "green", darkGreen: "green",
  cyan: "teal", darkCyan: "teal", blue: "blue", darkBlue: "blue",
  magenta: "pink", darkMagenta: "purple", red: "red", darkRed: "red",
};

type ListItemAcc = {
  kind: "ordered" | "bullet";
  ilvl: number;
  paragraph: JSONContent;
};

function buildNestedList(items: ListItemAcc[]): JSONContent[] {
  if (items.length === 0) return [];

  const rootLists: JSONContent[] = [];
  type StackEntry = {
    ilvl: number;
    kind: "ordered" | "bullet";
    listNode: JSONContent;
    currentListItem: JSONContent | null;
  };
  const stack: StackEntry[] = [];

  for (const item of items) {
    while (stack.length > 0 && stack[stack.length - 1].ilvl > item.ilvl) {
      stack.pop();
    }

    if (stack.length === 0) {
      const listNode: JSONContent = {
        type: item.kind === "ordered" ? "orderedList" : "bulletList",
        content: [],
      };
      if (item.kind === "ordered") listNode.attrs = { start: 1 };
      const listItem: JSONContent = {
        type: "listItem",
        content: [item.paragraph],
      };
      listNode.content!.push(listItem);
      rootLists.push(listNode);
      stack.push({
        ilvl: item.ilvl,
        kind: item.kind,
        listNode,
        currentListItem: listItem,
      });
    } else {
      const top = stack[stack.length - 1];
      if (top.ilvl === item.ilvl) {
        if (top.kind === item.kind) {
          const listItem: JSONContent = {
            type: "listItem",
            content: [item.paragraph],
          };
          top.listNode.content!.push(listItem);
          top.currentListItem = listItem;
        } else {
          const listNode: JSONContent = {
            type: item.kind === "ordered" ? "orderedList" : "bulletList",
            content: [],
          };
          if (item.kind === "ordered") listNode.attrs = { start: 1 };
          const listItem: JSONContent = {
            type: "listItem",
            content: [item.paragraph],
          };
          listNode.content!.push(listItem);

          if (stack.length === 1) {
            stack.pop();
            rootLists.push(listNode);
            stack.push({
              ilvl: item.ilvl,
              kind: item.kind,
              listNode,
              currentListItem: listItem,
            });
          } else {
            stack.pop();
            const parent = stack[stack.length - 1];
            parent.currentListItem!.content!.push(listNode);
            stack.push({
              ilvl: item.ilvl,
              kind: item.kind,
              listNode,
              currentListItem: listItem,
            });
          }
        }
      } else {
        const listNode: JSONContent = {
          type: item.kind === "ordered" ? "orderedList" : "bulletList",
          content: [],
        };
        if (item.kind === "ordered") listNode.attrs = { start: 1 };
        const listItem: JSONContent = {
          type: "listItem",
          content: [item.paragraph],
        };
        listNode.content!.push(listItem);
        if (top.currentListItem) {
          top.currentListItem.content!.push(listNode);
        } else {
          top.listNode.content!.push(listNode);
        }
        stack.push({
          ilvl: item.ilvl,
          kind: item.kind,
          listNode,
          currentListItem: listItem,
        });
      }
    }
  }

  return rootLists;
}

function blipEmbedId(blip: Element): string | null {
  return (
    blip.getAttribute("r:embed") ??
    blip.getAttribute("embed") ??
    blip.getAttributeNS(
      "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
      "embed",
    )
  );
}

export async function previewDocx(
  bytes: ArrayBuffer,
  filename: string,
  options?: { signal?: AbortSignal },
): Promise<ImportDraft> {
  const signal = options?.signal;
  checkAbortSignal(signal);

  if (bytes.byteLength > MAX_DOCX_COMPRESSED_BYTES) {
    throw new RangeError("DOCX file exceeds 20MB compressed size limit.");
  }

  // 1. Central directory pre-inflation inspection
  validateZipContainer(bytes, signal);
  checkAbortSignal(signal);

  // 2. Load zip
  const zip = await JSZip.loadAsync(bytes);
  checkAbortSignal(signal);

  const docXmlEntry = zip.file("word/document.xml");
  if (!docXmlEntry) {
    throw new Error("Invalid DOCX file: word/document.xml is missing.");
  }

  const warnings: string[] = [];
  const stagedAssets = new Map<string, PendingAsset>();
  const assets: PendingAsset[] = [];
  let totalStagedBytes = 0;

  // 3. Parse Relationships (word/_rels/document.xml.rels)
  type Rel = { id: string; type: string; target: string; targetMode?: string };
  const relMap = new Map<string, Rel>();
  const relsEntry = zip.file("word/_rels/document.xml.rels");
  if (relsEntry) {
    const relsXml = await relsEntry.async("text");
    validateXmlSafe(relsXml);
    const relsDoc = new DOMParser().parseFromString(relsXml, "application/xml");
    const relElems = relsDoc.getElementsByTagName("Relationship");
    for (let i = 0; i < relElems.length; i++) {
      const el = relElems[i];
      const id = el.getAttribute("Id") ?? "";
      const type = el.getAttribute("Type") ?? "";
      const target = el.getAttribute("Target") ?? "";
      const targetMode = el.getAttribute("TargetMode") ?? "";
      if (id) {
        relMap.set(id, { id, type, target, targetMode });
      }
    }
  }

  // Check external relationships
  for (const rel of relMap.values()) {
    if (
      rel.targetMode === "External" ||
      /^(https?:|ftp:|file:)/i.test(rel.target)
    ) {
      if (rel.type.includes("image")) {
        warnings.push(
          `External image reference (${rel.target}) was omitted; remote network resources are never fetched.`,
        );
      }
    }
  }

  // 5. Footnotes parsing (word/footnotes.xml)
  const docxFootnoteMap = new Map<string, string>();
  const footnotes: Footnote[] = [];
  const footnotesEntry = zip.file("word/footnotes.xml");
  if (footnotesEntry) {
    const footnotesXml = await footnotesEntry.async("text");
    validateXmlSafe(footnotesXml);
    const fnDoc = new DOMParser().parseFromString(footnotesXml, "application/xml");
    const fnElems = getChildrenByLocalName(fnDoc.documentElement, "footnote");
    for (const fnEl of fnElems) {
      const wId = fnEl.getAttribute("w:id") ?? fnEl.getAttribute("id") ?? "";
      const wType = fnEl.getAttribute("w:type") ?? fnEl.getAttribute("type") ?? "";
      if (wType === "separator" || wType === "continuationSeparator" || Number(wId) <= 0) {
        continue;
      }

      const pElems = childrenThroughControls(fnEl, "p");
      const pTexts: string[] = [];
      for (const p of pElems) {
        const combined = noteInlineText(p, 1).trim();
        if (combined) pTexts.push(combined);
      }

      const noteText = pTexts.join("\n\n").trim();
      if (noteText) {
        const internalId = crypto.randomUUID();
        docxFootnoteMap.set(wId, internalId);
        footnotes.push({ id: internalId, text: noteText });
      }
    }
  }

  // 6. Numbering definitions (word/numbering.xml)
  const numKindMap = new Map<string, "ordered" | "bullet">();
  const numberingEntry = zip.file("word/numbering.xml");
  if (numberingEntry) {
    const numXml = await numberingEntry.async("text");
    validateXmlSafe(numXml);
    const numDoc = new DOMParser().parseFromString(numXml, "application/xml");

    // abstractNumId -> kind
    const abstractMap = new Map<string, "ordered" | "bullet">();
    const abstractElems = numDoc.getElementsByTagName("w:abstractNum");
    for (let i = 0; i < abstractElems.length; i++) {
      const absEl = abstractElems[i];
      const absId = absEl.getAttribute("w:abstractNumId") ?? absEl.getAttribute("abstractNumId") ?? "";
      const lvl = findChildByLocalName(absEl, "lvl");
      const numFmt = findChildByLocalName(lvl, "numFmt");
      const fmtVal = getValAttr(numFmt);
      abstractMap.set(absId, fmtVal === "decimal" ? "ordered" : "bullet");
    }

    const numElems = numDoc.getElementsByTagName("w:num");
    for (let i = 0; i < numElems.length; i++) {
      const numEl = numElems[i];
      const numId = numEl.getAttribute("w:numId") ?? numEl.getAttribute("numId") ?? "";
      const absRef = findChildByLocalName(numEl, "abstractNumId");
      const absId = getValAttr(absRef) ?? "";
      numKindMap.set(numId, abstractMap.get(absId) ?? "bullet");
    }
  }

  // 7. Parse word/document.xml
  const docXml = await docXmlEntry.async("text");
  validateXmlSafe(docXml);
  checkAbortSignal(signal);

  const doc = new DOMParser().parseFromString(docXml, "application/xml");
  if (doc.querySelector("parsererror")) {
    throw new Error("Failed to parse word/document.xml: malformed XML");
  }

  const body = findChildByLocalName(doc.documentElement, "body");
  if (!body) {
    throw new Error("Invalid DOCX file: w:body is missing.");
  }

  // 4. Staging embedded media (PNG/JPEG). Only pictures the document body actually
  // draws are staged; other embedded media would be saved as orphan assets.
  const referencedEmbeds = new Set<string>();
  for (const tag of ["a:blip", "blip"]) {
    const blips = doc.getElementsByTagName(tag);
    for (let i = 0; i < blips.length; i++) {
      const id = blipEmbedId(blips[i]);
      if (id) referencedEmbeds.add(id);
    }
  }
  for (const rel of relMap.values()) {
    checkAbortSignal(signal);
    if (
      rel.type.includes("image") &&
      rel.targetMode !== "External" &&
      !/^(https?:|ftp:|file:)/i.test(rel.target)
    ) {
      let targetPath = rel.target;
      if (targetPath.startsWith("../")) {
        targetPath = targetPath.replace(/^\.\.\//, "");
      } else if (!targetPath.startsWith("word/")) {
        targetPath = `word/${targetPath.replace(/^\/+/, "")}`;
      }

      const mediaEntry = zip.file(targetPath);
      if (mediaEntry && !referencedEmbeds.has(rel.id)) {
        warnings.push(
          `Embedded image '${rel.target}' is not used in the document and was not imported.`,
        );
      } else if (mediaEntry) {
        const ext = targetPath.split(".").pop()?.toLowerCase() ?? "";
        try {
          const imgBytes = await mediaEntry.async("uint8array");
          if (imgBytes.byteLength > MAX_IMPORT_IMAGE_BYTES) {
            warnings.push(
              `Embedded image '${rel.target}' exceeds 10MB limit and was omitted.`,
            );
            continue;
          }
          if (totalStagedBytes + imgBytes.byteLength > MAX_STAGED_IMAGES_TOTAL_BYTES) {
            warnings.push(
              `Total staged images exceed 50MB limit; image '${rel.target}' was omitted.`,
            );
            continue;
          }

          // Inspect image format (PNG or JPEG only)
          const meta = inspectImage(imgBytes);
          if (meta.width * meta.height > MAX_IMAGE_PIXELS) {
            warnings.push(
              `Embedded image '${rel.target}' exceeds 25 megapixel limit and was omitted.`,
            );
            continue;
          }

          const pending = await createPendingAsset(imgBytes);
          stagedAssets.set(rel.id, pending);
          assets.push(pending);
          totalStagedBytes += imgBytes.byteLength;
        } catch {
          warnings.push(
            `Unsupported image format (${ext || "unknown"}) for image '${rel.target}' was omitted. Only PNG and JPEG images are supported.`,
          );
        }
      }
    }
  }

  let hasTrackedChanges = false;
  let tablesFlattened = false;
  /** The spaces parseRun made from w:tab / w:ptab, so a paragraph's leading ones can be dropped. */
  const tabGaps = new WeakSet<JSONContent>();
  let nestedTablesFlattened = false;
  let hasUnsupportedElements = false;

  function parseRun(r: Element, depth: number): JSONContent[] {
    assertTreeDepth(depth);
    const rPr = findChildByLocalName(r, "rPr");
    const marks: { type: string; attrs?: Record<string, unknown> }[] = [];

    if (isBooleanPropTrue(findChildByLocalName(rPr, "b"))) marks.push({ type: "bold" });
    if (isBooleanPropTrue(findChildByLocalName(rPr, "i"))) marks.push({ type: "italic" });

    const uElem = findChildByLocalName(rPr, "u");
    const uVal = uElem ? (getValAttr(uElem) ?? "single") : null;
    if (uVal && uVal !== "none" && uVal !== "false" && uVal !== "0") {
      marks.push({ type: "underline" });
    }

    const strikeElem =
      findChildByLocalName(rPr, "strike") ?? findChildByLocalName(rPr, "dstrike");
    if (isBooleanPropTrue(strikeElem)) marks.push({ type: "strike" });

    const colorValue = getValAttr(findChildByLocalName(rPr, "color"));
    const highlightValue = getValAttr(findChildByLocalName(rPr, "highlight"));
    const color = textSwatch(colorValue && colorValue.toLowerCase() !== "auto" ? colorValue.replace(/^#/, "") : null);
    const highlight = highlightValue && Object.hasOwn(WORD_HIGHLIGHTS, highlightValue) ? WORD_HIGHLIGHTS[highlightValue] : null;

    const rFonts = findChildByLocalName(rPr, "rFonts");
    const fontName = rFonts ? (rFonts.getAttribute("w:ascii") ?? rFonts.getAttribute("ascii")) : null;
    const szElem = findChildByLocalName(rPr, "sz");
    const szVal = getValAttr(szElem);
    const fontSize = szVal ? `${Number(szVal) / 2}pt` : null;

    if (fontName || fontSize || color || highlight) {
      marks.push({
        type: "textFormat",
        attrs: {
          ...(fontName ? { fontFamily: fontName } : {}),
          ...(fontSize ? { fontSize } : {}),
          ...(color ? { color } : {}),
          ...(highlight ? { highlight } : {}),
        },
      });
    }

    const inlines: JSONContent[] = [];

    for (let i = 0; i < r.children.length; i++) {
      const child = r.children[i];
      const name = child.localName;

      if (name === "t") {
        const text = child.textContent ?? "";
        if (text) {
          inlines.push({
            type: "text",
            text,
            ...(marks.length > 0 ? { marks } : {}),
          });
        }
      } else if (name === "tab" || name === "ptab") {
        // A tab is a gap between words (Word's table of contents: title, tab, page number).
        const gap: JSONContent = { type: "text", text: " ", ...(marks.length > 0 ? { marks } : {}) };
        tabGaps.add(gap);
        inlines.push(gap);
      } else if (name === "br") {
        const typeAttr = child.getAttribute("w:type") ?? child.getAttribute("type");
        if (typeAttr === "page") {
          // Page breaks are handled at paragraph level if standalone, or inline hardBreak
          inlines.push({ type: "hardBreak" });
        } else {
          inlines.push({ type: "hardBreak" });
        }
      } else if (name === "footnoteReference") {
        const wId = child.getAttribute("w:id") ?? child.getAttribute("id") ?? "";
        const internalId = docxFootnoteMap.get(wId);
        if (internalId) {
          inlines.push({
            type: "footnoteReference",
            attrs: { id: internalId },
          });
        } else {
          warnings.push(
            `Footnote reference '${wId}' was missing from footnotes.xml and was rendered as plain text.`,
          );
          inlines.push({
            type: "text",
            text: `[${wId}]`,
            ...(marks.length > 0 ? { marks } : {}),
          });
        }
      } else if (name === "drawing") {
        // Drawings are extracted as block images
      }
    }

    return inlines;
  }

  function parseDrawing(drawingEl: Element): JSONContent | null {
    const inlineOrAnchor =
      findChildByLocalName(drawingEl, "inline") ??
      findChildByLocalName(drawingEl, "anchor");
    if (!inlineOrAnchor) return null;

    const extent = findChildByLocalName(inlineOrAnchor, "extent");
    const cx = extent ? Number(extent.getAttribute("cx") ?? "0") : 0;
    const cy = extent ? Number(extent.getAttribute("cy") ?? "0") : 0;
    const width = cx > 0 ? Math.round(cx / 9525) : null;
    const height = cy > 0 ? Math.round(cy / 9525) : null;

    const docPr = findChildByLocalName(inlineOrAnchor, "docPr");
    const alt = docPr?.getAttribute("descr") || docPr?.getAttribute("title") || "";
    const title = docPr?.getAttribute("title") || null;

    // Find blip
    const blips = drawingEl.getElementsByTagName("a:blip");
    let blip = blips.length > 0 ? blips[0] : null;
    if (!blip) {
      // fallback without prefix
      const fallbackBlips = drawingEl.getElementsByTagName("blip");
      if (fallbackBlips.length > 0) blip = fallbackBlips[0];
    }
    if (!blip) return null;

    const embedId = blipEmbedId(blip);

    if (!embedId) return null;
    const asset = stagedAssets.get(embedId);
    if (!asset) return null;

    return {
      type: "image",
      attrs: {
        assetId: asset.id,
        alt,
        title,
        width,
        height,
      },
    };
  }

  function parseParagraph(
    p: Element,
    depth: number,
  ): {
    blocks: JSONContent[];
    listItem?: ListItemAcc;
    isPageBreak?: boolean;
  } {
    assertTreeDepth(depth);
    const pPr = findChildByLocalName(p, "pPr");

    // Check heading level
    const pStyle = findChildByLocalName(pPr, "pStyle");
    const styleVal = getValAttr(pStyle);
    let headingLevel: number | undefined;
    if (styleVal) {
      const match = /^Heading([1-6])$/i.exec(styleVal);
      if (match) headingLevel = Number(match[1]);
    }

    // Check alignment
    const jc = findChildByLocalName(pPr, "jc");
    const jcVal = getValAttr(jc);
    let textAlign: "center" | "right" | "justify" | undefined;
    if (jcVal === "center") textAlign = "center";
    else if (jcVal === "right") textAlign = "right";
    else if (jcVal === "both") textAlign = "justify";

    // Check list
    const numPr = findChildByLocalName(pPr, "numPr");
    let listKind: "ordered" | "bullet" | null = null;
    let listIlvl = 0;
    if (numPr) {
      const ilvlEl = findChildByLocalName(numPr, "ilvl");
      const numIdEl = findChildByLocalName(numPr, "numId");
      listIlvl = ilvlEl ? Number(getValAttr(ilvlEl) ?? "0") : 0;
      const numId = numIdEl ? (getValAttr(numIdEl) ?? "1") : "1";
      listKind = numKindMap.get(numId) ?? "bullet";
    }

    // Check standalone pageBreakBefore
    const pageBreakBefore = findChildByLocalName(pPr, "pageBreakBefore");
    const hasPageBreakBefore = isBooleanPropTrue(pageBreakBefore);

    const inlines: JSONContent[] = [];
    const imageBlocks: JSONContent[] = [];

    // Runs of this paragraph, through wrappers Word puts around them (content controls, smart tags, custom XML, simple fields).
    const walkInline = (parent: Element, wrapDepth: number, out: JSONContent[]): void => {
    assertTreeDepth(depth + wrapDepth);
    for (const child of Array.from(parent.children)) {
      const name = child.localName;

      if (name === "sdt" || name === "customXml") {
        const content = wrapperContent(child);
        if (content) walkInline(content, wrapDepth + 1, out);
      } else if (name === "smartTag" || name === "fldSimple") {
        walkInline(child, wrapDepth + 1, out);
      } else if (name === "r") {
        // Check for drawing inside run
        const drawings = getChildrenByLocalName(child, "drawing");
        for (const drawing of drawings) {
          const imgBlock = parseDrawing(drawing);
          if (imgBlock) imageBlocks.push(imgBlock);
        }
        // Run inlines
        out.push(...parseRun(child, depth + 1));
      } else if (name === "hyperlink") {
        const rId =
          child.getAttribute("r:id") ??
          child.getAttribute("id") ??
          child.getAttributeNS(
            "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
            "id",
          );
        const rel = rId ? relMap.get(rId) : null;
        const href = rel?.target ?? "";
        const isValidLink = /^(https?:|mailto:)/i.test(href);

        if (!isValidLink && href) {
          warnings.push(
            `Relative or unsupported link '${href}' was retained as plain text.`,
          );
        }

        const linkInlines: JSONContent[] = [];
        walkInline(child, wrapDepth + 1, linkInlines);

        if (isValidLink) {
          for (const item of linkInlines) {
            item.marks = [...(item.marks ?? []), { type: "link", attrs: { href } }];
          }
        }
        out.push(...linkInlines);
      } else if (name === "ins") {
        hasTrackedChanges = true;
        walkInline(child, wrapDepth + 1, out);
      } else if (name === "del") {
        hasTrackedChanges = true;
        // Omitted in accepted state
      } else if (name === "oMath" || name === "smartArt") {
        hasUnsupportedElements = true;
      }
    }
    };
    walkInline(p, 1, inlines);
    // A tab before any text is a first-line indent, not a gap between words.
    while (inlines.length > 0 && tabGaps.has(inlines[0])) inlines.shift();

    const blocks: JSONContent[] = [];
    if (hasPageBreakBefore) {
      blocks.push({ type: "pageBreak" });
    }

    if (imageBlocks.length > 0) {
      // Paragraph with images: emit inlines as paragraph, then images
      if (inlines.length > 0) {
        blocks.push({
          type: headingLevel ? "heading" : "paragraph",
          attrs: {
            ...(headingLevel ? { level: headingLevel } : {}),
            ...(textAlign ? { textAlign } : {}),
            ...(styleVal && /^caption$/i.test(styleVal) ? { paragraphStyle: "caption" } : {}),
          },
          content: inlines,
        });
      }
      for (const img of imageBlocks) {
        blocks.push(img);
      }
    } else {
      const pNode: JSONContent = {
        type: headingLevel ? "heading" : "paragraph",
        attrs: {
          ...(headingLevel ? { level: headingLevel } : {}),
          ...(textAlign ? { textAlign } : {}),
          ...(styleVal && /^caption$/i.test(styleVal) ? { paragraphStyle: "caption" } : {}),
        },
        content: inlines.length > 0 ? inlines : undefined,
      };

      if (listKind) {
        return {
          blocks,
          listItem: {
            kind: listKind,
            ilvl: listIlvl,
            paragraph: pNode,
          },
        };
      } else {
        blocks.push(pNode);
      }
    }

    return { blocks };
  }

  type TableRowInfo = { header: boolean; cells: TableCellInfo[] };
  type TableCellInfo = { colspan: number; merge: "restart" | "continue" | null; width: number | null; blocks: JSONContent[] };

  const isEmptyParagraph = (block: JSONContent) =>
    block.type === "paragraph" && (block.content ?? []).length === 0;

  /** Lays Word cells on the real grid: continuation cells extend the cell above (text kept), merges stop at 50 rows,
   *  no row is ever empty, and every row is padded to the grid width. Returns null when no grid fits. */
  function layTableOnGrid(rowInfos: TableRowInfo[]): JSONContent | null {
    type Placed = { node: JSONContent; colspan: number; rows: number };
    let open = new Map<number, Placed>(); // grid column -> merged cell that may continue into this row
    const rowNodes: { fresh: Placed[] }[] = [];

    for (const info of rowInfos) {
      const attempt = (allowContinue: boolean) => {
        const fresh: Placed[] = [];
        const continued: { placed: Placed; extra: JSONContent[] }[] = [];
        const nextOpen = new Map<number, Placed>();
        let column = 0;
        for (const cell of info.cells) {
          const above = open.get(column);
          if (allowContinue && cell.merge === "continue" && above && above.colspan === cell.colspan && above.rows < 50) {
            continued.push({ placed: above, extra: cell.blocks.filter((block) => !isEmptyParagraph(block)) });
            nextOpen.set(column, above);
          } else {
            const node: JSONContent = {
              type: info.header ? "tableHeader" : "tableCell",
              attrs: {
                colspan: cell.colspan,
                rowspan: 1,
                ...(cell.width ? { colwidth: Array.from({ length: cell.colspan }, () => cell.width! / cell.colspan) } : {}),
              },
              content: cell.blocks,
            };
            const placed = { node, colspan: cell.colspan, rows: 1 };
            fresh.push(placed);
            if (cell.merge) nextOpen.set(column, placed);
          }
          column += cell.colspan;
        }
        return { fresh, continued, nextOpen };
      };
      let result = attempt(true);
      // A row of only continuations would be an empty row: start those cells afresh instead (their text stays).
      if (result.fresh.length === 0) result = attempt(false);
      for (const { placed, extra } of result.continued) {
        placed.rows += 1;
        if (extra.length > 0) placed.node.content = [...(placed.node.content ?? []), ...extra];
      }
      open = result.nextOpen;
      rowNodes.push({ fresh: result.fresh });
    }

    for (const row of rowNodes) for (const placed of row.fresh) placed.node.attrs = { ...placed.node.attrs, rowspan: placed.rows };

    // Simulate the grid the way the table checks do, to find the width and the padding each row needs.
    const taken: boolean[][] = rowNodes.map(() => []);
    const rowEnd: number[] = [];
    let width = 0;
    rowNodes.forEach((row, r) => {
      let column = 0;
      for (const placed of row.fresh) {
        while (taken[r][column]) column++;
        const down = Number(placed.node.attrs?.rowspan ?? 1);
        for (let rr = r; rr < Math.min(rowNodes.length, r + down); rr++)
          for (let cc = column; cc < column + placed.colspan; cc++) taken[rr][cc] = true;
        column += placed.colspan;
      }
      rowEnd.push(column);
      width = Math.max(width, column, taken[r].length);
    });
    const padded = rowNodes.map((row, r) => {
      const cells = row.fresh.map((placed) => placed.node);
      for (let c = rowEnd[r]; c < width; c++) {
        if (!taken[r][c]) cells.push({ type: "tableCell", attrs: { colspan: 1, rowspan: 1 }, content: [{ type: "paragraph" }] });
      }
      return cells;
    });
    if (padded.some((cells) => cells.length === 0)) return null;
    return { type: "table", content: padded.map((cells) => ({ type: "tableRow", content: cells })) };
  }

  /** The old, always-valid shape: every Word cell becomes one plain cell. */
  function flattenTable(rowInfos: TableRowInfo[]): JSONContent {
    const rows = rowInfos.map((info) =>
      info.cells.map((cell): JSONContent => ({
        type: info.header ? "tableHeader" : "tableCell",
        attrs: { colspan: 1, rowspan: 1 },
        content: cell.blocks,
      })),
    );
    const maxCols = Math.max(1, ...rows.map((cells) => cells.length));
    for (const cells of rows)
      while (cells.length < maxCols) cells.push({ type: "tableCell", attrs: { colspan: 1, rowspan: 1 }, content: [{ type: "paragraph" }] });
    return { type: "table", content: rows.map((cells) => ({ type: "tableRow", content: cells })) };
  }

  function tableIsAccepted(table: JSONContent): boolean {
    try {
      const probe = newProject("probe");
      probe.entries[0].content = { type: "doc", content: [table] };
      validateProject(probe);
      return true;
    } catch {
      return false;
    }
  }

  /** A cell's paragraphs, in order, through content controls; a table nested in the cell keeps its text as paragraphs. */
  function cellBlocks(parent: Element, depth: number): JSONContent[] {
    assertTreeDepth(depth);
    const blocks: JSONContent[] = [];
    for (const child of Array.from(parent.children)) {
      if (child.localName === "p") {
        const parsed = parseParagraph(child, depth + 1);
        blocks.push(...parsed.blocks);
        if (parsed.listItem) blocks.push(parsed.listItem.paragraph);
      } else if (child.localName === "sdt" || child.localName === "customXml") {
        const content = wrapperContent(child);
        if (content) blocks.push(...cellBlocks(content, depth + 1));
      } else if (child.localName === "tbl") {
        nestedTablesFlattened = true;
        for (const row of childrenThroughControls(child, "tr"))
          for (const cell of childrenThroughControls(row, "tc")) blocks.push(...cellBlocks(cell, depth + 1));
      }
    }
    return blocks;
  }

  function parseTable(tbl: Element, depth: number): JSONContent | null {
    assertTreeDepth(depth);
    const rowInfos: TableRowInfo[] = [];
    const trElems = childrenThroughControls(tbl, "tr");

    for (let rIdx = 0; rIdx < trElems.length; rIdx++) {
      const tr = trElems[rIdx];
      const trPr = findChildByLocalName(tr, "trPr");
      const header =
        rIdx === 0 &&
        (findChildByLocalName(trPr, "tblHeader") !== null ||
          isBooleanPropTrue(findChildByLocalName(trPr, "tblHeader")));

      const cells: TableCellInfo[] = [];
      for (const tc of childrenThroughControls(tr, "tc")) {
        const tcPr = findChildByLocalName(tc, "tcPr");
        const parsedSpan = Number(getValAttr(findChildByLocalName(tcPr, "gridSpan")) ?? "1");
        const colspan = Number.isInteger(parsedSpan) ? Math.max(1, Math.min(50, parsedSpan)) : 1;
        const vMerge = findChildByLocalName(tcPr, "vMerge");
        const mergeKind = vMerge ? (getValAttr(vMerge) ?? "continue") : null;

        const widthNode = findChildByLocalName(tcPr, "tcW");
        const widthType = widthNode?.getAttribute("w:type") ?? widthNode?.getAttribute("type") ?? "dxa";
        const widthValue = Number(widthNode?.getAttribute("w:w") ?? widthNode?.getAttribute("w") ?? widthNode?.getAttributeNS("http://schemas.openxmlformats.org/wordprocessingml/2006/main", "w"));
        const width = widthType === "dxa" && Number.isFinite(widthValue) && widthValue > 0
          ? Math.min(100000, widthValue / 15)
          : null;

        const blocks = cellBlocks(tc, depth);
        // Guaranteed at least one block element
        if (blocks.length === 0) blocks.push({ type: "paragraph" });

        cells.push({ colspan, merge: mergeKind === null ? null : mergeKind === "restart" ? "restart" : "continue", width, blocks });
      }
      rowInfos.push({ header, cells });
    }
    if (rowInfos.length === 0) return null; // a table with no rows has nothing to import

    const laid = layTableOnGrid(rowInfos);
    if (laid && tableIsAccepted(laid)) return laid;
    // Safety net: never refuse the whole file over one table.
    if (rowInfos.some((info) => info.cells.some((cell) => cell.merge || cell.colspan > 1))) tablesFlattened = true;
    return flattenTable(rowInfos);
  }

  // Iterate body children
  const documentBlocks: JSONContent[] = [];
  let pendingListItems: ListItemAcc[] = [];

  function flushListItems() {
    if (pendingListItems.length > 0) {
      documentBlocks.push(...buildNestedList(pendingListItems));
      pendingListItems = [];
    }
  }

  /** Body blocks in order, through content controls and custom XML wrappers. */
  function bodyBlocks(parent: Element, depth: number): Element[] {
    assertTreeDepth(depth);
    const out: Element[] = [];
    for (const child of Array.from(parent.children)) {
      if (child.localName === "ins") {
        hasTrackedChanges = true;
        out.push(...bodyBlocks(child, depth + 1));
      } else if (child.localName === "sdt" || child.localName === "customXml") {
        const content = wrapperContent(child);
        if (content) out.push(...bodyBlocks(content, depth + 1));
      } else out.push(child);
    }
    return out;
  }

  for (const child of bodyBlocks(body, 1)) {
    checkAbortSignal(signal);
    const name = child.localName;

    if (name === "p") {
      const parsed = parseParagraph(child, 1);
      if (parsed.listItem) {
        pendingListItems.push(parsed.listItem);
      } else {
        flushListItems();
        const captionBlock = parsed.blocks.length === 1 && parsed.blocks[0].type === "paragraph" && parsed.blocks[0].attrs?.paragraphStyle === "caption";
        const previous = documentBlocks[documentBlocks.length - 1];
        if (captionBlock && previous?.type === "image") {
          const caption = textOf({ type: "doc", content: parsed.blocks[0].content ?? [] }).trim();
          if (caption) previous.attrs = { ...(previous.attrs ?? {}), caption };
        } else {
          documentBlocks.push(...parsed.blocks);
        }
      }
    } else if (name === "tbl") {
      flushListItems();
      const table = parseTable(child, 1);
      if (table) documentBlocks.push(table);
    } else if (name === "del") {
      hasTrackedChanges = true;
    }
  }

  flushListItems();

  // The model keeps Word gridSpan and vMerge as native cell spans; only a table that fits no grid is flattened.
  if (tablesFlattened) {
    warnings.push("Merged table cells were flattened to standard cells.");
  }
  if (nestedTablesFlattened) {
    warnings.push("Tables inside table cells were imported as plain paragraphs in the cell.");
  }
  if (hasTrackedChanges) {
    warnings.push(
      "Document contains tracked changes; revisions were imported in their accepted state.",
    );
  }
  if (hasUnsupportedElements) {
    warnings.push("Unsupported elements (such as equations or shapes) were omitted.");
  }

  const finalBlocks =
    documentBlocks.length > 0 ? documentBlocks : [{ type: "paragraph" }];

  const project = newProject(docxTitle(filename));
  project.entries[0].content = { type: "doc", content: finalBlocks };
  project.entries[0].text = textOf(project.entries[0].content);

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
      images: counts.images,
      tables: counts.tables,
      notes: footnotes.length,
    },
    format: "DOCX",
    filename,
  };
}

export async function previewWriting(
  bytes: ArrayBuffer,
  filename: string,
  options?: { signal?: AbortSignal },
): Promise<ImportDraft> {
  const isDocx = /\.docx$/i.test(filename);
  const isHtml = /\.(html|htm)$/i.test(filename);

  if (isDocx) {
    return previewDocx(bytes, filename, options);
  }

  if (isHtml) {
    return previewHtml(bytes, filename, options);
  }

  if (/\.zip$/i.test(filename)) {
    // Dynamic import keeps the bundle code in its own chunk.
    const { importMarkdownBundle } = await import("../export/markdownBundle");
    return importMarkdownBundle(bytes, filename, options);
  }

  // Plain text / Markdown fallback
  const preview = previewManuscript(bytes, filename);
  const content = preview.project.entries[0].content.content ?? [];

  let paragraphs = 0;
  let images = 0;
  let tables = 0;
  for (const n of content) {
    if (n.type === "paragraph") paragraphs++;
    else if (n.type === "image") images++;
    else if (n.type === "table") tables++;
  }

  return {
    project: preview.project,
    assets: [],
    warnings: preview.warnings,
    counts: {
      paragraphs,
      images,
      tables,
      notes: preview.project.research?.footnotes?.length ?? 0,
    },
    format: preview.format,
    filename: preview.filename,
  };
}

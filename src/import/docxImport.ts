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
import { headingLevelOf, listOfStyle, paragraphLookOf, readStyles, styleKind, runMarksOf, type StyleTable } from "./docxStyles";

export function docxTitle(filename: string): string {
  return filename.replace(/\.docx$/i, "").trim() || "Imported writing";
}

/** True when an element at or below `el` has this local name (a text box can sit several wrappers deep). */
function hasDescendantNamed(el: Element, name: string, depth: number): boolean {
  assertTreeDepth(depth);
  if (el.localName === name) return true;
  return Array.from(el.children).some((c) => hasDescendantNamed(c, name, depth + 1));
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
const BRIGHT_ORANGE_MIN = 224; // brightest channel of a hue-38-to-50 colour that counts as orange, not yellow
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
  // Word's bright orange (FFC000, hue 45) sits in the yellow sector with the app's dark yellow (hue 45 too): only the bright ones are orange.
  const name = hue >= 38 && hue < 50 && max >= BRIGHT_ORANGE_MIN ? "orange" : HUE_SECTORS.find(([end]) => hue < end)![1];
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
  /** First number of an ordered list (Word's start value); 1 when absent. */
  start?: number;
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
      if (item.kind === "ordered") listNode.attrs = { start: item.start ?? 1 };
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
          if (item.kind === "ordered") listNode.attrs = { start: item.start ?? 1 };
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
        if (item.kind === "ordered") listNode.attrs = { start: item.start ?? 1 };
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

function firstDescendantByLocalName(root: Element, name: string): Element | null {
  for (const child of Array.from(root.children)) {
    if (child.localName === name) return child;
    const found = firstDescendantByLocalName(child, name);
    if (found) return found;
  }
  return null;
}

function relationshipId(el: Element): string | null {
  return (
    el.getAttribute("r:id") ??
    el.getAttribute("id") ??
    el.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id")
  );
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

  // 5. Footnotes and endnotes (word/footnotes.xml, word/endnotes.xml); both become notes
  const docxFootnoteMap = new Map<string, string>();
  const docxEndnoteMap = new Map<string, string>();
  const footnotes: Footnote[] = [];
  async function readNotes(path: string, tag: "footnote" | "endnote", idMap: Map<string, string>): Promise<number> {
    const entry = zip.file(path);
    if (!entry) return 0;
    const xml = await entry.async("text");
    validateXmlSafe(xml);
    const noteDoc = new DOMParser().parseFromString(xml, "application/xml");
    let found = 0;
    for (const noteEl of getChildrenByLocalName(noteDoc.documentElement, tag)) {
      const wId = noteEl.getAttribute("w:id") ?? noteEl.getAttribute("id") ?? "";
      const wType = noteEl.getAttribute("w:type") ?? noteEl.getAttribute("type") ?? "";
      if (
        wType === "separator" ||
        wType === "continuationSeparator" ||
        wType === "continuationNotice" ||
        Number(wId) <= 0
      ) {
        continue;
      }

      const pTexts: string[] = [];
      for (const p of childrenThroughControls(noteEl, "p")) {
        const combined = noteInlineText(p, 1).trim();
        if (combined) pTexts.push(combined);
      }

      const noteText = pTexts.join("\n\n").trim();
      if (noteText) {
        const internalId = crypto.randomUUID();
        idMap.set(wId, internalId);
        footnotes.push({ id: internalId, text: noteText });
        found++;
      }
    }
    return found;
  }
  const footnoteCount = await readNotes("word/footnotes.xml", "footnote", docxFootnoteMap);
  const endnoteCount = await readNotes("word/endnotes.xml", "endnote", docxEndnoteMap);
  if (footnoteCount > 0 && endnoteCount > 0) {
    warnings.push("This file has footnotes and endnotes; all of them became notes.");
  }

  // 6. Numbering definitions (word/numbering.xml): per list and level, ordered or bullet and the first number.
  type ListLevel = { kind: "ordered" | "bullet"; start: number };
  const listLevels = new Map<string, Map<number, ListLevel>>(); // numId -> ilvl -> level
  const numberingEntry = zip.file("word/numbering.xml");
  if (numberingEntry) {
    const numXml = await numberingEntry.async("text");
    validateXmlSafe(numXml);
    const numDoc = new DOMParser().parseFromString(numXml, "application/xml");
    const root = numDoc.documentElement;

    const wordAttr = (el: Element | null, name: string): string | null =>
      el
        ? (el.getAttribute(`w:${name}`) ??
          el.getAttribute(name) ??
          el.getAttributeNS("http://schemas.openxmlformats.org/wordprocessingml/2006/main", name))
        : null;
    const startOf = (lvl: Element | null): number | null => {
      const v = Number(getValAttr(findChildByLocalName(lvl, "start")));
      return Number.isInteger(v) && v >= 0 ? v : null;
    };

    // abstractNumId -> ilvl -> level
    const abstractMap = new Map<string, Map<number, ListLevel>>();
    for (const absEl of getChildrenByLocalName(root, "abstractNum")) {
      const levels = new Map<number, ListLevel>();
      for (const lvl of getChildrenByLocalName(absEl, "lvl")) {
        const ilvl = Number(wordAttr(lvl, "ilvl") ?? "0");
        const fmt = getValAttr(findChildByLocalName(lvl, "numFmt"));
        levels.set(ilvl, { kind: fmt === "bullet" || fmt === "none" ? "bullet" : "ordered", start: startOf(lvl) ?? 1 });
      }
      abstractMap.set(wordAttr(absEl, "abstractNumId") ?? "", levels);
    }

    for (const numEl of getChildrenByLocalName(root, "num")) {
      const numId = wordAttr(numEl, "numId") ?? "";
      const absId = getValAttr(findChildByLocalName(numEl, "abstractNumId")) ?? "";
      const levels = new Map<number, ListLevel>();
      for (const [ilvl, level] of abstractMap.get(absId) ?? []) levels.set(ilvl, { ...level });
      for (const ov of getChildrenByLocalName(numEl, "lvlOverride")) {
        const ilvl = Number(wordAttr(ov, "ilvl") ?? "0");
        const level = levels.get(ilvl);
        const start = Number(getValAttr(findChildByLocalName(ov, "startOverride"))) ;
        const own = startOf(findChildByLocalName(ov, "lvl"));
        const value = Number.isInteger(start) && findChildByLocalName(ov, "startOverride") ? start : own;
        if (level && value !== null && value >= 0) level.start = value;
      }
      listLevels.set(numId, levels);
    }
  }

  // 6b. Word styles (word/styles.xml): heading levels and the bold, italic, underline and strike a style gives.
  let styleTable: StyleTable = new Map();
  const stylesEntry = zip.file("word/styles.xml");
  if (stylesEntry) {
    const stylesXml = await stylesEntry.async("text");
    validateXmlSafe(stylesXml);
    styleTable = readStyles(stylesXml);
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
  // A marker left in a paragraph's inline list where a picture sat; the paragraph is split there (body paragraphs only).
  const pictureAt = new WeakMap<JSONContent, JSONContent[]>();
  /** The hard breaks parseRun made from a page-type w:br, so parseParagraph can turn them into page breaks. */
  const pageBreakRuns = new WeakSet<JSONContent>();
  let textBoxesOmitted = false;
  let nestedTablesFlattened = false;
  let hasUnsupportedElements = false;
  let symbolOmitted = false;

  function parseRun(r: Element, depth: number, paragraphStyle: string | null = null, inHeading = false): JSONContent[] {
    assertTreeDepth(depth);
    const rPr = findChildByLocalName(r, "rPr");
    const marks: { type: string; attrs?: Record<string, unknown> }[] = [];

    // What the paragraph style and the character style give; a property written on the run itself wins.
    const characterStyle = getValAttr(findChildByLocalName(rPr, "rStyle"));
    const styled = styleTable.size > 0
      ? runMarksOf(styleTable, [paragraphStyle, characterStyle].filter((id): id is string => Boolean(id)))
      : {};
    const bElem = findChildByLocalName(rPr, "b");
    const iElem = findChildByLocalName(rPr, "i");
    // The editor draws headings bold, so a heading gains no bold mark from its style.
    if (bElem ? isBooleanPropTrue(bElem) : !inHeading && styled.bold) marks.push({ type: "bold" });
    if (iElem ? isBooleanPropTrue(iElem) : styled.italic) marks.push({ type: "italic" });

    const uElem = findChildByLocalName(rPr, "u");
    const uVal = uElem ? (getValAttr(uElem) ?? "single") : null;
    if (uElem ? uVal !== "none" && uVal !== "false" && uVal !== "0" : styled.underline) {
      marks.push({ type: "underline" });
    }

    const strikeElem =
      findChildByLocalName(rPr, "strike") ?? findChildByLocalName(rPr, "dstrike");
    if (strikeElem ? isBooleanPropTrue(strikeElem) : styled.strike) marks.push({ type: "strike" });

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
      } else if (name === "noBreakHyphen") {
        // The PDF exporter has no guaranteed glyph for U+2011, so it is an ordinary hyphen (Q16).
        inlines.push({ type: "text", text: "-", ...(marks.length > 0 ? { marks } : {}) });
      } else if (name === "cr") {
        inlines.push({ type: "hardBreak" });
      } else if (name === "sym") {
        symbolOmitted = true;
      } else if (name === "br") {
        const typeAttr = child.getAttribute("w:type") ?? child.getAttribute("type");
        const lineBreak: JSONContent = { type: "hardBreak" };
        // A page break is marked so parseParagraph can split the paragraph there; elsewhere it stays a line break.
        if (typeAttr === "page") pageBreakRuns.add(lineBreak);
        inlines.push(lineBreak);
      } else if (name === "footnoteReference" || name === "endnoteReference") {
        const wId = child.getAttribute("w:id") ?? child.getAttribute("id") ?? "";
        const isEnd = name === "endnoteReference";
        const internalId = (isEnd ? docxEndnoteMap : docxFootnoteMap).get(wId);
        if (internalId) {
          inlines.push({
            type: "footnoteReference",
            attrs: { id: internalId },
          });
        } else {
          warnings.push(
            `${isEnd ? "Endnote" : "Footnote"} reference '${wId}' was missing from ${isEnd ? "endnotes" : "footnotes"}.xml and was rendered as plain text.`,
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

  function parseDrawing(drawingEl: Element, linkHref: string | null = null): JSONContent | null {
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

    // Find blip (by local name: the file may use any prefix for the drawing namespace)
    const blip = firstDescendantByLocalName(drawingEl, "blip");
    if (!blip) return null;

    const embedId = blipEmbedId(blip);

    if (!embedId) return null;
    const asset = stagedAssets.get(embedId);
    if (!asset) return null;

    // A link on the picture: the link it sits inside, else the click link Word writes on the drawing's docPr.
    let href: string | null = linkHref;
    if (!href && docPr) {
      const click = findChildByLocalName(docPr, "hlinkClick");
      const clickId = click ? relationshipId(click) : null;
      const target = clickId ? relMap.get(clickId)?.target ?? "" : "";
      if (/^(https?:|mailto:)/i.test(target)) href = target;
      else if (target) warnings.push(`Relative or unsupported link '${target}' was retained as plain text.`);
    }

    return {
      type: "image",
      attrs: {
        assetId: asset.id,
        alt,
        title,
        width,
        height,
        href,
      },
    };
  }

  function parseParagraph(
    p: Element,
    depth: number,
    inCell = false,
  ): {
    blocks: JSONContent[];
    listItem?: ListItemAcc;
    isPageBreak?: boolean;
    quote?: boolean;
  } {
    assertTreeDepth(depth);
    const pPr = findChildByLocalName(p, "pPr");

    // Check heading level
    const pStyle = findChildByLocalName(pPr, "pStyle");
    const styleVal = getValAttr(pStyle);
    let headingLevel: number | undefined = headingLevelOf(styleTable, styleVal ?? undefined, pPr);
    if (headingLevel === undefined && styleVal) {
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

    // Check list: the paragraph's own numPr, else the one its paragraph style carries (never on a heading).
    const numPr = findChildByLocalName(pPr, "numPr");
    const styleList = !numPr && headingLevel === undefined ? listOfStyle(styleTable, styleVal ?? undefined) : undefined;
    let listKind: "ordered" | "bullet" | null = null;
    let listIlvl = 0;
    let listStart = 1;
    if (numPr || styleList) {
      const ilvlEl = numPr ? findChildByLocalName(numPr, "ilvl") : null;
      const numIdEl = numPr ? findChildByLocalName(numPr, "numId") : null;
      const numId = numPr ? (numIdEl ? (getValAttr(numIdEl) ?? "1") : "1") : styleList!.numId;
      listIlvl = ilvlEl ? Number(getValAttr(ilvlEl) ?? "0") : (styleList?.ilvl ?? 0);
      if (numId !== "0") {
        const level = listLevels.get(numId)?.get(listIlvl);
        listKind = level?.kind ?? "bullet";
        listStart = level?.start ?? 1;
      }
    }

    // Check standalone pageBreakBefore
    const pageBreakBefore = findChildByLocalName(pPr, "pageBreakBefore");
    const hasPageBreakBefore = isBooleanPropTrue(pageBreakBefore);

    const inlines: JSONContent[] = [];
    const imageBlocks: JSONContent[] = [];

    // Runs of this paragraph, through wrappers Word puts around them (content controls, smart tags, custom XML, simple fields).
    // A field made of field characters: the outermost one only. `href` is its link address (when it is a web or mail link).
    let fieldDepth = 0;
    let fieldInstr = "";
    let fieldInResult = false;
    let fieldHref = "";
    // The address of the link whose children are being walked (a picture inside it becomes a linked picture).
    let linkHref: string | null = null;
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
        const runPictures: JSONContent[] = [];
        for (const drawing of drawings) {
          const imgBlock = parseDrawing(drawing, linkHref ?? (fieldHref || null));
          if (imgBlock) {
            imageBlocks.push(imgBlock);
            runPictures.push(imgBlock);
          }
        }
        if (!textBoxesOmitted && Array.from(child.children).some((c) => hasDescendantNamed(c, "txbxContent", depth + wrapDepth))) {
          textBoxesOmitted = true;
        }
        // Field characters: walk them in order; instruction text is never content.
        for (const c of Array.from(child.children)) {
          if (c.localName === "fldChar") {
            const kind = c.getAttribute("w:fldCharType") ?? c.getAttribute("fldCharType");
            if (kind === "begin") {
              if (fieldDepth++ === 0) { fieldInstr = ""; fieldInResult = false; fieldHref = ""; }
            } else if (kind === "separate") {
              if (fieldDepth === 1 && !fieldInResult) {
                fieldInResult = true;
                const m = /^\s*HYPERLINK\s+"([^"]*)"(.*)$/is.exec(fieldInstr);
                if (m && !/\\[lm]\b/i.test(m[2]) && /^https?:/i.test(m[1])) fieldHref = m[1];
              }
            } else if (kind === "end") {
              if (fieldDepth > 0 && --fieldDepth === 0) { fieldInResult = false; fieldHref = ""; fieldInstr = ""; }
            }
          } else if (c.localName === "instrText" && fieldDepth === 1 && !fieldInResult) {
            fieldInstr += c.textContent ?? "";
          }
        }
        if (fieldDepth > 0 && !fieldInResult) continue; // the instruction part of a field shows nothing
        // Run inlines
        const runInlines = parseRun(child, depth + 1, styleVal, headingLevel !== undefined);
        if (fieldHref && fieldDepth === 1) {
          for (const item of runInlines) item.marks = [...(item.marks ?? []), { type: "link", attrs: { href: fieldHref } }];
        }
        out.push(...runInlines);
        if (runPictures.length > 0) {
          const marker: JSONContent = { type: "pictureHere" };
          pictureAt.set(marker, runPictures);
          out.push(marker);
        }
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
        const outerLinkHref = linkHref;
        if (isValidLink) linkHref = href;
        walkInline(child, wrapDepth + 1, linkInlines);
        linkHref = outerLinkHref;

        if (isValidLink) {
          for (const item of linkInlines) {
            item.marks = [...(item.marks ?? []), { type: "link", attrs: { href } }];
          }
        }
        out.push(...linkInlines);
      } else if (name === "ins" || name === "moveTo") {
        hasTrackedChanges = true;
        walkInline(child, wrapDepth + 1, out);
      } else if (name === "del" || name === "moveFrom") {
        hasTrackedChanges = true;
        // Omitted in accepted state
      } else if (name === "oMath" || name === "smartArt") {
        hasUnsupportedElements = true;
      }
    }
    };
    walkInline(p, 1, inlines);
    // Pictures split a body paragraph where they sat; in a list item or a table cell they follow the paragraph, as before.
    const splitAtPictures = !listKind && !inCell && inlines.some((n) => pictureAt.has(n));
    if (!splitAtPictures) {
      for (let i = inlines.length - 1; i >= 0; i--) if (pictureAt.has(inlines[i])) inlines.splice(i, 1);
    }
    // A page break inside a paragraph splits it into paragraphs with a page break between; in a list item or a table cell
    // there is no safe place for a page break, so it stays a line break there.
    const parts: JSONContent[][] = [[]];
    if (!listKind && !inCell && inlines.some((n) => pageBreakRuns.has(n))) {
      for (const n of inlines) {
        if (pageBreakRuns.has(n)) parts.push([]);
        else parts[parts.length - 1].push(n);
      }
    } else {
      parts[0] = inlines;
    }

    // Indents and spacing: the paragraph's own style chain (never Normal or the document defaults), then what is written on it.
    // Headings and list items keep none (the editor and the list draw them). A Quote paragraph gets no side indent: the quote block adds it.
    const isQuote = !headingLevel && !listKind && !inCell && styleKind(styleTable, styleVal ?? undefined) === "quote";
    // `stripSides` drops the style's side indents (a Quote paragraph that is wrapped in a block quote).
    const lookOf = (stripSides: boolean) => {
      const look: Record<string, string> = {};
      let lookFirstLine: number | undefined;
      if (headingLevel || listKind) return { look, lookFirstLine };
      const fromStyle = paragraphLookOf(styleTable, styleVal ?? undefined);
      if (stripSides) {
        delete fromStyle.indentLeft;
        delete fromStyle.indentRight;
      }
      const ind = findChildByLocalName(pPr, "ind");
      const sp = findChildByLocalName(pPr, "spacing");
      const pts = (el: Element | null, ...names: string[]): number | undefined => {
        for (const n of names) {
          const raw = el?.getAttribute(`w:${n}`) ?? el?.getAttribute(n) ?? null;
          if (raw !== null && raw !== "" && Number.isFinite(Number(raw))) return Number(raw) / 20;
        }
        return undefined;
      };
      const hanging = pts(ind, "hanging");
      const lineRule = sp?.getAttribute("w:lineRule") ?? sp?.getAttribute("lineRule") ?? null;
      const lineRaw = pts(sp, "line");
      const direct = {
        indentLeft: pts(ind, "left", "start"),
        indentRight: pts(ind, "right", "end"),
        firstLine: hanging !== undefined ? -hanging : pts(ind, "firstLine"),
        before: pts(sp, "before"),
        after: pts(sp, "after"),
        line: lineRaw !== undefined && (lineRule === null || lineRule === "auto") ? lineRaw / 12 : undefined,
      };
      const merged = { ...fromStyle };
      for (const [k, v] of Object.entries(direct)) if (v !== undefined) (merged as Record<string, number>)[k] = v;
      // A hanging indent (a negative first line, from the paragraph or its style) is left out: the editor and the
      // Word export take no negative first line. The first line stays where Word draws it: the left indent less the hang.
      if (merged.firstLine !== undefined && merged.firstLine < 0) {
        if (merged.indentLeft !== undefined) merged.indentLeft = Math.max(0, merged.indentLeft + merged.firstLine);
        delete merged.firstLine;
      }
      const inches = (n: number) => (n === 0 ? "0" : `${Math.round((n / 72) * 100) / 100}in`);
      const pt = (n: number) => `${Math.round(n * 100) / 100}pt`;
      if (merged.indentLeft !== undefined) look.indentLeft = inches(merged.indentLeft);
      if (merged.indentRight !== undefined) look.indentRight = inches(merged.indentRight);
      if (merged.firstLine !== undefined) {
        look.firstLineIndent = inches(merged.firstLine);
        lookFirstLine = merged.firstLine;
      }
      if (merged.before !== undefined) look.spaceBefore = pt(merged.before);
      if (merged.after !== undefined) look.spaceAfter = pt(merged.after);
      if (merged.line !== undefined) look.lineHeight = String(Math.round(merged.line * 100) / 100);
      return { look, lookFirstLine };
    };
    const { look, lookFirstLine } = lookOf(isQuote);

    // A tab before any text is a first-line indent, not a gap between words: one tab is half an inch, up to two inches.
    const paragraphOf = (part: JSONContent[]): JSONContent => {
      let leadingTabs = 0;
      while (part.length > 0 && tabGaps.has(part[0])) {
        part.shift();
        leadingTabs += 1;
      }
      const firstLineIndent = leadingTabs > 0 && part.length > 0 && !headingLevel ? `${Math.min(leadingTabs, 4) / 2}in` : undefined;
      return {
        type: headingLevel ? "heading" : "paragraph",
        attrs: {
          ...(headingLevel ? { level: headingLevel } : {}),
          ...(textAlign ? { textAlign } : {}),
          ...(styleVal && /^caption$/i.test(styleVal) ? { paragraphStyle: "caption" } : {}),
          ...look,
          ...(firstLineIndent && !lookFirstLine ? { firstLineIndent } : {}),
        },
        content: part.length > 0 ? part : undefined,
      };
    };

    const blocks: JSONContent[] = [];
    if (hasPageBreakBefore) {
      blocks.push({ type: "pageBreak" });
    }

    if (splitAtPictures) {
      // Paragraph, picture, paragraph in the order they were written; a page break between parts is kept; empty parts are dropped.
      let current: JSONContent[] = [];
      const flush = () => {
        const node = paragraphOf(current);
        if (node.content) blocks.push(node);
        current = [];
      };
      for (const n of inlines) {
        const pictures = pictureAt.get(n);
        if (pictures) {
          flush();
          blocks.push(...pictures);
        } else if (pageBreakRuns.has(n)) {
          flush();
          blocks.push({ type: "pageBreak" });
        } else current.push(n);
      }
      flush();
    } else if (parts.length > 1) {
      // Parts with no text are dropped (a break at the very start or end, or two in a row, leaves no empty paragraph).
      parts.forEach((part, index) => {
        if (index > 0) blocks.push({ type: "pageBreak" });
        const node = paragraphOf(part);
        if (node.content) blocks.push(node);
      });
      for (const img of imageBlocks) blocks.push(img);
    } else if (imageBlocks.length > 0) {
      // Paragraph with images: emit inlines as paragraph, then images
      if (inlines.length > 0) {
        blocks.push(paragraphOf(inlines));
      }
      for (const img of imageBlocks) {
        blocks.push(img);
      }
    } else {
      const pNode = paragraphOf(inlines);

      if (listKind) {
        return {
          blocks,
          listItem: {
            kind: listKind,
            ilvl: listIlvl,
            start: listStart,
            paragraph: pNode,
          },
        };
      } else {
        blocks.push(pNode);
      }
    }

    // Only a Quote paragraph that is all paragraphs is wrapped in a block quote (the body loop); one holding a
    // picture or a page break is not, so it keeps its style's side indents.
    const wrapped = isQuote && blocks.every((b) => b.type === "paragraph");
    if (isQuote && !wrapped) {
      const sides = lookOf(false).look;
      for (const b of blocks) {
        if (b.type !== "paragraph" || !b.attrs) continue;
        for (const k of ["indentLeft", "indentRight"]) {
          if (sides[k] !== undefined) b.attrs[k] = sides[k];
          else delete b.attrs[k];
        }
      }
    }
    return { blocks, ...(wrapped ? { quote: true } : {}) };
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
    let items: ListItemAcc[] = [];
    const flush = () => {
      blocks.push(...buildNestedList(items));
      items = [];
    };
    for (const child of Array.from(parent.children)) {
      if (child.localName === "p") {
        const parsed = parseParagraph(child, depth + 1, true);
        if (parsed.listItem) {
          items.push(parsed.listItem);
          continue;
        }
        flush();
        blocks.push(...parsed.blocks);
      } else if (child.localName === "sdt" || child.localName === "customXml") {
        flush();
        const content = wrapperContent(child);
        if (content) blocks.push(...cellBlocks(content, depth + 1));
      } else if (child.localName === "tbl") {
        flush();
        nestedTablesFlattened = true;
        for (const row of childrenThroughControls(child, "tr"))
          for (const cell of childrenThroughControls(row, "tc")) blocks.push(...cellBlocks(cell, depth + 1));
      }
    }
    flush();
    return blocks;
  }

  function parseTable(tbl: Element, depth: number): JSONContent | null {
    assertTreeDepth(depth);
    const rowInfos: TableRowInfo[] = [];
    const trElems = childrenThroughControls(tbl, "tr");
    let headerRun = true;

    for (let rIdx = 0; rIdx < trElems.length; rIdx++) {
      const tr = trElems[rIdx];
      const trPr = findChildByLocalName(tr, "trPr");
      // A header row: every row from the top that carries tblHeader (a header row after a body row is a body row).
      if (!headerRun || !isBooleanPropTrue(findChildByLocalName(trPr, "tblHeader"))) headerRun = false;
      const header = headerRun;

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
  let lastQuote: JSONContent | null = null;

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
      if (child.localName === "ins" || child.localName === "moveTo") {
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
        } else if (parsed.quote && parsed.blocks.every((b) => b.type === "paragraph")) {
          // Consecutive Quote paragraphs share one block quote.
          const previousBlock = documentBlocks[documentBlocks.length - 1];
          if (previousBlock && previousBlock === lastQuote) previousBlock.content!.push(...parsed.blocks);
          else documentBlocks.push((lastQuote = { type: "blockquote", content: [...parsed.blocks] }));
        } else {
          documentBlocks.push(...parsed.blocks);
        }
      }
    } else if (name === "tbl") {
      flushListItems();
      const table = parseTable(child, 1);
      if (table) documentBlocks.push(table);
    } else if (name === "del" || name === "moveFrom") {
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
  if (textBoxesOmitted) {
    warnings.push("Text boxes were left out; their text was not imported.");
  }
  if (symbolOmitted) {
    warnings.push("A symbol character was omitted.");
  }

  const finalBlocks =
    documentBlocks.length > 0 ? documentBlocks : [{ type: "paragraph" }];

  const project = newProject(docxTitle(filename));
  project.entries[0].content = { type: "doc", content: finalBlocks };
  project.entries[0].text = textOf(project.entries[0].content);

  if (footnotes.length > 0) {
    project.research = { ...(project.research ?? emptyResearch()), footnotes };
  }
  if (endnoteCount > 0 && footnoteCount === 0) {
    project.documentSettings = { ...project.documentSettings, notes: "end" };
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

import JSZip from "jszip";
import type { JSONContent } from "@tiptap/react";
import { newProject, textOf, validateProject } from "../model";
import type { Footnote } from "../research/types";
import type { PendingAsset } from "../assets/types";
import {
  MAX_DOCX_COMPRESSED_BYTES,
  assertTreeDepth,
  checkAbortSignal,
  countBlocks,
  draftProject,
  rectangleTable,
  stageImage,
  titleFromFilename,
  validateXmlSafe,
  validateZipContainer,
  type ImportDraft,
} from "./importLimits";
import { previewManuscript } from "./manuscript";
import { previewHtml } from "./htmlImport";
import { COLOURS, type ColourName } from "../editor/colours";
import { buildNestedList, type ListItemAcc } from "./listBuild";
import { attachWordComments, commentMarks, readWordComments } from "./docxComments";
import { childNamed, paragraphTakenAway, paragraphsShown, readAs, shownChildren, takenAway, wordAttr, wordsOf, wrapperContent } from "./docxWords";
import { continuesList, headingLevelOf, listOfStyle, lookOfPPr, paragraphLookOf, readStyles, styleKind, runMarksOf, type StyleTable } from "./docxStyles";

/** Elements that show words or figures this import cannot carry: said, never passed over. */
const UNREAD = new Set(["oMath", "oMathPara", "smartArt", "altChunk", "subDoc", "object"]);

/** True when an element at or below `el` has this local name (a text box can sit several wrappers deep). */
function hasDescendantNamed(el: Element, name: string, depth: number): boolean {
  assertTreeDepth(depth);
  if (el.localName === name) return true;
  return Array.from(el.children).some((c) => hasDescendantNamed(c, name, depth + 1));
}

const findChildByLocalName = (parent: Element | null, name: string): Element | null => childNamed(parent, name) ?? null;

const getChildrenByLocalName = (parent: Element | Document | null, name: string): Element[] =>
  Array.from(parent?.children ?? []).filter((c) => c.localName === name);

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

function getValAttr(elem: Element | null): string | null {
  return wordAttr(elem, "val");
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

export function textSwatch(hex: string | null): ColourName | null {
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

function firstDescendantByLocalName(root: Element, name: string): Element | null {
  for (const child of Array.from(root.children)) {
    if (child.localName === name) return child;
    const found = firstDescendantByLocalName(child, name);
    if (found) return found;
  }
  return null;
}

/** A relationship attribute (r:id, r:embed), with its prefix, without one, or by its namespace. */
const rAttr = (el: Element, name: string): string | null =>
  el.getAttribute(`r:${name}`) ??
  el.getAttribute(name) ??
  el.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", name);

/** Word keeps what follows "#" in a web address on the link itself, not in the address the link names. */
const withPlace = (href: string, place: string | null | undefined): string =>
  place && !href.includes("#") ? `${href}#${place}` : href;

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

  // Central directory pre-inflation inspection
  validateZipContainer(bytes, signal);
  checkAbortSignal(signal);

  const zip = await JSZip.loadAsync(bytes);
  checkAbortSignal(signal);

  const docXmlEntry = zip.file("word/document.xml");
  if (!docXmlEntry) {
    throw new Error("Invalid DOCX file: word/document.xml is missing.");
  }

  const warnings: string[] = [];
  const stagedAssets = new Map<string, PendingAsset>();
  let totalStagedBytes = 0;

  type Rel = { id: string; type: string; target: string; targetMode?: string };
  const relMap = new Map<string, Rel>();
  const relsEntry = zip.file("word/_rels/document.xml.rels");
  if (relsEntry) {
    const relsXml = await relsEntry.async("text");
    validateXmlSafe(relsXml);
    const relsDoc = new DOMParser().parseFromString(relsXml, "application/xml");
    for (const el of getChildrenByLocalName(relsDoc.documentElement, "Relationship")) {
      const id = el.getAttribute("Id") ?? "";
      const type = el.getAttribute("Type") ?? "";
      const target = el.getAttribute("Target") ?? "";
      const targetMode = el.getAttribute("TargetMode") ?? "";
      if (id) {
        relMap.set(id, { id, type, target, targetMode });
      }
    }
  }

  const isExternal = (rel: Rel) => rel.targetMode === "External" || /^(https?:|ftp:|file:)/i.test(rel.target);
  for (const rel of relMap.values()) {
    if (isExternal(rel) && rel.type.includes("image")) {
      warnings.push(
        `External image reference (${rel.target}) was omitted; remote network resources are never fetched.`,
      );
    }
  }

  let hasUnsupportedElements = false;
  let symbolOmitted = false;
  let guideOmitted = false;
  /** What a comment or a note has and cannot give as words, kept for the warnings. */
  const leftOut = (el: Element): boolean => {
    if (el.localName === "sym") return (symbolOmitted = true);
    if (el.localName === "rt") return (guideOmitted = true); // the small words above ruby's own
    return false;
  };
  // A note also leaves equations out, as the body does: loose letters in print would be wrong words.
  const noteLeftOut = (el: Element) => (UNREAD.has(el.localName) ? (hasUnsupportedElements = true) : leftOut(el));

  // Footnotes and endnotes (word/footnotes.xml, word/endnotes.xml); both become notes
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
      const wId = wordAttr(noteEl, "id") ?? "";
      const wType = wordAttr(noteEl, "type") ?? "";
      if (
        wType === "separator" ||
        wType === "continuationSeparator" ||
        wType === "continuationNotice"
      ) {
        continue;
      }

      const noteText = paragraphsShown(noteEl, noteLeftOut)
        .map((words) => words.replace(/\t/g, " ").trim()) // a tab is a gap between words, as in the text
        .filter(Boolean)
        .join("\n\n");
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

  const comments = await readWordComments(zip, leftOut);

  // Numbering definitions (word/numbering.xml): per list and level, ordered or bullet and the first number.
  type ListLevel = { kind: "ordered" | "bullet"; start: number; restarts?: true };
  const listLevels = new Map<string, Map<number, ListLevel>>(); // numId -> ilvl -> level
  const definitionOf = new Map<string, string>(); // numId -> abstractNumId
  const numberingEntry = zip.file("word/numbering.xml");
  if (numberingEntry) {
    const numXml = await numberingEntry.async("text");
    validateXmlSafe(numXml);
    const numDoc = new DOMParser().parseFromString(numXml, "application/xml");
    const root = numDoc.documentElement;

    /** The whole number an element says, or null when it is not there or says none (Number(null) is 0). */
    const numberSaid = (el: Element | null): number | null => {
      const said = getValAttr(el);
      const v = Number(said);
      return said && Number.isInteger(v) && v >= 0 ? v : null;
    };
    const startOf = (lvl: Element | null) => numberSaid(findChildByLocalName(lvl, "start"));

    // abstractNumId -> ilvl -> level
    const abstractMap = new Map<string, Map<number, ListLevel>>();
    for (const absEl of getChildrenByLocalName(root, "abstractNum")) {
      const levels = new Map<number, ListLevel>();
      for (const lvl of getChildrenByLocalName(absEl, "lvl")) {
        const ilvl = Number(wordAttr(lvl, "ilvl") ?? "0");
        const fmt = getValAttr(findChildByLocalName(lvl, "numFmt"));
        levels.set(ilvl, { kind: fmt === "bullet" || fmt === "none" ? "bullet" : "ordered", start: startOf(lvl) ?? 0 }); // by Word's standard, a level with no start begins at 0
      }
      abstractMap.set(wordAttr(absEl, "abstractNumId") ?? "", levels);
    }

    for (const numEl of getChildrenByLocalName(root, "num")) {
      const numId = wordAttr(numEl, "numId") ?? "";
      const absId = getValAttr(findChildByLocalName(numEl, "abstractNumId")) ?? "";
      definitionOf.set(numId, absId);
      const levels = new Map<number, ListLevel>();
      for (const [ilvl, level] of abstractMap.get(absId) ?? []) levels.set(ilvl, { ...level });
      for (const ov of getChildrenByLocalName(numEl, "lvlOverride")) {
        const ilvl = Number(wordAttr(ov, "ilvl") ?? "0");
        const level = levels.get(ilvl);
        const value = numberSaid(findChildByLocalName(ov, "startOverride")) ?? startOf(findChildByLocalName(ov, "lvl"));
        if (level && value !== null) Object.assign(level, { start: value, restarts: true });
      }
      listLevels.set(numId, levels);
    }
  }

  // Word styles (word/styles.xml): heading levels and the bold, italic, underline and strike a style gives.
  let styleTable: StyleTable = new Map();
  const stylesEntry = zip.file("word/styles.xml");
  if (stylesEntry) {
    const stylesXml = await stylesEntry.async("text");
    validateXmlSafe(stylesXml);
    styleTable = readStyles(stylesXml);
  }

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

  const commentsAt = commentMarks(body);
  /** The pieces of the built text that stood between a comment's two marks. */
  const commented = new Map<JSONContent, string[]>();

  // Staging embedded media (PNG/JPEG). Only pictures the document body actually
  // draws are staged; other embedded media would be saved as orphan assets.
  const referencedEmbeds = new Set<string>();
  // By local name, as parseDrawing reads them: a browser matches a tag's whole name, and a file may use any prefix.
  for (const el of Array.from(doc.getElementsByTagName("*"))) {
    const id = el.localName === "blip" ? rAttr(el, "embed") : null;
    if (id) referencedEmbeds.add(id);
  }
  for (const rel of relMap.values()) {
    checkAbortSignal(signal);
    if (rel.type.includes("image") && !isExternal(rel)) {
      // A target is read from the word/ folder; one that begins with "/", from the top of the file.
      let targetPath = rel.target;
      if (targetPath.startsWith("/")) {
        targetPath = targetPath.replace(/^\/+/, "");
      } else if (targetPath.startsWith("../")) {
        targetPath = targetPath.replace(/^\.\.\//, "");
      } else if (!targetPath.startsWith("word/")) {
        targetPath = `word/${targetPath}`;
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
          const pending = await stageImage(imgBytes, totalStagedBytes);
          if (typeof pending === "string") {
            warnings.push({
              size: `Embedded image '${rel.target}' exceeds 10MB limit and was omitted.`,
              total: `Total staged images exceed 50MB limit; image '${rel.target}' was omitted.`,
              pixels: `Embedded image '${rel.target}' exceeds 25 megapixel limit and was omitted.`,
            }[pending]);
            continue;
          }
          stagedAssets.set(rel.id, pending);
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
  let headingNumbersLost = false;

  /** `children`: the part of the run to read, when a field's character or a picture divides it. */
  function parseRun(r: Element, depth: number, paragraphStyle: string | null = null, inHeading = false, children = shownChildren(r)): JSONContent[] {
    assertTreeDepth(depth);
    const rPr = findChildByLocalName(r, "rPr");
    const marks: { type: string; attrs?: Record<string, unknown> }[] = [];

    // What the paragraph style and the character style give; a property written on the run itself wins.
    const characterStyle = getValAttr(findChildByLocalName(rPr, "rStyle"));
    const stylesOf = (...ids: (string | null)[]) => runMarksOf(styleTable, ids.filter((id): id is string => Boolean(id)));
    const styled = stylesOf(paragraphStyle, characterStyle);
    const bElem = findChildByLocalName(rPr, "b");
    const iElem = findChildByLocalName(rPr, "i");
    // In a heading, bold is what stands out in Word: written on the run, or given by a character style where the heading's
    // style is not bold (where it is, Word turns the two back to regular). The heading style's own bold is the look's to draw.
    const boldByStyle = inHeading ? stylesOf(characterStyle).bold && !stylesOf(paragraphStyle).bold : styled.bold;
    if (bElem ? isBooleanPropTrue(bElem) : boldByStyle) marks.push({ type: "bold" });
    if (iElem ? isBooleanPropTrue(iElem) : styled.italic) marks.push({ type: "italic" });

    const uElem = findChildByLocalName(rPr, "u");
    const uVal = uElem ? (getValAttr(uElem) ?? "single") : null;
    if (uElem ? uVal !== "none" && uVal !== "false" && uVal !== "0" : styled.underline) {
      marks.push({ type: "underline" });
    }

    const strikeElem =
      findChildByLocalName(rPr, "strike") ?? findChildByLocalName(rPr, "dstrike");
    if (strikeElem ? isBooleanPropTrue(strikeElem) : styled.strike) marks.push({ type: "strike" });

    // The run's own raise or lowering. A style's is not read, so that no style lifts body text.
    const vertAlign = getValAttr(findChildByLocalName(rPr, "vertAlign"));
    if (vertAlign === "superscript" || vertAlign === "subscript") marks.push({ type: vertAlign });

    const colorValue = getValAttr(findChildByLocalName(rPr, "color"));
    const highlightValue = getValAttr(findChildByLocalName(rPr, "highlight"));
    const color = textSwatch(colorValue && colorValue.toLowerCase() !== "auto" ? colorValue.replace(/^#/, "") : null);
    const highlight = highlightValue && Object.hasOwn(WORD_HIGHLIGHTS, highlightValue) ? WORD_HIGHLIGHTS[highlightValue] : null;

    const rFonts = findChildByLocalName(rPr, "rFonts");
    const fontName = wordAttr(rFonts, "ascii");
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

    for (const child of children) {
      const name = child.localName;
      const words = wordsOf(child);

      if (name === "tab" || name === "ptab") {
        // A tab is a gap between words (Word's table of contents: title, tab, page number).
        const gap: JSONContent = { type: "text", text: " ", ...(marks.length > 0 ? { marks } : {}) };
        tabGaps.add(gap);
        inlines.push(gap);
      } else if (name === "cr") {
        inlines.push({ type: "hardBreak" });
      } else if (name === "br") {
        const typeAttr = wordAttr(child, "type");
        const lineBreak: JSONContent = { type: "hardBreak" };
        // A page break is marked so parseParagraph can split the paragraph there; elsewhere it stays a line break.
        if (typeAttr === "page") pageBreakRuns.add(lineBreak);
        inlines.push(lineBreak);
      } else if (words) {
        inlines.push({ type: "text", text: words, ...(marks.length > 0 ? { marks } : {}) });
      } else if (name === "sym") {
        symbolOmitted = true;
      } else if (name === "ruby") {
        // Words with a small reading guide above them: the words come in, the guide is said.
        guideOmitted = true;
        const base = findChildByLocalName(child, "rubyBase");
        for (const inner of base ? shownChildren(base) : []) {
          if (inner.localName === "r") inlines.push(...parseRun(inner, depth + 1, paragraphStyle, inHeading));
        }
      } else if (UNREAD.has(name) || (name === "pict" && hasDescendantNamed(child, "textpath", depth))) {
        hasUnsupportedElements = true; // an embedded object, or old WordArt, whose words are a drawing setting
      } else if (name === "footnoteReference" || name === "endnoteReference") {
        const wId = wordAttr(child, "id") ?? "";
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
      }
      // Drawings are extracted as block images by parseParagraph.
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

    const embedId = rAttr(blip, "embed");

    if (!embedId) return null;
    const asset = stagedAssets.get(embedId);
    if (!asset) return null;

    // A link on the picture: the link it sits inside, else the click link Word writes on the drawing's docPr.
    let href: string | null = linkHref;
    if (!href && docPr) {
      const click = findChildByLocalName(docPr, "hlinkClick");
      const clickId = click ? rAttr(click, "id") : null;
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

  const listCounts = new Map<string, Map<string, number[]>>(); // abstractNumId -> count -> ilvl -> the number its next paragraph takes
  /** Counts a numbered paragraph as Word does: the numbers of one definition together, but one that restarts it on its
   *  own; deeper levels begin again after a higher one. `list` names the count. */
  function countOn(numId: string, ilvl: number, level?: ListLevel): { number: number; list: string } {
    const definition = definitionOf.get(numId) ?? `none ${numId}`;
    const own = level?.restarts ? numId : "";
    const ofDefinition = listCounts.get(definition) ?? new Map<string, number[]>();
    listCounts.set(definition, ofDefinition);
    for (const next of ofDefinition.values()) if (next.length > ilvl + 1) next.length = ilvl + 1;
    const next = ofDefinition.get(own) ?? [];
    ofDefinition.set(own, next);
    const number = next[ilvl] ?? level?.start ?? 1;
    next[ilvl] = number + 1;
    return { number, list: `${definition}/${own}` };
  }

  function parseParagraph(
    p: Element,
    depth: number,
    inCell = false,
  ): {
    blocks: JSONContent[];
    listItem?: ListItemAcc;
    /** The same paragraph as a later one of the list item before it, when there is one. */
    continues?: ListItemAcc;
    quote?: boolean;
  } {
    assertTreeDepth(depth);
    const pPr = findChildByLocalName(p, "pPr");

    const pStyle = findChildByLocalName(pPr, "pStyle");
    const styleVal = getValAttr(pStyle);
    let headingLevel: number | undefined = headingLevelOf(styleTable, styleVal ?? undefined, pPr);
    if (headingLevel === undefined && styleVal) {
      const match = /^Heading([1-6])$/i.exec(styleVal);
      if (match) headingLevel = Number(match[1]);
    }

    const jc = findChildByLocalName(pPr, "jc");
    const jcVal = getValAttr(jc);
    let textAlign: "center" | "right" | "justify" | undefined;
    if (jcVal === "center") textAlign = "center";
    else if (jcVal === "right") textAlign = "right";
    else if (jcVal === "both") textAlign = "justify";

    // Check list: the paragraph's own numPr, else the one its paragraph style carries. A heading is never a list item.
    const numPr = findChildByLocalName(pPr, "numPr");
    const styleList = !numPr ? listOfStyle(styleTable, styleVal ?? undefined) : undefined;
    let listKind: "ordered" | "bullet" | null = null;
    let listIlvl = 0;
    let listStart = 1;
    let listCount: string | undefined;
    if (numPr || styleList) {
      const ilvlEl = numPr ? findChildByLocalName(numPr, "ilvl") : null;
      const numIdEl = numPr ? findChildByLocalName(numPr, "numId") : null;
      const numId = numPr ? (numIdEl ? (getValAttr(numIdEl) ?? "1") : "1") : styleList!.numId;
      listIlvl = ilvlEl ? Number(getValAttr(ilvlEl) ?? "0") : (styleList?.ilvl ?? 0);
      if (numId !== "0") {
        const level = listLevels.get(numId)?.get(listIlvl);
        const { number, list } = countOn(numId, listIlvl, level); // bullets and headings too: deeper levels begin again
        if (headingLevel !== undefined) {
          // The number Word counts for it does not come with it.
          headingNumbersLost ||= level?.kind === "ordered";
        } else {
          listKind = level?.kind ?? "bullet";
          listStart = number;
          if (listKind === "ordered") listCount = list;
        }
      }
    }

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
      } else if (name === "smartTag" || name === "fldSimple" || name === "dir" || name === "bdo") {
        walkInline(child, wrapDepth + 1, out);
      } else if (name === "r") {
        if (!textBoxesOmitted && Array.from(child.children).some((c) => hasDescendantNamed(c, "txbxContent", depth + wrapDepth))) {
          textBoxesOmitted = true;
        }
        // The run's children in order: one run can hold words, a field's characters and pictures.
        const drawings = new Set(getChildrenByLocalName(child, "drawing"));
        const inInstruction = () => fieldDepth > 0 && !fieldInResult; // the instruction part of a field shows nothing
        let said: Element[] = [];
        /** What has been read so far goes out, as the field around it stands now. */
        const flush = () => {
          const runInlines = parseRun(child, depth + 1, styleVal, headingLevel !== undefined, said);
          said = [];
          for (const item of runInlines) commented.set(item, commentsAt.over(child));
          if (fieldHref && fieldDepth === 1) {
            for (const item of runInlines) item.marks = [...(item.marks ?? []), { type: "link", attrs: { href: fieldHref } }];
          }
          out.push(...runInlines);
        };
        for (const c of shownChildren(child)) {
          if (drawings.has(c)) {
            flush();
            // A chart, SmartArt or a shape has no picture to bring and is not a text box (those are said above).
            if (!firstDescendantByLocalName(c, "blip") && !hasDescendantNamed(c, "txbxContent", depth + wrapDepth)) {
              hasUnsupportedElements = true;
            }
            const imgBlock = parseDrawing(c, linkHref ?? (fieldHref || null));
            if (!imgBlock) continue;
            imageBlocks.push(imgBlock);
            if (inInstruction()) continue;
            const marker: JSONContent = { type: "pictureHere" };
            pictureAt.set(marker, [imgBlock]);
            out.push(marker);
          } else if (c.localName === "fldChar") {
            flush();
            const kind = wordAttr(c, "fldCharType");
            if (kind === "begin") {
              if (fieldDepth++ === 0) { fieldInstr = ""; fieldInResult = false; fieldHref = ""; }
            } else if (kind === "separate") {
              if (fieldDepth === 1 && !fieldInResult) {
                fieldInResult = true;
                const m = /^\s*HYPERLINK\s+"([^"]*)"(.*)$/is.exec(fieldInstr);
                // \l gives the place in the page; \m sends the spot clicked on a picture, which no link here can.
                const switches = new Map([...(m?.[2] ?? "").matchAll(/\\(\w)(?:\s+(?:"([^"]*)"|([^\s"\\]+)))?/g)].map((s) => [s[1].toLowerCase(), s[2] ?? s[3]]));
                if (m && !switches.has("m") && /^https?:/i.test(m[1])) fieldHref = withPlace(m[1], switches.get("l"));
              }
            } else if (kind === "end") {
              if (fieldDepth > 0 && --fieldDepth === 0) { fieldInResult = false; fieldHref = ""; fieldInstr = ""; }
            }
          } else if (c.localName === "instrText") {
            if (fieldDepth === 1 && !fieldInResult) fieldInstr += c.textContent;
          } else if (!inInstruction()) said.push(c);
        }
        flush();
      } else if (name === "hyperlink") {
        const rId = rAttr(child, "id");
        const rel = rId ? relMap.get(rId) : null;
        const target = rel?.target ?? "";
        const isValidLink = /^(https?:|mailto:)/i.test(target);
        const href = isValidLink ? withPlace(target, wordAttr(child, "anchor")) : target;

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
      } else if (takenAway(child)) {
        hasTrackedChanges = true;
        // Omitted in accepted state
      } else if (name === "AlternateContent") {
        const fallback = readAs(child); // whole runs in two branches
        if (fallback) walkInline(fallback, wrapDepth + 1, out);
      } else if (UNREAD.has(name)) {
        hasUnsupportedElements = true;
      }
    }
    };
    walkInline(p, 1, inlines);
    // Pictures split a body paragraph where they sat; in a list item or a table cell they follow the paragraph.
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
      const merged = { ...fromStyle, ...lookOfPPr(pPr, (said) => said / 20 / 12) };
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
    if (hasPageBreakBefore && !inCell) { // a cell holds no page break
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
            list: listCount,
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
    const continued = !listKind && !headingLevel && blocks.length === 1 && blocks[0].type === "paragraph" ? continuesList(styleTable, styleVal ?? undefined) : undefined;
    if (continued !== undefined) {
      // Like the item's first paragraph it keeps no indents or spacing: the list draws them.
      const attrs = Object.fromEntries(Object.entries(blocks[0].attrs ?? {}).filter(([k]) => k === "textAlign"));
      return { blocks, continues: { kind: "bullet", ilvl: continued, paragraph: { ...blocks[0], attrs }, continued: true } };
    }
    return { blocks, ...(wrapped ? { quote: true } : {}) };
  }

  type TableRowInfo = { header: boolean; gone: boolean; cells: TableCellInfo[] };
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

  /** The always-valid shape: every Word cell becomes one plain cell. */
  function flattenTable(rowInfos: TableRowInfo[]): JSONContent {
    const rows = rowInfos.map((info) =>
      info.cells.map((cell): JSONContent => ({
        type: info.header ? "tableHeader" : "tableCell",
        attrs: { colspan: 1, rowspan: 1 },
        content: cell.blocks,
      })),
    );
    return rectangleTable(rows);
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

  /** The rows or cells that are still there once the tracked changes are accepted. */
  function standing(elements: Element[]): Element[] {
    const kept = elements.filter((el) => !takenAway(el));
    if (kept.length < elements.length) hasTrackedChanges = true;
    return kept;
  }

  /** The rows without the deleted ones. A merged cell that began in a deleted row begins in the next one, with what of its words was not deleted. */
  function withoutGoneRows(rowInfos: TableRowInfo[]): TableRowInfo[] {
    const cellAt = (info: TableRowInfo | undefined, at: number) => {
      let column = 0;
      return info?.cells.find((cell) => (column += cell.colspan) - cell.colspan === at);
    };
    rowInfos.forEach((info, i) => {
      let column = 0;
      for (const cell of info.gone ? info.cells : []) {
        const below = cellAt(rowInfos[i + 1], column);
        if (cell.merge === "restart" && below?.merge === "continue" && below.colspan === cell.colspan) {
          below.merge = "restart";
          const words = [...cell.blocks, ...below.blocks].filter((block) => !isEmptyParagraph(block));
          below.blocks = words.length > 0 ? words : [{ type: "paragraph" }];
        }
        column += cell.colspan;
      }
    });
    return rowInfos.filter((info) => !info.gone);
  }

  /** A cell's paragraphs, in order, through the body's wrappers; a table nested in the cell keeps its text as paragraphs. */
  function cellBlocks(parent: Element, depth: number): JSONContent[] {
    assertTreeDepth(depth);
    const blocks: JSONContent[] = [];
    let items: ListItemAcc[] = [];
    const flush = () => {
      blocks.push(...buildNestedList(items));
      items = [];
    };
    for (const child of bodyBlocks(parent, depth)) {
      if (child.localName === "p") {
        const parsed = parseParagraph(child, depth + 1, true);
        const item = parsed.listItem ?? (items.length ? parsed.continues : undefined);
        if (item) {
          items.push(item);
          continue;
        }
        flush();
        blocks.push(...parsed.blocks);
      } else if (UNREAD.has(child.localName)) {
        hasUnsupportedElements = true;
      } else if (child.localName === "tbl") {
        flush();
        for (const row of standing(childrenThroughControls(child, "tr"))) {
          nestedTablesFlattened = true;
          for (const cell of standing(childrenThroughControls(row, "tc"))) blocks.push(...cellBlocks(cell, depth + 1));
        }
      }
    }
    flush();
    return blocks;
  }

  function parseTable(tbl: Element, depth: number): JSONContent | null {
    assertTreeDepth(depth);
    const allRows: TableRowInfo[] = [];
    const trElems = childrenThroughControls(tbl, "tr");
    let headerRun = true;

    for (let rIdx = 0; rIdx < trElems.length; rIdx++) {
      const tr = trElems[rIdx];
      const trPr = findChildByLocalName(tr, "trPr");
      const allCells = childrenThroughControls(tr, "tc");
      const cellsLeft = standing(allCells);
      const gone = standing([tr]).length === 0 || (allCells.length > 0 && cellsLeft.length === 0);
      // A header row: every row from the top that carries tblHeader (a header row after a body row is a body row).
      if (!gone && !isBooleanPropTrue(findChildByLocalName(trPr, "tblHeader"))) headerRun = false;
      const header = headerRun;

      const cells: TableCellInfo[] = [];
      for (const tc of cellsLeft.length > 0 ? cellsLeft : allCells) {
        const tcPr = findChildByLocalName(tc, "tcPr");
        const parsedSpan = Number(getValAttr(findChildByLocalName(tcPr, "gridSpan")) ?? "1");
        const colspan = Number.isInteger(parsedSpan) ? Math.max(1, Math.min(50, parsedSpan)) : 1;
        const vMerge = findChildByLocalName(tcPr, "vMerge");
        const mergeKind = vMerge ? (getValAttr(vMerge) ?? "continue") : null;

        const widthNode = findChildByLocalName(tcPr, "tcW");
        const widthType = wordAttr(widthNode, "type") ?? "dxa";
        const widthValue = Number(wordAttr(widthNode, "w"));
        const width = widthType === "dxa" && Number.isFinite(widthValue) && widthValue > 0
          ? Math.min(100000, widthValue / 15)
          : null;

        const blocks = gone && !vMerge ? [] : cellBlocks(tc, depth);
        if (blocks.length === 0) blocks.push({ type: "paragraph" });

        cells.push({ colspan, merge: mergeKind === null ? null : mergeKind === "restart" ? "restart" : "continue", width, blocks });
      }
      allRows.push({ header, gone, cells });
    }
    const rowInfos = withoutGoneRows(allRows);
    if (rowInfos.length === 0) return null; // a table with no rows has nothing to import

    const laid = layTableOnGrid(rowInfos);
    if (laid && tableIsAccepted(laid)) return laid;
    // Safety net: never refuse the whole file over one table.
    if (rowInfos.some((info) => info.cells.some((cell) => cell.merge || cell.colspan > 1))) tablesFlattened = true;
    return flattenTable(rowInfos);
  }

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
      } else if (child.localName === "sdt" || child.localName === "customXml" || child.localName === "AlternateContent") {
        const content = child.localName === "AlternateContent" ? readAs(child) : wrapperContent(child);
        if (content) out.push(...bodyBlocks(content, depth + 1));
      } else if (child.localName === "p" && paragraphTakenAway(child)) {
        hasTrackedChanges = true;
      } else out.push(child);
    }
    return out;
  }

  for (const child of bodyBlocks(body, 1)) {
    checkAbortSignal(signal);
    const name = child.localName;

    if (name === "p") {
      const parsed = parseParagraph(child, 1);
      const item = parsed.listItem ?? (pendingListItems.length ? parsed.continues : undefined);
      if (item) {
        pendingListItems.push(item);
      } else {
        flushListItems();
        const captionBlock = parsed.blocks.length === 1 && parsed.blocks[0].type === "paragraph" && parsed.blocks[0].attrs?.paragraphStyle === "caption";
        const previous = documentBlocks[documentBlocks.length - 1];
        // A caption is words only and a picture has one: a second one, or one with a note or a link, stays a paragraph.
        const words = parsed.blocks[0]?.content ?? [];
        const wordsOnly = words.every((n) => (n.type === "text" || n.type === "hardBreak") && !n.marks?.some((m) => m.type === "link"));
        if (captionBlock && wordsOnly && previous?.type === "image" && !previous.attrs?.caption) {
          const caption = textOf(parsed.blocks[0]).trim();
          if (caption) previous.attrs = { ...previous.attrs, caption };
        } else if (parsed.quote) {
          // Consecutive Quote paragraphs share one block quote.
          if (previous && previous === lastQuote) previous.content!.push(...parsed.blocks);
          else documentBlocks.push((lastQuote = { type: "blockquote", content: [...parsed.blocks] }));
        } else {
          documentBlocks.push(...parsed.blocks);
        }
      }
    } else if (name === "tbl") {
      flushListItems();
      const table = parseTable(child, 1);
      if (table) documentBlocks.push(table);
    } else if (takenAway(child)) {
      hasTrackedChanges = true;
    } else if (UNREAD.has(name)) {
      hasUnsupportedElements = true;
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
  if (guideOmitted) {
    warnings.push("Reading guides above words (ruby) were left out; the words themselves came in.");
  }
  if (headingNumbersLost) {
    warnings.push("Heading numbers that Word counts itself were not imported.");
  }
  let project = draftProject(titleFromFilename(filename, /\.docx$/i), documentBlocks, footnotes);
  if (endnoteCount > 0 && footnoteCount === 0) {
    project.documentSettings = { ...project.documentSettings, notes: "end" };
  }

  // Comments the text points at and comments.xml does not give: a damaged file.
  const unread = [...commentsAt.marked].filter((id) => !comments?.some((c) => c.id === id)).length;
  if (unread > 0) {
    warnings.push(
      unread === 1
        ? "1 comment could not be read from this file and was not imported."
        : `${unread} comments could not be read from this file and were not imported.`,
    );
  } else if (comments === null) {
    warnings.push("Word's comments could not be read and were not imported.");
  }
  if (comments?.length) {
    const attached = attachWordComments(project, comments, commented);
    project = attached.project;
    if (attached.unplaced > 0) {
      warnings.push(
        `${comments.length === 1 ? "1 comment" : `${comments.length} comments`} came in; ${attached.unplaced} could not be placed on words.`,
      );
    }
  }

  validateProject(project);

  const counts = countBlocks([project.entries[0].content]);

  return {
    project,
    assets: [...stagedAssets.values()],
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

  return {
    project: preview.project,
    assets: [],
    warnings: preview.warnings,
    counts: {
      ...countBlocks(content),
      notes: preview.project.research?.footnotes?.length ?? 0,
    },
    format: preview.format,
    filename: preview.filename,
  };
}

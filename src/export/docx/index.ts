import {
  AlignmentType,
  Bookmark,
  Document,
  HeadingLevel,
  Packer,
  PageBreak,
  Paragraph,
  SectionType,
  Table,
  TableOfContents,
  TextRun,
} from "docx";
import type { PageNumberEstimator } from "docx";
import type { AssetId, PendingAsset } from "../../assets/types";
import { projectLayout } from "../../layoutTraits";
import { citationStyleOf, listTitle } from "../../research/citationStyle";
import { withApaFormatting } from "../apaExport";
import { documentBlocks, type Block, type ExportProject } from "../document";
import { defaultFontSource, type ExportFontSource } from "../fontSource";
import {
  endnoteProperties,
  endnotesFor,
  footnoteProperties,
  footnotesFor,
} from "./notes";
import { createEndnoteBlocks } from "../document/notes";
import { tocEntries } from "../document/toc";
import { createPageLabels, hyphenationOptions, LAST_PAGE_BOOKMARK, sectionPage, type SectionRole } from "./page";
import { frontMatterBlockCount } from "../frontMatter";
import { pageNumberingOf } from "../pageLabel";
import { numberingConfig } from "./numbering";
import { createParagraph, embeddedFonts } from "./runs";
import { createBlockToDocx, tableWidth } from "./tables";
import { exportMargins } from "../../page/margins";
import { customTypeface } from "../../editor/documentFont";
import { paperPt } from "../../page/paper";

// The layout code takes about half a second per thousand words and grows faster than the text (measured 2026-12-10:
// 20,000 words about 10 s, 40,000 about 24 s, 100,000 about 230 s), so a longer project keeps today's file.
const LAYOUT_WORD_LIMIT = 20_000;
const wordsIn = (blocks: Block[]): number =>
  blocks.reduce(
    (sum, b) =>
      sum +
      b.runs.reduce((n, r) => n + (r.text.trim() ? r.text.trim().split(/\s+/).length : 0), 0) +
      (b.table ? b.table.rows.reduce((n, row) => n + row.reduce((m, cell) => m + wordsIn(cell.blocks), 0), 0) : 0),
    0,
  );

/** True when the packed file's contents has entries and every one shows a page number (a blank one means Word would show none). */
async function everyEntryHasNumber(blob: Blob): Promise<boolean> {
  const { default: JSZip } = await import("jszip");
  const xml = (await (await JSZip.loadAsync(await blob.arrayBuffer())).file("word/document.xml")?.async("string")) ?? "";
  const sdt = xml.match(/<w:sdt>[\s\S]*?<\/w:sdt>/)?.[0] ?? "";
  const entries = sdt.match(/PAGEREF _Toc[^<]*<\/w:instrText>/g)?.length ?? 0;
  const numbered =
    sdt.match(/PAGEREF _Toc[^<]*<\/w:instrText><w:fldChar w:fldCharType="separate"\/><w:t[^>]*>[^<]+<\/w:t>/g)?.length ?? 0;
  return entries > 0 && entries === numbered;
}

export async function exportDocx(
  input: ExportProject,
  assets: Map<AssetId, PendingAsset> = new Map(),
  fontSource: ExportFontSource = defaultFontSource(),
): Promise<Blob> {
  // An APA project gets its citations formatted first (a Chicago project comes back as it is).
  const project = await withApaFormatting(input);
  const layout = projectLayout(project);
  const apaStyle = citationStyleOf(project.research) === "apa";
  const d = documentBlocks(project, assets),
    s = d.settings;
  const fonts = await embeddedFonts(d.blocks, d.notes, fontSource);
  // A chosen installed or added font is named here, not embedded; an unsafe name falls back to Times New Roman.
  const font =
    s.font === "mono"
      ? "Courier New"
      : s.font === "sans"
        ? "Arial"
        : (customTypeface(s.font) ?? "Times New Roman");
  const paragraph = createParagraph(s, layout.headingLook);
  const tableWidthTwips = tableWidth(project.pageLayout?.paper, exportMargins(s).left, exportMargins(s).right);
  const blockToDocx = createBlockToDocx(paragraph, tableWidthTwips);
  const numbering = pageNumberingOf(project);
  // "of Y": Word's own page count (NUMPAGES) is right with native endnotes, but it counts the roman front pages and
  // Chicago's unnumbered title page too, so those cases keep a bookmark on the last paragraph (PAGEREF).
  const totalPages = !numbering.frontMatterEnd && !layout.titlePageUnnumbered;
  const labelWidth = Math.round((paperPt(project.pageLayout?.paper).width - (exportMargins(s).left + exportMargins(s).right) * 72) * 20);
  // With native endnotes the last page of the document is where the endnotes end, and no bookmark place gives that page
  // (FX-9): those cases count instead (below). Everything else keeps the body bookmark.
  const needsLastPageBookmark = !!s.pageNumbers && numbering.style === "n-of-total" && !totalPages;
  const lastPageInEndnotes = needsLastPageBookmark && s.notes === "end" && s.noteNumbering !== "per-section" && d.notes.length > 0;
  // FX-9: with endnotes at the end no bookmark place works, so the footer asks Word for a count instead.
  const ofTotal = lastPageInEndnotes ? (numbering.frontMatterEnd ? "section-pages" : "pages-minus-one") : undefined;
  const { footer, header } = createPageLabels(s, { ...numbering, totalPages, ofTotal }, labelWidth);
  // Roman front pages read "ii", never "page ii of 6": the PDF does the same.
  const front = createPageLabels(s, { ...numbering, style: "n" }, labelWidth);
  const endnoteTitles = Object.fromEntries(
    project.entries
      .filter((entry) => entry.kind === "section")
      .map((entry) => [entry.id, entry.title]),
  );
  // Endnotes that restart per section cannot be native in Word (the library numbers an endnote on its
  // first paragraph, which would be the section title): Word gets the PDF's form, plain superscript
  // markers and a Notes section at the end. Continuous endnotes stay native.
  const gathered = s.notes === "end" && s.noteNumbering === "per-section";
  // The Notes heading over native endnotes; an APA paper with only in-text citations has no notes and no heading.
  const notesHeading = s.notes === "end" && !gathered && (!apaStyle || d.notes.length > 0);
  const plain = <T,>(value: T): T => {
    if (Array.isArray(value)) return value.map(plain) as T;
    if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
      const { endnote: _drop, ...rest } = value as Record<string, unknown>;
      return Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, plain(v)])) as T;
    }
    return value;
  };
  const documentSections = (
    s.noteNumbering === "per-section" && d.sections?.length
      ? d.sections
      : [{ id: "", title: "", blocks: d.blocks }]
  ).map((section) => (gathered ? { ...section, blocks: plain(section.blocks) } : section));
  const gatheredNotes = gathered ? createEndnoteBlocks(d.notes, endnoteTitles, "per-section") : [];
  // Contents (setting off: nothing changes). A real Word table-of-contents field over Heading 1-2, written after the
  // title page (Chicago) or the title line; Word shows the cached headings now and the page numbers once fields update.
  const contentsTitle = (breakBefore: boolean) =>
    new Paragraph({
      style: "TOCHeading",
      ...(breakBefore ? { pageBreakBefore: true } : {}),
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: "Contents", bold: true })],
    });
  // `numbered`: the library writes the entries itself from the document's Heading 1-2 paragraphs, each linked to a
  // bookmark, which is what lets it write the page numbers (it cannot number the cached entries below: they have no
  // bookmark to ask about). The headings it finds are the ones listed below, in the same order.
  const contentsEntries = [
    ...tocEntries([...d.blocks, ...gatheredNotes]),
    // The list (Bibliography, or References under APA) and Notes headings are Heading 1 paragraphs written after the body (see below).
    ...(d.bibliography.length ? [{ level: 1, text: listTitle(project.research) }] : []),
    ...(notesHeading ? [{ level: 1, text: "Notes" }] : []),
  ];
  const contents = !!s.toc && contentsEntries.length > 0;
  const contentsField = (numbered: boolean) =>
    new TableOfContents("Contents", {
      hyperlink: true,
      headingStyleRange: "1-2",
      ...(numbered
        ? {}
        : {
            cachedEntries: contentsEntries.map(({ level, text }) => ({ title: text, level })),
          }),
    });
  // A centred line on a new page that Word lists in the contents: Heading 1, with the Heading 1 look (bold, spacing) held off.
  const contentsHeading = (text: string) =>
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      pageBreakBefore: true,
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 0 },
      children: [new TextRun({ text, bold: false })],
    });
  // APA References: "References" is a level 1 heading (bold, centred) on a new page, at the body's line spacing.
  const referenceLine = Math.round(s.lineSpacing * 240);
  const referencesHeading = (text: string) =>
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      pageBreakBefore: true,
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 0, line: referenceLine },
      children: [new TextRun({ text, bold: true })],
    });
  // The section's blocks, with the contents laid in after the title page (Chicago) or the title line. A page break
  // that is followed by a paragraph is not written as an empty paragraph: the next paragraph starts its page itself,
  // so no blank line sits at the top of the page. A break before a table, another break, or nothing stays as it was.
  const bodyChildren = (blocks: typeof d.blocks, first: boolean, numbered: boolean) => {
    type Item = { block: (typeof d.blocks)[number] } | { contents: "title" | "field" | "break" };
    const items: Item[] = blocks.map((block) => ({ block }));
    if (contents && first) {
      const at =
        layout.titlePage
          ? blocks.findIndex((block) => block.kind === "pageBreak") + 1
          : project.title.trim() ? 1 : 0;
      items.splice(at, 0, { contents: "title" }, { contents: "field" }, { contents: "break" });
    }
    const isBreak = (item: Item) => ("block" in item ? item.block.kind === "pageBreak" : item.contents === "break");
    const startsAPage = (item: Item | undefined) =>
      !!item && !isBreak(item) && ("block" in item ? !item.block.table : item.contents === "title");
    const out: (Paragraph | Table | TableOfContents)[] = [];
    let breakBefore = false;
    items.forEach((item, i) => {
      if (isBreak(item) && startsAPage(items[i + 1])) {
        breakBefore = true;
        return;
      }
      const lead = breakBefore;
      breakBefore = false;
      if ("contents" in item)
        out.push(
          item.contents === "title"
            ? contentsTitle(lead)
            : item.contents === "field"
              ? contentsField(numbered)
              : new Paragraph({ children: [new PageBreak()] }),
        );
      else out.push(lead && !item.block.table ? paragraph(item.block, false, true) : blockToDocx(item.block, false));
    });
    return out;
  };
  // "Body starts at": cut the sections where the body begins so the front pages get roman numerals in a section
  // of their own and the body restarts at 1 (setting unset: nothing is cut and no role is set).
  const frontBlocks = frontMatterBlockCount(project, assets);
  let counted = 0;
  const roled: { id: string; title: string; blocks: typeof d.blocks; role?: SectionRole }[] = frontBlocks
    ? documentSections.flatMap((section) => {
        const start = counted;
        counted += section.blocks.length;
        if (frontBlocks > start && frontBlocks < counted)
          return [
            { ...section, blocks: section.blocks.slice(0, frontBlocks - start), role: "front" as const },
            { ...section, blocks: section.blocks.slice(frontBlocks - start), role: "body-start" as const },
          ];
        return [{ ...section, role: counted <= frontBlocks ? ("front" as const) : start === frontBlocks ? ("body-start" as const) : ("body" as const) }];
      })
    : documentSections;
  const wordSections = (numbered: boolean) => roled.map((section, index) => {
    const last = index === roled.length - 1;
    const role = "role" in section ? section.role : undefined;
    return {
      properties: {
        ...(roled.length > 1 && index > 0 && role !== "body-start"
          ? { type: SectionType.CONTINUOUS }
          : {}),
        titlePage:
          index === 0 &&
          (layout.titlePageUnnumbered || !!s.pageFirstDifferent),
        // Page numbers start once, in the first Word section; the others carry on.
        page: sectionPage(project, s, { first: index === 0, role }),
        ...(s.notes === "end" && !gathered
          ? { endnoteProperties: endnoteProperties(s.noteNumbering ?? "continuous") }
          : footnoteProperties(s.noteNumbering ?? "continuous")
            ? { footnoteProperties: footnoteProperties(s.noteNumbering ?? "continuous") }
            : {}),
      },
      footers: (role === "front" ? front.footer : footer) ? { default: (role === "front" ? front.footer : footer)! } : undefined,
      headers: (role === "front" ? front.header : header) ? { default: (role === "front" ? front.header : header)! } : undefined,
      children: [
        ...bodyChildren(section.blocks, index === 0, numbered),
        ...(last && gathered ? gatheredNotes.map((block) => blockToDocx(block, false)) : []),
        ...(last && d.bibliography.length
          ? [
              apaStyle ? referencesHeading(listTitle(project.research)) : contentsHeading("Bibliography"),
              ...d.bibliography.map((item) =>
                item.heading
                  ? new Paragraph({
                      children: [new TextRun({ text: item.text, bold: true })],
                      spacing: apaStyle ? { before: 0, after: 0, line: referenceLine } : { before: 240, after: 120 },
                    })
                  : new Paragraph({
                      indent: { left: 720, hanging: 720 },
                      // APA: the body's line spacing and no space between entries; Chicago: single, a line between.
                      spacing: apaStyle ? { line: referenceLine, after: 0 } : { line: 240, after: 240 },
                      children: item.parts.map(
                        (part) => new TextRun({ text: part.text, italics: part.italic }),
                      ),
                    }),
              ),
            ]
          : []),
        ...(last && notesHeading
          ? [
              contentsHeading("Notes"),
            ]
          : []),
        // "page 3 of 12": an empty one-point line at the very end carries the bookmark the footer asks about.
        ...(last && needsLastPageBookmark && !lastPageInEndnotes
          ? [
              new Paragraph({
                spacing: { before: 0, after: 0, line: 20 },
                children: [new Bookmark({ id: LAST_PAGE_BOOKMARK, children: [new TextRun({ text: "", size: 2 })] })],
              }),
            ]
          : []),
      ],
    };
  });
  // `numbered` is the contents the library can put page numbers on; `pageNumbers` is what works them out.
  const buildDoc = (docFonts: typeof fonts, numbered = false, pageNumbers?: PageNumberEstimator) => {
    return new Document({
    ...(pageNumbers ? { pageNumbers } : {}),
    ...(docFonts.length ? { fonts: docFonts } : {}),
    title: project.title,
    creator: "",
    lastModifiedBy: "",
    ...hyphenationOptions(s),
    numbering: { config: numberingConfig(d.blocks) },
    styles: {
      paragraphStyles: [
        ...[1, 2, 3, 4, 5, 6].map((level) => ({
          id: `Heading${level}`,
          name: `Heading ${level}`,
          basedOn: "Normal",
          next: "Normal",
          quickFormat: true,
          run: { font, size: s.fontSize * 2, color: "000000", bold: true },
          paragraph: { spacing: { before: 240, after: 120 } },
        })),
        // The contents styles Word writes itself, with the document font, so an updated contents keeps it.
        ...[
          ["TOC1", "toc 1"],
          ["TOC2", "toc 2"],
          ["TOCHeading", "TOC Heading"],
        ].map(([id, name]) => ({
          id,
          name,
          basedOn: "Normal",
          next: "Normal",
          run: { font, size: s.fontSize * 2 },
          // Level 2 keeps Word's own one-step indent (240 twips), as the PDF contents does.
          ...(id === "TOC2" ? { paragraph: { indent: { left: 240 } } } : {}),
        })),
        // A caption keeps the look written on its paragraph; the style only gives Word the name.
        { id: "Caption", name: "caption", basedOn: "Normal", next: "Normal", quickFormat: true },
      ],
      default: {
        // The link keeps the surrounding text's look: no blue, no underline (a link's own underline is its run's).
        hyperlink: { run: {} },
        document: {
          run: { font, size: s.fontSize * 2, ...(s.hyphenate ? { language: { value: "en-US" } } : {}) },
          paragraph: {
            spacing: { line: Math.round(s.lineSpacing * 240), after: 0 },
          },
        },
      },
    },
    ...(s.notes === "end" && gathered
      ? {}
      : s.notes === "end"
      ? {
          endnotes: endnotesFor(
            d.notes,
            endnoteTitles,
            s.noteNumbering ?? "continuous",
          ),
        }
      : { footnotes: footnotesFor(d.notes) }),
    sections: wordSections(numbered),
    });
  };
  // The contents with its page numbers, when the layout code can lay the whole document out as Word does and every
  // entry then holds a number. Anything else (a stop, a number left blank, an error) gives undefined, and the file is
  // the one written without numbers: a dirty field, which Word asks to update when it opens the file.
  const numberedContents = async (docFonts: typeof fonts): Promise<Blob | undefined> => {
    // The layout reads the body only: it gives a bookmark in an endnote the page of the note's reference, not of the
    // note, so the footer's "of Y" would be written wrong and Word would not ask to update it. Word fills it itself.
    if (!contents || lastPageInEndnotes || wordsIn(d.blocks) >= LAYOUT_WORD_LIMIT) return undefined;
    try {
      const { estimatePageNumbers, layoutDocument } = await import("docx/layout");
      if (layoutDocument(buildDoc(docFonts, true)).stoppedAt !== undefined) return undefined;
      const blob = await Packer.toBlob(buildDoc(docFonts, true, estimatePageNumbers));
      return (await everyEntryHasNumber(blob)) ? blob : undefined;
    } catch {
      return undefined;
    }
  };
  try {
    return (await numberedContents(fonts)) ?? (await Packer.toBlob(buildDoc(fonts)));
  } catch (error) {
    // One font the packer rejects must not fail the whole export: rebuild once
    // without fonts, so the file is exactly the no-font export as before.
    if (!fonts.length) throw error;
    return (await numberedContents([])) ?? Packer.toBlob(buildDoc([]));
  }
}

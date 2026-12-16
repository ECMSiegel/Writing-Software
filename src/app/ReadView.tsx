import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { Download } from "lucide-react";
import type { Entry, Project } from "../model";
import { ReadDocument } from "../components/ReadDocument";
import { PagedSheet } from "../components/PagedSheet";
import { Dropdown } from "../components/Dropdown";
import { defaultPageLayout } from "../editor/formatting";
import type { ReaderPrefs } from "../settings/defs/reader";
import type { CitationPart } from "../research/citations";
import { listTitle, noteParts } from "../research/citationStyle";
import { projectLayout } from "../layoutTraits";
import type { ApaFormatted } from "../research/apa/types";
import { Cite } from "../research/Cite";
import { NotePeekHost, type PeekNote } from "../research/NotePeek.tsx";
import type { BibliographyItem } from "../research/bibliography";
import type { CitationContext } from "../research/noteForms";
import { exportSettings, sectionHeadingsOn } from "../research/documentSettingsDefaults";
import { useSetting } from "../settings/store";
import { readSectionHeadings } from "../settings/defs/readSectionHeadings";
import { useDocumentFontOptions } from "../fonts/registry";
import { hasReadableContent } from "./readContent";

export function ReadView({
  bibliography,
  citationContext,
  download,
  footnoteNumbers,
  inline,
  apa,
  peekNote,
  project,
  reader,
  resolveAsset,
  sections,
  setReader,
}: {
  bibliography: BibliographyItem[];
  citationContext: CitationContext;
  download: (filename: string, data: string, type: string) => void;
  footnoteNumbers: Record<string, number>;
  /** APA: what each in-text citation marker shows (undefined under Chicago). */
  inline?: Record<string, CitationPart[]>;
  apa?: ApaFormatted;
  /** Not read since RD-3: a section is opened for writing from its sidebar row, not from the paper. */
  openEntry: (id: string) => void;
  peekNote: PeekNote;
  project: Project;
  reader: ReaderPrefs;
  resolveAsset: (assetId: string) => Promise<string | null>;
  sections: Entry[];
  /** Not read since RD-3 (see openEntry). */
  setMode: (mode: "write" | "read") => void;
  setReader: (reader: ReaderPrefs) => void;
}) {
  // RD-3: section titles on the Read paper are headings or nothing (Read's own setting); exports follow Export's.
  const [headings, setHeadings] = useSetting(readSectionHeadings);
  // RD-12: title-page projects open with the authored title page (no generated project heading or "Title page" heading);
  // Read's Contents list follows the title page and omits it.
  const layout = projectLayout(project);
  const titlePage = layout.titlePage;
  const titlePageId = titlePage ? project.order[0] : undefined;
  const tocEntries = sections
    .filter((e) => e.id !== titlePageId)
    .map((e) => ({ id: e.id, title: e.title }));
  // RD-6: built-in reading fonts plus Times New Roman and any added/installed families; keep unknown stored values visible.
  const docFonts = useDocumentFontOptions();
  const fontOptions = [
    { value: "var(--ui-font)", label: "Interface font" },
    { value: "-apple-system, sans-serif", label: "System sans" },
    { value: "Georgia, serif", label: "Georgia" },
    { value: "monospace", label: "Monospace" },
    { value: "Times New Roman, serif", label: "Times New Roman" },
  ];
  const seenFonts = new Set(fontOptions.map((o) => o.label.toLowerCase()));
  for (const family of docFonts) {
    const key = family.label.toLowerCase();
    if (seenFonts.has(key)) continue;
    seenFonts.add(key);
    fontOptions.push({ value: `"${family.label.replace(/["']/g, "")}", serif`, label: family.label });
  }
  if (reader.font && !fontOptions.some((o) => o.value === reader.font)) {
    fontOptions.push({ value: reader.font, label: reader.font });
  }
  // There and back (RD-5): Page view off or on keeps the section under the top third of the pane in view.
  const root = useRef<HTMLDivElement>(null);
  const returnTo = useRef<string | null>(null);
  const togglePaged = () => {
    const el = root.current;
    if (el) {
      const line = el.getBoundingClientRect().top + el.clientHeight / 3;
      const passed = [...el.querySelectorAll<HTMLElement>('[id^="read-"]')].filter((a) => a.getBoundingClientRect().top <= line);
      returnTo.current = passed.at(-1)?.id ?? null;
    }
    setReader({ ...reader, paged: !reader.paged });
  };
  useLayoutEffect(() => {
    const id = returnTo.current;
    returnTo.current = null;
    if (!id) return;
    const back = () => document.getElementById(id)?.scrollIntoView({ block: "start" });
    back();
    // The sheet may paginate once more after fonts settle: put the section back again on the next frame.
    const frame = requestAnimationFrame(back);
    return () => cancelAnimationFrame(frame);
  }, [reader.paged]);
  const plainText = () =>
    sections
      .map((e) => (sectionHeadingsOn(project.documentSettings) ? e.title + "\n\n" : "") + e.text)
      .join("\n\n");
  return (
  <div
    ref={root}
    className={"manuscript-read" + (reader.paged ? " is-page-view" : "")}
    style={
      reader.paged
        ? ({
            "--document-font": reader.font,
            "--document-size": `${reader.size}px`,
            "--document-line": reader.spacing,
          } as CSSProperties)
        : undefined
    }
  >
    <NotePeekHost peekNote={peekNote} />
    <div
      className="row cluster gap-3 reader-options"
      role="toolbar"
      aria-label="Reading display"
    >
      <div className="eyebrow">{reader.paged ? "MANUSCRIPT -- READ ONLY" : "CONTINUOUS MANUSCRIPT -- READ ONLY"}</div>
      <label className="cluster gap-2">
        Font
        <Dropdown
          label="Font"
          value={reader.font}
          onChange={(font) => setReader({ ...reader, font })}
          options={fontOptions}
        />
      </label>
      <label className="cluster gap-2">
        Size
        <input
          aria-label="Reading font size"
          type="number"
          min="10"
          max="48"
          value={reader.size}
          onChange={(e) =>
            setReader({ ...reader, size: Number(e.target.value) })
          }
        />
      </label>
      <label className="cluster gap-2">
        Line spacing
        <input
          aria-label="Reading line spacing"
          type="number"
          min="1"
          max="3"
          step="0.1"
          value={reader.spacing}
          onChange={(e) =>
            setReader({
              ...reader,
              spacing: Math.max(
                1,
                Math.min(3, Number(e.target.value) || 1.6),
              ),
            })
          }
        />
      </label>
      <label className="cluster gap-2">
        <input type="checkbox" checked={reader.paged} onChange={togglePaged} />
        Page view
      </label>
      <label className="cluster gap-2">
        <input type="checkbox" checked={headings} onChange={(e) => setHeadings(e.target.checked)} />
        Section headings
      </label>
      <button
        className="text-button"
        onClick={() => download(project.title + ".txt", plainText(), "text/plain")}
      >
        Export plain text <Download size={16} />
      </button>
    </div>
    {reader.paged ? (
      <>
        {/* Every block is a direct child of the sheet's surface, so pages can break between them. */}
        <PagedSheet
          layout={project.pageLayout ?? { ...defaultPageLayout, mode: "pages" }}
          settings={exportSettings(project.documentSettings)}
          templateId={project.templateId}
          traits={layout}
          contentKey={`${project.id}|${project.revision}|${reader.font}|${reader.size}|${reader.spacing}|${headings ? "h1" : "h0"}`}
          className="read-prose"
        >
          {!titlePage && <h1>{project.title}</h1>}
          {!titlePage && project.documentSettings?.toc && (
            <ReadDocument
              key="contents"
              content={{ type: "doc", content: [] }}
              numbers={footnoteNumbers}
              contents={tocEntries}
            />
          )}
          {sections.flatMap((e) => {
            const isTitlePage = e.id === titlePageId;
            return [
              headings && !isTitlePage ? (
                <h2 key={e.id + ":title"} id={"read-" + e.id} className="read-title">{e.title}</h2>
              ) : (
                <div key={e.id + ":title"} id={"read-" + e.id} className="read-anchor" aria-hidden="true" />
              ),
              hasReadableContent(e.content) ? (
                <ReadDocument
                  key={e.id}
                  content={e.content}
                  numbers={footnoteNumbers}
                  inline={inline}
                  resolveAsset={resolveAsset}
                />
              ) : null,
              isTitlePage && project.documentSettings?.toc ? (
                <ReadDocument
                  key="contents"
                  content={{ type: "doc", content: [] }}
                  numbers={footnoteNumbers}
                  contents={tocEntries}
                />
              ) : null,
            ];
          })}
          {project.research &&
            Object.keys(footnoteNumbers).length > 0 && [
              <h2 key="notes" className="reader-heading">Notes</h2>,
              ...Object.entries(footnoteNumbers).map(([id, number]) => {
                const note = project.research!.footnotes.find(
                  (n) => n.id === id,
                );
                return (
                  <p key={id}>
                    <sup>{number}</sup>{" "}
                    {note
                      ? <Cite parts={noteParts(note, project.research!, citationContext[note.id]?.form, citationContext[note.id]?.locator, apa)} />
                      : "Missing note"}
                  </p>
                );
              }),
            ]}
          {project.documentSettings?.bibliography !== false &&
            bibliography.some((b) => !b.heading) && [
              <h2 key="bibliography" className="reader-heading">{listTitle(project.research)}</h2>,
              ...bibliography.map((b) =>
                b.heading ? (
                  <h3 key={b.id}>{b.text}</h3>
                ) : (
                  <p key={b.id} className="reader-entry">
                    {b.parts.map((part, index) =>
                      part.italic ? (
                        <em key={index}>{part.text}</em>
                      ) : (
                        <span key={index}>{part.text}</span>
                      ),
                    )}
                  </p>
                ),
              ),
            ]}
        </PagedSheet>
      </>
    ) : (
    <>
    {!titlePage && <h1>{project.title}</h1>}
    {!titlePage && project.documentSettings?.toc && (
      <section>
        <div className="read-prose" style={{ fontFamily: reader.font, fontSize: reader.size, lineHeight: reader.spacing }}>
          <ReadDocument
            key="contents"
            content={{ type: "doc", content: [] }}
            numbers={footnoteNumbers}
            contents={tocEntries}
          />
        </div>
      </section>
    )}
    {sections.flatMap((e) => {
      const isTitlePage = e.id === titlePageId;
      return [
        <section key={e.id} id={"read-" + e.id}>
          {headings && !isTitlePage && <h2 className="read-title">{e.title}</h2>}
          {hasReadableContent(e.content) && (
            <div
              className="read-prose"
              style={{
                fontFamily: reader.font,
                fontSize: reader.size,
                lineHeight: reader.spacing,
              }}
            >
              <ReadDocument
                content={e.content}
                numbers={footnoteNumbers}
                inline={inline}
                resolveAsset={resolveAsset}
              />
            </div>
          )}
        </section>,
        isTitlePage && project.documentSettings?.toc ? (
          <section key="contents">
            <div className="read-prose" style={{ fontFamily: reader.font, fontSize: reader.size, lineHeight: reader.spacing }}>
              <ReadDocument
                key="contents"
                content={{ type: "doc", content: [] }}
                numbers={footnoteNumbers}
                contents={tocEntries}
              />
            </div>
          </section>
        ) : null,
      ];
    })}
    {project.research &&
      Object.keys(footnoteNumbers).length > 0 && (
        <section className="reader-footnotes">
          <h2>Notes</h2>
          {Object.entries(footnoteNumbers).map(([id, number]) => {
            const note = project.research!.footnotes.find(
              (n) => n.id === id,
            );
            return (
              <p key={id}>
                <sup>{number}</sup>{" "}
                {note
                  ? <Cite parts={noteParts(note, project.research!, citationContext[note.id]?.form, citationContext[note.id]?.locator, apa)} />
                  : "Missing note"}
              </p>
            );
          })}
        </section>
      )}
    {project.documentSettings?.bibliography !== false &&
      bibliography.some((b) => !b.heading) && (
        <section className="reader-bibliography">
          <h2>{listTitle(project.research)}</h2>
          {bibliography.map((b) =>
            b.heading ? (
              <h3 key={b.id}>{b.text}</h3>
            ) : (
              <p key={b.id}>
                {b.parts.map((part, index) =>
                  part.italic ? (
                    <em key={index}>{part.text}</em>
                  ) : (
                    <span key={index}>{part.text}</span>
                  ),
                )}
              </p>
            ),
          )}
        </section>
      )}
    </>
    )}
  </div>
  );
}

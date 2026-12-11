import type { CSSProperties } from "react";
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
import { exportSettings } from "../research/documentSettingsDefaults";

export function ReadView({
  bibliography,
  citationContext,
  download,
  footnoteNumbers,
  inline,
  apa,
  openEntry,
  peekNote,
  project,
  reader,
  resolveAsset,
  sections,
  setMode,
  setReader,
}: {
  bibliography: BibliographyItem[];
  citationContext: CitationContext;
  download: (filename: string, data: string, type: string) => void;
  footnoteNumbers: Record<string, number>;
  /** APA: what each in-text citation marker shows (undefined under Chicago). */
  inline?: Record<string, CitationPart[]>;
  apa?: ApaFormatted;
  openEntry: (id: string) => void;
  peekNote: PeekNote;
  project: Project;
  reader: ReaderPrefs;
  resolveAsset: (assetId: string) => Promise<string | null>;
  sections: Entry[];
  setMode: (mode: "write" | "read") => void;
  setReader: (reader: ReaderPrefs) => void;
}) {
  return (
  <div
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
      className="cluster gap-3 reader-options"
      role="toolbar"
      aria-label="Reading display"
    >
      <label className="cluster gap-2">
        Font
        <Dropdown
          label="Font"
          value={reader.font}
          onChange={(font) => setReader({ ...reader, font })}
          options={[
            {
              value: "var(--ui-font)",
              label: "Interface font",
            },
            {
              value: "-apple-system, sans-serif",
              label: "System sans",
            },
            { value: "Georgia, serif", label: "Georgia" },
            { value: "monospace", label: "Monospace" },
          ]}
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
      <button
        type="button"
        aria-pressed={reader.paged}
        onClick={() => setReader({ ...reader, paged: !reader.paged })}
      >
        Page view
      </button>
    </div>
    {reader.paged ? (
      <>
        <div className="eyebrow">MANUSCRIPT -- READ ONLY</div>
        <button
          className="text-button"
          onClick={() =>
            download(
              project.title + ".txt",
              sections
                .map((e) => e.title + "\n\n" + e.text)
                .join("\n\n"),
              "text/plain",
            )
          }
        >
          Export plain text <Download size={16} />
        </button>
        {/* Every block is a direct child of the sheet's surface, so pages can break between them. */}
        <PagedSheet
          layout={project.pageLayout ?? { ...defaultPageLayout, mode: "pages" }}
          settings={exportSettings(project.documentSettings)}
          templateId={project.templateId}
          traits={projectLayout(project)}
          contentKey={`${project.id}|${project.revision}|${reader.font}|${reader.size}|${reader.spacing}`}
          className="read-prose"
        >
          <h1>{project.title}</h1>
          {project.documentSettings?.toc && (
            <ReadDocument
              key="contents"
              content={{ type: "doc", content: [] }}
              numbers={footnoteNumbers}
              contents={sections.map((e) => ({ id: e.id, title: e.title }))}
            />
          )}
          {sections.flatMap((e) => [
            <button
              key={e.id + ":title"}
              id={"read-" + e.id}
              className="read-title"
              onClick={() => {
                openEntry(e.id);
                setMode("write");
              }}
            >
              {e.title} <span>↗</span>
            </button>,
            e.text ? (
              <ReadDocument
                key={e.id}
                content={e.content}
                numbers={footnoteNumbers}
                inline={inline}
                resolveAsset={resolveAsset}
              />
            ) : (
              <p key={e.id}>This section is waiting for words.</p>
            ),
          ])}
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
    <div className="eyebrow">
      CONTINUOUS MANUSCRIPT -- READ ONLY
    </div>
    <h1>{project.title}</h1>
    <button
      className="text-button"
      onClick={() =>
        download(
          project.title + ".txt",
          sections
            .map((e) => e.title + "\n\n" + e.text)
            .join("\n\n"),
          "text/plain",
        )
      }
    >
      Export plain text <Download size={16} />
    </button>
    {project.documentSettings?.toc && (
      <section>
        <div className="read-prose" style={{ fontFamily: reader.font, fontSize: reader.size, lineHeight: reader.spacing }}>
          <ReadDocument
            key="contents"
            content={{ type: "doc", content: [] }}
            numbers={footnoteNumbers}
            contents={sections.map((e) => ({ id: e.id, title: e.title }))}
          />
        </div>
      </section>
    )}
    {sections.map((e) => (
      <section key={e.id} id={"read-" + e.id}>
        <button
          className="read-title"
          onClick={() => {
            openEntry(e.id);
            setMode("write");
          }}
        >
          {e.title} <span>↗</span>
        </button>
        <div
          className="read-prose"
          style={{
            fontFamily: reader.font,
            fontSize: reader.size,
            lineHeight: reader.spacing,
          }}
        >
          {e.text ? (
            <ReadDocument
              content={e.content}
              numbers={footnoteNumbers}
              inline={inline}
              resolveAsset={resolveAsset}
            />
          ) : (
            "This section is waiting for words."
          )}
        </div>
      </section>
    ))}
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

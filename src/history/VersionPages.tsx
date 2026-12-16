import { useMemo, type CSSProperties } from "react";
import { ArrowLeft } from "lucide-react";
import type { Entry, Project } from "../model";
import { RevisionComparison } from "../organization/RevisionComparison";
import type { RestorePatch } from "../organization/revisionDiff";
import { PagedSheet } from "../components/PagedSheet";
import { ReadDocument } from "../components/ReadDocument";
import { defaultPageLayout } from "../editor/formatting";
import type { CitationPart } from "../research/citations";
import { citationStyleOf, inlineParts, markKind, noteParts } from "../research/citationStyle";
import { apaInput } from "../research/apa/input";
import { useApaFormatted } from "../research/apa/useApaFormatted";
import { apaInputKey, type ApaFormatted } from "../research/apa/types";
import { Cite } from "../research/Cite";
import { exportSettings } from "../research/documentSettingsDefaults";
import { useSetting } from "../settings/store";
import { reader as readerSetting } from "../settings/defs/reader";
import { formatDate } from "../dates";

/** Footnote numbers in order of appearance, as the Read view counts them. Under APA only the free notes are numbered. */
export function numberNotes(version: Project): Record<string, number> {
  const ids: string[] = [];
  const research = version.research;
  const walk = (node: any) => {
    if (
      node.type === "footnoteReference" &&
      typeof node.attrs?.id === "string" &&
      markKind(research?.footnotes.find((n) => n.id === node.attrs.id), research) === "note"
    )
      ids.push(node.attrs.id);
    node.content?.forEach(walk);
  };
  for (const id of version.order) {
    const entry = version.entries.find((e) => e.id === id);
    if (entry?.kind === "section") walk(entry.content);
  }
  return Object.fromEntries(ids.map((id, index) => [id, index + 1]));
}

/** The in-text citation parts of each inline mark under APA; undefined for any other style. `apa` is that version's own APA result. */
export function inlineFor(version: Project, apa?: ApaFormatted): Record<string, CitationPart[]> | undefined {
  const research = version.research;
  return citationStyleOf(research) === "apa"
    ? Object.fromEntries(
        (research?.footnotes ?? [])
          .filter((n) => markKind(n, research) === "inline")
          .map((n) => [n.id, inlineParts(n.id, apa) ?? []]),
      )
    : undefined;
}

/** The text of a saved version as the page draws it: sections, notes and fragments. `apa` is that version's own APA result. */
export function VersionContent({ version, apa }: { version: Project; apa?: ApaFormatted }) {
  const numbers = numberNotes(version);
  const sections = version.order
    .map((id) => version.entries.find((e) => e.id === id))
    .filter((e): e is Entry => !!e && e.kind === "section");
  const fragments = version.entries.filter((e) => e.kind === "fragment");
  const noteIds = Object.keys(numbers);
  const inline = inlineFor(version, apa);
  return (
    <>
      <h1>{version.title}</h1>
      {sections.flatMap((e) => [
        <h2 key={e.id + ":title"} className="read-title">{e.title}</h2>,
        e.text ? (
          <ReadDocument key={e.id} content={e.content} numbers={numbers} inline={inline} />
        ) : (
          <p key={e.id}>This section is waiting for words.</p>
        ),
      ])}
      {version.research && noteIds.length > 0 && [
        <h2 key="notes" className="reader-heading">Notes</h2>,
        ...noteIds.map((id) => {
          const note = version.research!.footnotes.find((n) => n.id === id);
          return (
            <p key={id}>
              <sup>{numbers[id]}</sup> {note ? <Cite parts={noteParts(note, version.research!, undefined, undefined, apa)} /> : "Missing note"}
            </p>
          );
        }),
      ]}
      {fragments.length > 0 && [
        <h2 key="fragments" className="reader-heading">Fragments</h2>,
        ...fragments.flatMap((e) => [
          <h3 key={e.id + ":title"}>{e.title}</h3>,
          e.text ? <ReadDocument key={e.id} content={e.content} numbers={numbers} inline={inline} /> : <p key={e.id} />,
        ]),
      ]}
    </>
  );
}

/**
 * A saved version drawn read-only as pages in the main area, the way Read draws the live project.
 * Showing it never writes: every control here either leaves or calls the handlers App passes.
 */
export function VersionPages({
  version,
  name,
  createdAt,
  current,
  onRestore,
  onRestoreEntry,
  onClose,
}: {
  version: Project;
  name: string;
  createdAt?: string;
  current: Project | null;
  onRestore: () => void;
  onRestoreEntry: (entry: Entry, patch?: RestorePatch) => void;
  onClose: () => void;
}) {
  const [reader] = useSetting(readerSetting);
  // The version's own research is formatted, never the live project's. APA only; Chicago asks nothing.
  const input = useMemo(() => (citationStyleOf(version.research) === "apa" ? apaInput(version) : undefined), [version]);
  const apa = useApaFormatted(input);
  return (
    <div
      className="version-pages manuscript-read is-page-view"
      style={{
        "--document-font": reader.font,
        "--document-size": `${reader.size}px`,
        "--document-line": reader.spacing,
      } as CSSProperties}
    >
      <div className="row version-pages-bar">
        <div className="row-label stack gap-1">
          <h2>{name}</h2>
          {createdAt && <small>{formatDate(new Date(createdAt), true)}</small>}
        </div>
        <div className="row-trail gap-4">
          <button type="button" onClick={onClose}>
            <ArrowLeft size={16} /> Back to the manuscript
          </button>
          <button type="button" className="primary" onClick={onRestore}>
            Restore this version
          </button>
        </div>
      </div>
      <p className="panel-help">Read-only. Restoring keeps a safety snapshot of your current writing.</p>
      {current && <RevisionComparison before={version} current={current} onRestore={onRestoreEntry} />}
      <PagedSheet
        layout={version.pageLayout ?? { ...defaultPageLayout, mode: "pages" }}
        settings={exportSettings(version.documentSettings)}
        templateId={version.templateId}
        contentKey={`${version.id}|${version.revision}|${reader.font}|${reader.size}|${reader.spacing}`}
        className="read-prose"
      >
        <VersionContent version={version} apa={input && apa?.key === apaInputKey(input) ? apa : undefined} />
      </PagedSheet>
    </div>
  );
}

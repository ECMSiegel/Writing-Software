import { Fragment, useMemo } from "react";
import { ArrowLeft } from "lucide-react";
import { collectAssetIds } from "../assets/assets";
import type { Entry, Project } from "../model";
import { RevisionComparison } from "../organization/RevisionComparison";
import type { RestorePatch } from "../organization/revisionDiff";
import { PagedSheet } from "../components/PagedSheet";
import { ReadDocument } from "../components/ReadDocument";
import { defaultPageLayout } from "../editor/formatting";
import type { CitationPart } from "../research/citations";
import { citationStyleOf, inlineParts, markKind, noteParts } from "../research/citationStyle";
import { apaInput } from "../research/apa/input";
import { fragmentApaInput, fragmentCitations, fragmentsAlone } from "../research/fragmentCitations";
import { footnoteIdsInOrder, sectionReferences } from "../research/noteForms";
import { noteFrom } from "../research/pastedNotes";
import { useApaFormatted } from "../research/apa/useApaFormatted";
import { apaInputKey, type ApaFormatted } from "../research/apa/types";
import { Cite } from "../research/Cite";
import { exportSettings } from "../research/documentSettingsDefaults";
import { projectType } from "../page/headingLook";
import { projectLayout } from "../layoutTraits";
import { formatDate } from "../dates";

/** Footnote numbers in order of appearance. Under APA only the free notes are numbered. */
export function numberNotes(version: Project): Record<string, number> {
  const research = version.research;
  const ids = footnoteIdsInOrder(version).filter((id) => markKind(research?.footnotes.find((n) => n.id === id), research) === "note");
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

/** A picture with no description counts for no text, and is still something to show. */
const holds = (e: Entry) => !!e.text || collectAssetIds(e.content).size > 0;

/** The text of a saved version as the page draws it: sections, notes, and fragments each with its own notes. `apa` and `fragmentsApa` are that version's own APA results. */
export function VersionContent({ version, apa, fragmentsApa, resolveAsset }: { version: Project; apa?: ApaFormatted; fragmentsApa?: ApaFormatted; resolveAsset?: (id: string) => Promise<string | null> }) {
  const numbers = numberNotes(version);
  const sections = version.order
    .map((id) => version.entries.find((e) => e.id === id))
    .filter((e): e is Entry => !!e && e.kind === "section");
  const fragments = version.entries.filter((e) => e.kind === "fragment");
  const inline = inlineFor(version, apa);
  const from = (id: string) => noteFrom(version, id);
  const inFragments = fragmentCitations(sectionReferences(fragmentsAlone(version)), version.research, fragmentsApa);
  const noteRows = (of: Record<string, number>, answer?: ApaFormatted) =>
    Object.keys(of).map((id) => {
      const note = version.research!.footnotes.find((n) => n.id === id);
      return (
        <p key={id}>
          <sup>{of[id]}</sup> {note ? <Cite parts={noteParts(note, version.research!, undefined, undefined, answer)} /> : "Missing note"}
        </p>
      );
    });
  return (
    <>
      <h1>{version.title}</h1>
      {sections.flatMap((e) => [
        <h2 key={e.id + ":title"} className="read-title">{e.title}</h2>,
        holds(e) ? (
          <ReadDocument key={e.id} content={e.content} numbers={numbers} inline={inline} resolveAsset={resolveAsset} headingLevels="exact" noteFrom={from} />
        ) : (
          <p key={e.id}>This section is waiting for words.</p>
        ),
      ])}
      {version.research && Object.keys(numbers).length > 0 && [
        <h2 key="notes" className="reader-heading">Notes</h2>,
        ...noteRows(numbers, apa),
      ]}
      {fragments.length > 0 && [
        <h2 key="fragments" className="reader-heading">Fragments</h2>,
        ...fragments.flatMap((e) => [
          <h3 key={e.id + ":title"}>{e.title}</h3>,
          holds(e) ? <ReadDocument key={e.id} content={e.content} numbers={inFragments[e.id].numbers} inline={inFragments[e.id].inline} resolveAsset={resolveAsset} headingLevels="exact" noteFrom={from} /> : <p key={e.id} />,
          <Fragment key={e.id + ":notes"}>{version.research && noteRows(inFragments[e.id].numbers, fragmentsApa)}</Fragment>,
        ]),
      ]}
    </>
  );
}

/**
 * A saved version drawn read-only as pages in the main area.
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
  resolveAsset,
}: {
  version: Project;
  name: string;
  createdAt?: string;
  current: Project | null;
  onRestore: () => void;
  onRestoreEntry: (entry: Entry, patch?: RestorePatch) => void;
  onClose: () => void;
  resolveAsset?: (id: string) => Promise<string | null>;
}) {
  // The version's own research is formatted, never the live project's. APA only; Chicago asks nothing.
  const input = useMemo(() => (citationStyleOf(version.research) === "apa" ? apaInput(version) : undefined), [version]);
  const apa = useApaFormatted(input);
  const fragmentsInput = useMemo(() => fragmentApaInput(version), [version]);
  const fragmentsApa = useApaFormatted(fragmentsInput);
  // The version's own template and settings, as its page was drawn.
  const type = projectType(version);
  return (
    <div
      className="version-pages manuscript-read is-page-view"
      style={type}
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
      {/* Another saved version starts the comparison afresh: its section and passages were the last one's. */}
      {current && <RevisionComparison key={`${createdAt}|${version.revision}`} before={version} current={current} onRestore={onRestoreEntry} />}
      <PagedSheet
        layout={version.pageLayout ?? { ...defaultPageLayout, mode: "pages" }}
        settings={exportSettings(version.documentSettings)}
        templateId={version.templateId}
        traits={projectLayout(version)}
        contentKey={`${version.id}|${version.revision}|${JSON.stringify(type)}`}
        className="read-prose"
      >
        <VersionContent
          version={version}
          resolveAsset={resolveAsset}
          apa={input && apa?.key === apaInputKey(input) ? apa : undefined}
          fragmentsApa={fragmentsInput && fragmentsApa?.key === apaInputKey(fragmentsInput) ? fragmentsApa : undefined}
        />
      </PagedSheet>
    </div>
  );
}

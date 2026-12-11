import type { CSSProperties } from "react";
import { ArrowLeft } from "lucide-react";
import type { Entry, Project } from "../model";
import { RevisionComparison } from "../organization/RevisionComparison";
import type { RestorePatch } from "../organization/revisionDiff";
import { PagedSheet } from "../components/PagedSheet";
import { ReadDocument } from "../components/ReadDocument";
import { defaultPageLayout } from "../editor/formatting";
import { footnoteParts } from "../research/citations";
import { Cite } from "../research/Cite";
import { exportSettings } from "../research/documentSettingsDefaults";
import { useSetting } from "../settings/store";
import { reader as readerSetting } from "../settings/defs/reader";

/** Footnote numbers in order of appearance, as the Read view counts them. */
function numberNotes(version: Project): Record<string, number> {
  const ids: string[] = [];
  const walk = (node: any) => {
    if (node.type === "footnoteReference" && typeof node.attrs?.id === "string") ids.push(node.attrs.id);
    node.content?.forEach(walk);
  };
  for (const id of version.order) {
    const entry = version.entries.find((e) => e.id === id);
    if (entry?.kind === "section") walk(entry.content);
  }
  return Object.fromEntries(ids.map((id, index) => [id, index + 1]));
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
  const numbers = numberNotes(version);
  const sections = version.order
    .map((id) => version.entries.find((e) => e.id === id))
    .filter((e): e is Entry => !!e && e.kind === "section");
  const fragments = version.entries.filter((e) => e.kind === "fragment");
  const noteIds = Object.keys(numbers);
  return (
    <div
      className="version-pages manuscript-read is-page-view"
      style={{
        "--document-font": reader.font,
        "--document-size": `${reader.size}px`,
        "--document-line": reader.spacing,
      } as CSSProperties}
    >
      <div className="cluster gap-3 version-pages-bar">
        <h2>{name}</h2>
        {createdAt && <small>{new Date(createdAt).toLocaleString()}</small>}
        <button type="button" onClick={onClose}>
          <ArrowLeft size={16} /> Back to the manuscript
        </button>
        <button type="button" className="primary" onClick={onRestore}>
          Restore this version
        </button>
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
        <h1>{version.title}</h1>
        {sections.flatMap((e) => [
          <h2 key={e.id + ":title"} className="read-title">{e.title}</h2>,
          e.text ? (
            <ReadDocument key={e.id} content={e.content} numbers={numbers} />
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
                <sup>{numbers[id]}</sup> {note ? <Cite parts={footnoteParts(note, version.research!)} /> : "Missing note"}
              </p>
            );
          }),
        ]}
        {fragments.length > 0 && [
          <h2 key="fragments" className="reader-heading">Fragments</h2>,
          ...fragments.flatMap((e) => [
            <h3 key={e.id + ":title"}>{e.title}</h3>,
            e.text ? <ReadDocument key={e.id} content={e.content} numbers={numbers} /> : <p key={e.id} />,
          ]),
        ]}
      </PagedSheet>
    </div>
  );
}

import { useEffect, useMemo, useState } from "react";
import type { Project } from "../model";
import { parseLibrary } from "../library/folders";
import { storage } from "../storage";
import { folderSourcesResult, type SkippedProject } from "../native/sources";
import {
  copyFolderSource,
  folderSourceCandidates,
  siblingProjectIds,
  skippedLine,
} from "./folderSources";
import { sourceSummary } from "./citationActions";
import type { Source } from "./types";

export function FolderSources({
  project,
  onAdd,
}: {
  project: Project;
  onAdd: (source: Source) => void;
}) {
  const [items, setItems] = useState<
    Awaited<ReturnType<typeof folderSourcesResult>>["projects"]
  >([]);
  const [skipped, setSkipped] = useState<SkippedProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(false);
    void (async () => {
      try {
        const [rawLibrary, listing] = await Promise.all([
          storage.readLibrary(),
          storage.list(),
        ]);
        const ids = siblingProjectIds(
          { state: parseLibrary(rawLibrary), projects: listing.projects },
          project.id,
        );
        const result = ids.length
          ? await folderSourcesResult(ids)
          : { projects: [], skipped: [] };
        if (current) {
          setItems(result.projects);
          setSkipped(result.skipped);
        }
      } catch {
        if (current) setError(true);
      } finally {
        if (current) setLoading(false);
      }
    })();
    return () => {
      current = false;
    };
  }, [project.id]);

  // This panel is drawn again at every letter typed; the comparing is done again only when a source changes.
  const choices = useMemo(() => folderSourceCandidates(project, items), [project.id, project.research?.sources, items]);
  const unreadable = skippedLine(skipped);

  return (
    <section className="stack" aria-label="Sources from this folder">
      <h3>Sources from this folder</h3>
      {loading ? <p role="status">Loading sources…</p> : null}
      {error ? (
        <p role="status">Sources from this folder could not be loaded.</p>
      ) : null}
      {!loading && !error && unreadable ? (
        <p role="status">{unreadable}</p>
      ) : null}
      {!loading && !error && choices.length === 0 ? (
        <p>No new sources to add from this folder.</p>
      ) : null}
      {!loading && !error && choices.length > 0 ? (
        <ul className="source-list">
          {choices.map(({ projectId, projectTitle, source }) => (
            <li className="row source-item folder-source" key={`${projectId}:${source.id}`} data-research-row={`${projectId}:${source.id}`} data-research-title={sourceSummary(source)}>
              <span className="row-label">
                {sourceSummary(source)} -- <span>{projectTitle}</span>
              </span>
              <button
                className="button-primary"
                type="button"
                onClick={() => onAdd(copyFolderSource(source))}
              >
                Add to this project
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

import { useEffect, useState } from "react";
import { searchProjects, type Hit } from "../native/search";
import "./search-results.css";

export type SearchGroup = { projectId: string; projectTitle: string; hits: Hit[] };

export function groupSearchResults(hits: Hit[]): SearchGroup[] {
  const groups = new Map<string, SearchGroup>();
  for (const hit of hits) {
    let group = groups.get(hit.projectId);
    if (!group) {
      group = { projectId: hit.projectId, projectTitle: hit.projectTitle, hits: [] };
      groups.set(hit.projectId, group);
    }
    group.hits.push(hit);
  }
  return [...groups.values()];
}

const SEARCH_LIMIT = 100;

// `loading` is true only while the search for `normalized` is running.
export function searchPending(query: string, normalized: string, loading: boolean) {
  return loading || query.trim() !== normalized;
}

export function SearchResults({
  query,
  onOpen,
}: {
  query: string;
  onOpen: (projectId: string, entryId: string, offset: number) => void;
}) {
  const [hits, setHits] = useState<Hit[]>([]);
  const [normalized, setNormalized] = useState(query.trim());
  const [loading, setLoading] = useState(() => Boolean(query.trim()));
  const [truncated, setTruncated] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (query.trim() === normalized) return;
    const timer = window.setTimeout(() => setNormalized(query.trim()), 150);
    return () => window.clearTimeout(timer);
  }, [query, normalized]);

  useEffect(() => {
    let current = true;
    setHits([]);
    setTruncated(false);
    setError("");
    if (!normalized) {
      setLoading(false);
      return () => { current = false; };
    }
    setLoading(true);
    void searchProjects(normalized, SEARCH_LIMIT + 1)
      .then((next) => {
        if (current) {
          setHits(next.slice(0, SEARCH_LIMIT));
          setTruncated(next.length > SEARCH_LIMIT);
        }
      })
      .catch((reason: unknown) => {
        if (current) setError(reason instanceof Error ? reason.message : "Search could not be completed.");
      })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [normalized]);

  const groups = groupSearchResults(hits);
  const pending = searchPending(query, normalized, loading);
  return (
    <section className="search-results" aria-label={`Search results for ${normalized}`}>
      {pending && <div role="status">Searching…</div>}
      {error && <div className="search-results-error" role="alert">{error}</div>}
      {truncated && <div className="search-results-more" role="status">Showing the first 100 results.</div>}
      {!pending && !error && normalized && groups.length === 0 && (
        <div className="search-results-empty">No results found.</div>
      )}
      {!pending && groups.length > 0 && (
        <div className="search-result-projects stack gap-4">
          {groups.map((group) => (
            <section className="search-result-project" key={group.projectId} aria-labelledby={`search-project-${group.projectId}`}>
              <div id={`search-project-${group.projectId}`} className="search-result-project-title" role="heading" aria-level={3}>
                {group.projectTitle}
              </div>
              <div className="search-result-list stack gap-2" role="group" aria-label={`${group.projectTitle} results`}>
                {group.hits.map((hit) => (
                  <div key={hit.entryId}>
                    <button
                      className="search-result stack gap-1"
                      type="button"
                      aria-label={`Open ${hit.entryTitle} in ${hit.projectTitle}`}
                      onClick={() => onOpen(hit.projectId, hit.entryId, hit.offset)}
                    >
                      <span className="search-result-title">{hit.entryTitle}</span>
                      <span className="search-result-snippet">{hit.snippet}</span>
                    </button>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}

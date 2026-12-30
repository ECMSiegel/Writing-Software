import { useEffect, useRef, useState } from "react";
import { SEARCH_REPLACED, searchProjects, type Hit } from "../native/search";
import { whyOf } from "../save-queue";
import type { KeptWords } from "../storeHomes/types";
import { splitMatches } from "./searchMarks";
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

export type TextSearch = {
  hits: Hit[];
  pending: boolean;
  error: string;
  truncated: boolean;
  normalized: string;
};

// The text search for what is typed: 150 ms debounce, then searchProjects.
export function useTextSearch(query: string): TextSearch {
  const [hits, setHits] = useState<Hit[]>([]);
  const [normalized, setNormalized] = useState(query.trim());
  const [loading, setLoading] = useState(() => Boolean(query.trim()));
  const [truncated, setTruncated] = useState(false);
  const [error, setError] = useState("");
  const kept = useRef<KeptWords>(new Map());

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
      kept.current = new Map();
      setLoading(false);
      return () => { current = false; };
    }
    setLoading(true);
    // Two searches can reach the Mac app in the wrong order: one that is still wanted asks again.
    const ask = (): Promise<Hit[]> => searchProjects(normalized, SEARCH_LIMIT + 1, kept.current, () => !current).catch((reason: unknown) => {
      if (current && reason === SEARCH_REPLACED) return ask();
      throw reason;
    });
    void ask()
      .then((next) => {
        if (current) {
          setHits(next.slice(0, SEARCH_LIMIT));
          setTruncated(next.length > SEARCH_LIMIT);
        }
      })
      .catch((reason: unknown) => {
        if (current) setError(whyOf("Search could not be completed", reason));
      })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [normalized]);

  return { hits, pending: searchPending(query, normalized, loading), error, truncated, normalized };
}

export function SearchResults({
  hits,
  pending,
  error,
  truncated,
  normalized,
  onOpen,
}: TextSearch & {
  onOpen: (projectId: string, entryId: string, offset: number) => void;
}) {
  const groups = groupSearchResults(hits);
  return (
    <section className="search-results" aria-label={`Search results for ${normalized}`}>
      {pending && <div role="status">Searching…</div>}
      {error && <div className="search-results-error" role="alert">{error}</div>}
      {truncated && <div className="search-results-more" role="status">Showing the first 100 results.</div>}
      {!pending && groups.length > 0 && (
        <div className="search-result-projects stack gap-4">
          {groups.map((group) => (
            <section className="search-result-project" key={group.projectId} aria-labelledby={`search-project-${group.projectId}`}>
              <div id={`search-project-${group.projectId}`} className="search-result-project-title" role="heading" aria-level={3}>
                {group.projectTitle}
              </div>
              <div className="search-result-list stack gap-2" role="group" aria-label={`${group.projectTitle} results`}>
                {group.hits.map((hit) => (
                  <button
                    key={hit.entryId}
                    className="search-result stack gap-1"
                    type="button"
                    aria-label={`Open ${hit.entryTitle} in ${hit.projectTitle}`}
                    onClick={() => onOpen(hit.projectId, hit.entryId, hit.offset)}
                  >
                    <span className="search-result-title">{hit.entryTitle}</span>
                    <span className="search-result-snippet">
                      {splitMatches(hit.snippet, normalized).map((piece, index) =>
                        piece.hit ? <span className="search-hit" key={index}>{piece.text}</span> : piece.text,
                      )}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}

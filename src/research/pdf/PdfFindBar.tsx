import { useId } from "react";

export type PdfFindBarProps = {
  query: string;
  onQueryChange: (query: string) => void;
  /** Enter: search for the typed phrase, or step to the next hit when it is already the one searched for. */
  onSubmit: (backwards: boolean) => void;
  onPrevious: () => void;
  onNext: () => void;
  onEscape: () => void;
  /** "Reading text 3 of 12", "1 of 3", "No matches", or nothing yet. */
  status: string;
  /** There are hits to step through. */
  hasHits: boolean;
};

/** The find box with Previous and Next, and the count as text. The box is described by the count, so a screen reader hears it. */
export function PdfFindBar({ query, onQueryChange, onSubmit, onPrevious, onNext, onEscape, status, hasHits }: PdfFindBarProps) {
  const statusId = useId();
  return (
    <div className="cluster gap-2" role="search">
      <input
        className="pdf-find-input"
        aria-label="Find in this PDF"
        aria-describedby={statusId}
        autoComplete="off"
        spellCheck={false}
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            onSubmit(event.shiftKey);
          } else if (event.key === "Escape") {
            event.preventDefault();
            onEscape();
          }
        }}
      />
      <button type="button" disabled={!hasHits} onClick={onPrevious}>Previous</button>
      <button type="button" disabled={!hasHits} onClick={onNext}>Next</button>
      <span id={statusId} className="pdf-find-status" role="status">{status}</span>
    </div>
  );
}

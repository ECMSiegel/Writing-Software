import { ChevronRight } from "lucide-react";
import { FoldSection } from "../../components/FoldSection";
import { keyboardMove } from "../../components/dragReorder";
import { kindLabels, sourceSummary } from "../citationActions";
import { SourceTitleTip } from "../SourceTitleTip";
import { SourceDetail } from "./SourceDetail";
import { useResearchPanel } from "./useResearchPanel";

/** The list of sources on the Sources tab, under its own folding heading, each row opening its detail, with the reorder announcement after it. */
export function SourceList() {
  const r = useResearchPanel();
  const { data, draft, openId, setOpenId, sourceDrag, sourceNotes, usedInCounts, onReorderSources, moveSourceBy, sourceAnnouncement, collapsed, toggleSources } = r;
  const sources = draft ? [...data.sources, draft] : data.sources;
  return (
    <>
      {sources.length > 0 && (
        <FoldSection id="sources" title="Sources" open={!collapsed.sources} onOpenChange={toggleSources}>
        <ul className="source-list">
          {sources.map((source, index) => {
            const isDraft = draft?.id === source.id;
            const open = openId === source.id;
            const counts = sourceNotes(source);
            const drag = isDraft ? undefined : sourceDrag.rowProps(index);
            return (
              <li
                className="source-item"
                key={source.id}
                data-research-row={source.id}
                data-research-title={sourceSummary(source)}
                {...drag}
                onPointerDown={(event) => {
                  const target = event.target;
                  if (!drag || !onReorderSources || !(target instanceof Element) || !target.closest("button.source-toggle.row[aria-controls]")) return;
                  drag.onPointerDown(event);
                }}
              >
                <SourceTitleTip label={sourceSummary(source)}>
                <button
                  type="button"
                  className="source-toggle row"
                  aria-expanded={open}
                  aria-controls={`${source.id}-panel`}
                  onClick={(event) => {
                    setOpenId(open ? null : source.id);
                    // A blank draft's arrow takes its own row away, so the focus goes back to what made it.
                    if (isDraft && open)
                      r.panel.current?.querySelector<HTMLElement>("[data-enter-manually]")?.focus({ preventScroll: event.detail > 0 });
                  }}
                  onKeyDown={(event) => {
                    if (isDraft) return;
                    const direction = keyboardMove(event);
                    if (!direction || !onReorderSources) return;
                    event.preventDefault();
                    moveSourceBy(direction, source.id, sourceSummary(source));
                  }}
                >
                  <span className="source-text">
                    <span className="source-title">
                      {sourceSummary(source)}
                    </span>
                    <small>
                      {kindLabels[source.kind]} --{" "}
                      {usedInCounts(counts.footnotes, counts.citations, counts.quotes)}
                      {source.notInZotero && <> -- <span className="source-not-in-zotero">No longer in Zotero</span></>}
                    </small>
                  </span>
                  <ChevronRight size={14} aria-hidden="true" />
                </button>
                </SourceTitleTip>
                {open && <SourceDetail source={source} />}
              </li>
            );
          })}
        </ul>
        </FoldSection>
      )}
      <div className="visually-hidden source-reorder-status" role="status" aria-live="polite">
        {sourceAnnouncement}
      </div>
    </>
  );
}

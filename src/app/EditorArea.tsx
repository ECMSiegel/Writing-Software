import { useCallback, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { X } from "lucide-react";
import type { Entry, Project } from "../model";
import type { ResearchData, ResearchNote, Source } from "../research/types";
import { PdfPane } from "../research/PdfPane";
import { SplitDivider } from "../components/SplitDivider";
import { OverflowTip } from "../components/OverflowTip";
import { formatDate } from "../dates";
import { canClose, focusPane, shares, type PaneContent, type Split } from "../split";
import { paneNames, type PaneName } from "./panes";
import { paneTitleParts } from "./paneTitle";
import type { ScrollProps } from "../editor/WriterShell";

export function EditorArea({
  changeSplit,
  closeSplitPane,
  finishReattachment,
  item,
  onInsertQuote,
  onResearchChange,
  paneFooter,
  project,
  reattachment,
  renderWriter,
  scroll,
  resizePanes,
  setDestination,
  setReattachment,
  setSplitToolbar,
  split,
  splitOn,
  splitSources,
}: {
  changeSplit: (next: Split | null) => void;
  closeSplitPane: (index: number) => void;
  finishReattachment: () => void;
  item: Entry;
  onInsertQuote: (note: ResearchNote) => void;
  onResearchChange: (update: (research: ResearchData) => ResearchData, label: string) => void;
  paneFooter: (entry: Entry, side: PaneName, first: boolean) => ReactNode;
  project: Project;
  reattachment: { projectId: string; entryId: string; selection: { from: number; to: number } | null } | null;
  renderWriter: (entry: Entry, pane?: { index: number; count: number }, scroll?: ScrollProps) => ReactNode;
  /** SC-7: set only while the mode is "on"; the one entry pane then shows every section. */
  scroll?: ScrollProps;
  resizePanes: (index: number, position: number) => void;
  setDestination: (destination: string) => void;
  setReattachment: (value: null) => void;
  setSplitToolbar: (element: HTMLElement | null) => void;
  split: Split | null;
  splitOn: boolean;
  splitSources: (content: PaneContent) => Source | undefined;
}) {
  // Only a change to the reattachment target's live state needs to redraw this area.
  const live = useRef<ReadonlySet<string>>(new Set());
  const target = useRef(reattachment?.entryId);
  target.current = reattachment?.entryId;
  const [, refreshReattachment] = useState(0);
  const reportLive = scroll?.onLive;
  const onLive = useCallback((ids: string[]) => {
    const wasLive = !!target.current && live.current.has(target.current);
    live.current = new Set(ids);
    reportLive?.(ids);
    if (wasLive !== (!!target.current && live.current.has(target.current))) refreshReattachment((n) => n + 1);
  }, [reportLive]);
  const panes = splitOn && split ? split.panes : [{ kind: "entry", id: item.id } as PaneContent];
  const paneShares = splitOn && split ? shares(split) : [1];
  const names = paneNames(panes.length);
  const viewedEntry = scroll ? project.entries.find((e) => e.id === scroll.viewId) : undefined;
  const paneTitles = panes.map((content) =>
    content.kind === "entry"
      ? (viewedEntry ?? project.entries.find((e) => e.id === content.id))?.title ?? ""
      : splitSources(content)?.pdf?.name ?? "PDF",
  );

  return (
    <div className={"editor-area" + (splitOn ? " is-split" : "")}>
      {reattachment?.projectId === project.id && (scroll ? live.current.has(reattachment.entryId) : reattachment.entryId === item.id) && (
        <div className="reattach-banner" role="region" aria-label="Reattach comment">
          <span>Select the passage to attach this comment.</span>
          <button disabled={!reattachment.selection || (!!scroll && item.id !== reattachment.entryId)} onMouseDown={(event) => event.preventDefault()} onClick={finishReattachment}>
            Attach comment to selection
          </button>
          <button onClick={() => { setReattachment(null); setDestination("comments"); }}>
            Cancel reattachment
          </button>
        </div>
      )}
      {splitOn && (
        <div className="writer split-toolbar" ref={setSplitToolbar} />
      )}
      <div
        className="split-panes"
        key="split-panes"
        data-single={splitOn ? undefined : ""}
      >
        {splitOn && split && panes.slice(1).map((_, index) => {
          const paneIndex = index + 1;
          return (
            <SplitDivider
              key={"divider-" + paneIndex}
              style={{ order: 2 * paneIndex - 1 }}
              position={paneShares.slice(0, paneIndex).reduce((sum, share) => sum + share, 0)}
              onPosition={(position) => resizePanes(paneIndex - 1, position)}
              label={panes.length === 2 ? "Resize split view" : `Resize split view, ${names[paneIndex - 1]} divider`}
              min={panes.length === 2 ? 25 : 20}
              max={panes.length === 2 ? 75 : 80}
            />
          );
        })}
        {/* One list for one pane and for several, keyed by what each pane shows: a pane
            keeps its editor (undo history, scroll) when another opens or closes. */}
        {panes.map((content, index) => {
          const entry = content.kind === "entry" ? project.entries.find((e) => e.id === content.id) : undefined;
          const pdfSource = splitSources(content);
          const focusThis = splitOn && split ? () => changeSplit(focusPane(split, index)) : undefined;
          return (
            <section
              key={content.kind === "entry" ? (scroll ? "s:" + project.id : "e:" + content.id) : "p:" + content.sourceId}
              className="split-pane"
              data-side={names[index]}
              data-focused={splitOn && split && index === split.focused ? "" : undefined}
              aria-label={names[index][0].toUpperCase() + names[index].slice(1) + " pane"}
              style={splitOn ? ({ "--pane-share": paneShares[index], order: 2 * index } as CSSProperties) : undefined}
              onPointerDownCapture={focusThis}
              onFocusCapture={focusThis}
            >
                {splitOn && split && (
                  <div className="split-pane-header bar bar-compact bar-main">
                    {(() => {
                      const title = paneTitles[index];
                      const { head, tail } = paneTitleParts(title, paneTitles.filter((_, other) => other !== index));
                      return tail ? (
                        <span className="split-pane-title">
                          <OverflowTip label={title}>
                            <span className="split-pane-title-head">{head}</span>
                          </OverflowTip>
                          <span className="split-pane-title-tail">{tail}</span>
                        </span>
                      ) : (
                        <span className="split-pane-title">{title}</span>
                      );
                    })()}
                    {!scroll && entry?.origin && (
                      <span className="split-pane-origin">
                        Kept from “{entry.origin.sectionTitle}” --{" "}
                        {formatDate(new Date(entry.origin.removedAt))}
                      </span>
                    )}
                    {canClose(split, index) && (
                      <span className="cluster flush-end">
                        <button
                          className="split-close slot"
                          aria-label={`Close ${names[index]} pane`}
                          title={`Close ${names[index]} pane`}
                          onClick={() => closeSplitPane(index)}
                        >
                          <X size={16} />
                        </button>
                      </span>
                    )}
                  </div>
                )}
              {content.kind === "entry"
                  ? entry && (
                      <>
                        {scroll ? renderWriter(entry, undefined, { ...scroll, onLive }) : renderWriter(entry, splitOn ? { index, count: panes.length } : undefined)}
                        {splitOn && paneFooter(viewedEntry ?? entry, names[index], index === 0)}
                      </>
                    )
                  : pdfSource
                    ? <PdfPane projectId={project.id} source={pdfSource} research={project.research} onResearchChange={onResearchChange} onInsertQuote={onInsertQuote} />
                    : <p role="alert">This PDF is not stored in this project.</p>}
            </section>
          );
        })}
      </div>
    </div>
  );
}

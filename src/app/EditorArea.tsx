import { Fragment, type CSSProperties, type ReactNode } from "react";
import { X } from "lucide-react";
import type { Entry, Project } from "../model";
import type { ResearchData, ResearchNote, Source } from "../research/types";
import { PdfPane } from "../research/PdfPane";
import { SplitDivider } from "../components/SplitDivider";
import { canClose, focusPane, shares, type PaneContent, type Split } from "../split";
import { paneNames, type PaneName } from "./panes";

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
  onResearchChange: (update: (research: ResearchData) => ResearchData) => void;
  paneFooter: (entry: Entry, side: PaneName, first: boolean) => ReactNode;
  project: Project;
  reattachment: { projectId: string; entryId: string; selection: { from: number; to: number } | null } | null;
  renderWriter: (entry: Entry, pane?: { index: number; count: number }) => ReactNode;
  resizePanes: (index: number, position: number) => void;
  setDestination: (destination: string) => void;
  setReattachment: (value: null) => void;
  setSplitToolbar: (element: HTMLElement | null) => void;
  split: Split | null;
  splitOn: boolean;
  splitSources: (content: PaneContent) => Source | undefined;
}) {
  return (
    <div className={"editor-area" + (splitOn ? " is-split" : "")}>
      {reattachment?.projectId === project.id && reattachment.entryId === item.id && (
        <div className="reattach-banner" role="region" aria-label="Reattach comment">
          <span>Select the passage to attach this comment.</span>
          <button disabled={!reattachment.selection} onMouseDown={(event) => event.preventDefault()} onClick={finishReattachment}>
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
        {/* One list for one pane and for several, keyed by what each pane shows: a pane
            keeps its editor (undo history, scroll) when another opens or closes. */}
        {(splitOn && split ? split.panes : [{ kind: "entry", id: item.id } as PaneContent]).map((content, index, list) => {
          const names = paneNames(list.length);
          const entry = content.kind === "entry" ? project.entries.find((e) => e.id === content.id) : undefined;
          const pdfSource = splitSources(content);
          const paneShares = splitOn && split ? shares(split) : [1];
          const focusThis = splitOn && split ? () => changeSplit(focusPane(split, index)) : undefined;
          return (
            <Fragment key={content.kind === "entry" ? "e:" + content.id : "p:" + content.sourceId}>
              {splitOn && split && index > 0 && (
                <SplitDivider
                  position={paneShares.slice(0, index).reduce((sum, share) => sum + share, 0)}
                  onPosition={(position) => resizePanes(index - 1, position)}
                  label={list.length === 2 ? "Resize split view" : `Resize split view, ${names[index - 1]} divider`}
                  min={list.length === 2 ? 25 : 20}
                  max={list.length === 2 ? 75 : 80}
                />
              )}
              <section
                className="split-pane"
                data-side={names[index]}
                data-focused={splitOn && split && index === split.focused ? "" : undefined}
                aria-label={names[index][0].toUpperCase() + names[index].slice(1) + " pane"}
                style={splitOn ? ({ "--pane-share": paneShares[index] } as CSSProperties) : undefined}
                onPointerDownCapture={focusThis}
                onFocusCapture={focusThis}
              >
                {splitOn && split && (
                  <div className="split-pane-header bar bar-compact bar-main">
                    <span className="split-pane-title">{content.kind === "entry"
                      ? entry?.title
                      : pdfSource?.pdf?.name ?? "PDF"}</span>
                    {entry?.origin && (
                      <span className="split-pane-origin">
                        Kept from “{entry.origin.sectionTitle}” --{" "}
                        {new Date(entry.origin.removedAt).toLocaleDateString()}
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
                        {renderWriter(entry, splitOn ? { index, count: list.length } : undefined)}
                        {splitOn && paneFooter(entry, names[index], index === 0)}
                      </>
                    )
                  : pdfSource
                    ? <PdfPane projectId={project.id} source={pdfSource} research={project.research} onResearchChange={onResearchChange} onInsertQuote={onInsertQuote} />
                    : <p role="alert">This PDF is not stored in this project.</p>}
              </section>
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}

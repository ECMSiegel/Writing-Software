import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type MutableRefObject, type RefObject } from "react";
import { X } from "lucide-react";
import type { Project } from "../model";
import { ResearchPanel } from "../research/ResearchPanel";
import type { CslImportResult } from "../research/cslImport";
import { footnoteLocations } from "../derived/footnoteLocations";
import { OverflowTip } from "../components/OverflowTip";
import type { SourceIdentity } from "../research/useSourceIdentity";
import type { RestoreOptions } from "../undo/stack";

type PanelProps = ComponentProps<typeof ResearchPanel>;

/** Where the Research panel was when it last closed: kept in App for the session only, never saved (WS-18). */
export type ResearchMemory = { projectId: string; epoch: number; sourceId: string | null; scrollTop: number };

export function ResearchAside({
  asideRef,
  asideWidth,
  attachPdf,
  bibliography,
  citationContext,
  currentRef,
  deleteTextOnlyFootnote,
  focusFootnote,
  focusSource,
  goToFootnote,
  insertResearchNote,
  memory,
  mutate,
  onFlush,
  onInsertFootnote,
  openPdfBeside,
  project,
  reorderResearch,
  researchEpoch,
  researchTab,
  setCslImportPreview,
  setDestination,
  setFullResearch,
  uploadPdf,
}: {
  asideRef: RefObject<HTMLElement | null>;
  asideWidth: number;
  attachPdf: (sourceId: string, file: File) => Promise<void>;
  bibliography: PanelProps["bibliography"];
  citationContext: PanelProps["citationContext"];
  currentRef: MutableRefObject<Project | null>;
  deleteTextOnlyFootnote: (footnoteId: string) => void;
  focusFootnote: string | undefined;
  focusSource: string | undefined;
  goToFootnote: (footnoteId: string) => void;
  insertResearchNote: NonNullable<PanelProps["onInsertNote"]>;
  memory: MutableRefObject<ResearchMemory | null>;
  mutate: (change: (p: Project) => Project, edit?: undefined, undo?: RestoreOptions) => void;
  onFlush: () => Promise<void>;
  onInsertFootnote: ((id: string) => void) | undefined;
  openPdfBeside: (sourceId: string) => void;
  project: Project;
  reorderResearch: (list: "sources" | "notes", id: string, to: number) => void;
  researchEpoch: number;
  researchTab: "sources" | "notes" | "footnotes";
  setCslImportPreview: (preview: CslImportResult & { projectId: string }) => void;
  setDestination: (destination: string) => void;
  setFullResearch: (value: boolean) => void;
  uploadPdf: (file: File) => Promise<void>;
}) {
  // RS-12 (RS-D20): while the open source's row is scrolled away, the title names it and leads back to it.
  const [identity, setIdentity] = useState<SourceIdentity | null>(null);
  // WS-18: opened again with no target of its own (the Research heading), the panel shows the source
  // that was open and the place it was scrolled to when it closed. Any explicit open (a source or note
  // row, a citation) bumps researchEpoch or names a source, so it is never overridden.
  const [restore] = useState(() => {
    const last = memory.current;
    if (!last || last.projectId !== project.id || last.epoch !== researchEpoch || focusSource || focusFootnote || researchTab !== "sources") return null;
    if (last.sourceId && !project.research?.sources.some((s) => s.id === last.sourceId)) return null;
    return last;
  });
  const latest = useRef({ projectId: project.id, epoch: researchEpoch });
  latest.current = { projectId: project.id, epoch: researchEpoch };
  // Remember the place when the panel closes, however it closes (the aside is still on the page here).
  useLayoutEffect(() => {
    const aside = asideRef.current;
    return () => {
      const body = aside?.querySelector<HTMLElement>(".research-body");
      const onSources = aside?.querySelector('.research-tabs button[data-label="Sources"][aria-pressed="true"]');
      if (!body || !onSources) { memory.current = null; return; }
      const open = aside!.querySelector('button.source-toggle[aria-expanded="true"]')?.getAttribute("aria-controls");
      memory.current = { ...latest.current, sourceId: open ? open.replace(/-panel$/, "") : null, scrollTop: body.scrollTop };
    };
  }, [asideRef, memory]);
  // Once the remembered source is drawn open (and the panel has scrolled it into view), put the body back once.
  useEffect(() => {
    if (!restore) return;
    let frame = 0;
    let tries = 0;
    let seen = false;
    const step = () => {
      const aside = asideRef.current;
      const body = aside?.querySelector<HTMLElement>(".research-body");
      const ready = !restore.sourceId || aside?.querySelector(`button.source-toggle[aria-controls="${CSS.escape(restore.sourceId + "-panel")}"][aria-expanded="true"]`);
      if (body && ready && seen) { body.scrollTop = restore.scrollTop; return; }
      if (body && ready) seen = true; // one more frame, so the panel's own scroll-into-view runs first
      if (++tries < 60) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [restore, asideRef]);
  const restoreSource = restore && researchEpoch === restore.epoch ? restore.sourceId ?? undefined : undefined;
  return (
    <aside ref={asideRef} className="research-aside is-fixed-head" style={{ width: asideWidth }}>
      <header className="bar">
        {identity ? (
          <span className="research-identity">
            <OverflowTip label={identity.text}>
              <button type="button" className="panel-title is-identity" aria-label={`Go to source: ${identity.text}`} onClick={identity.reveal}>{identity.text}</button>
            </OverflowTip>
          </span>
        ) : <strong className="panel-title">Research</strong>}
        <button
          aria-label="Close research"
          onClick={() => {
            setFullResearch(false);
            setDestination("manuscript");
          }}
        >
          <X size={16} />
        </button>
      </header>
      <ResearchPanel
        key={researchEpoch}
        project={project}
        onFlush={onFlush}
        onUploadPdf={uploadPdf}
        initialTab={researchTab}
        focusFootnoteId={focusFootnote}
        focusSourceId={focusSource ?? restoreSource}
        footnoteLocations={footnoteLocations(project)}
        onGoToFootnote={goToFootnote}
        onDeleteTextOnlyFootnote={deleteTextOnlyFootnote}
        bibliography={bibliography}
        citationContext={citationContext}
        onInsertNote={insertResearchNote}
        onImportCsl={(result) => { if (currentRef.current?.id !== project.id) return; setCslImportPreview({ ...result, projectId: project.id }); }}
        onCaptureQuote={(note, insert) => { if (insert) insertResearchNote(note); }}
        onAttachPdf={(sourceId, file) => currentRef.current?.id === project.id ? attachPdf(sourceId, file) : Promise.resolve()}
        onOpenPdf={openPdfBeside}
        data={project.research}
        onChange={(research, undo) => {
          // A panel drawn for another project (closed during a lookup or a PDF read) never writes here.
          if (currentRef.current?.id !== project.id) return;
          // A note's typing is a step of the project's Undo, grouped by note and editing session (FX-7).
          if (undo) mutate((p) => ({ ...p, research }), undefined, { label: undo.label, undo: true, group: undo.group });
          else mutate((p) => ({ ...p, research }));
        }}
        onReorderSources={(id, to) => reorderResearch("sources", id, to)}
        onInsertFootnote={onInsertFootnote}
        onIdentity={setIdentity}
      />
    </aside>
  );
}

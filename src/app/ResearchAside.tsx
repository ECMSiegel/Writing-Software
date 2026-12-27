import { AsideFrame, useAsidePresence, usePanelLifetime } from "./useAsidePresence";
import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type MutableRefObject, type RefObject } from "react";
import { X } from "lucide-react";
import type { Project } from "../model";
import { ResearchPanel } from "../research/ResearchPanel";
import type { ResearchTab } from "../research/panel/useResearchPanel";
import type { CslImportResult } from "../research/cslImport";
import { footnoteLocations } from "../derived/footnoteLocations";
import { OverflowTip } from "../components/OverflowTip";
import type { SourceIdentity } from "../research/useSourceIdentity";
import type { ChangeOptions } from "../undo/stack";
import { emptyResearch, type ResearchData, type Source } from "../research/types";
import { forgetTyped } from "../research/useLookup";
import type { ProjectRider } from "../editor/projectRider";

type PanelProps = ComponentProps<typeof ResearchPanel>;

/** Where the Research panel was when it last closed: kept in App for the session only, never saved. */
export type ResearchMemory = { projectId: string; epoch: number; sourceId: string | null; scrollTop: number; tab: ResearchTab };

export function ResearchAside({ open, instant, ...props }: ComponentProps<typeof ResearchAsideBody> & { open: boolean; instant: boolean }) {
  const { mounted, closing } = useAsidePresence(open, props.asideRef, "aside", { instant });
  if (!mounted) return null;
  return (
    <aside
      inert={closing} aria-hidden={closing || undefined}
      ref={props.asideRef}
      className={closing ? "research-aside is-fixed-head out-of-flow" : "research-aside is-fixed-head"}
      style={closing ? undefined : { width: props.asideWidth }}
      // Once it is worked in, a wider window must not swap it for the citation card and lose what is half written.
      onFocus={() => props.setFullResearch(true)}
    >
      <AsideFrame shell={props.asideRef} closing={closing}>
        {/* By project: what was typed for one is not there for another. */}
        <ResearchAsideBody key={props.project.id} {...props} />
      </AsideFrame>
    </aside>
  );
}

function ResearchAsideBody({
  asideRef,
  attachPdf,
  bibliography,
  bibliographyEmpty,
  citationContext,
  currentRef,
  deleteSource,
  deleteTextOnlyFootnote,
  focusFootnote,
  focusSource,
  goToFootnote,
  insertResearchNote,
  memory,
  mutate,
  onClose,
  onFlush,
  onInsertFootnote,
  openPdfBeside,
  project,
  reorderResearch,
  researchEpoch,
  researchTab,
  setCslImportPreview,
  setFullResearch,
  uploadPdf,
}: {
  asideRef: RefObject<HTMLElement | null>;
  asideWidth: number;
  attachPdf: (sourceId: string, file: File, fill?: (source: Source) => Source) => Promise<void>;
  bibliography: PanelProps["bibliography"];
  bibliographyEmpty: PanelProps["bibliographyEmpty"];
  citationContext: PanelProps["citationContext"];
  currentRef: MutableRefObject<Project | null>;
  deleteSource: (sourceId: string) => void;
  deleteTextOnlyFootnote: (footnoteId: string) => void;
  focusFootnote: string | undefined;
  focusSource: string | undefined;
  goToFootnote: (footnoteId: string, entryId?: string) => void;
  insertResearchNote: NonNullable<PanelProps["onInsertNote"]>;
  memory: MutableRefObject<ResearchMemory | null>;
  mutate: (change: (p: Project) => Project, edit: undefined, undo: ChangeOptions) => void;
  onClose: () => void;
  onFlush: () => Promise<void>;
  onInsertFootnote: ((id: string, rider: ProjectRider) => boolean) | undefined;
  openPdfBeside: (sourceId: string) => void;
  project: Project;
  reorderResearch: (list: "sources" | "notes", id: string, to: number) => void;
  researchEpoch: number;
  researchTab: "sources" | "notes";
  setCslImportPreview: (preview: CslImportResult & { projectId: string }) => void;
  setFullResearch: (value: boolean) => void;
  uploadPdf: (file: File) => Promise<void>;
}) {
  const live = usePanelLifetime();
  // Every change made in the panel is a step of the project's Undo; one with no name of its own never folds.
  const write = (change: (research: ResearchData) => ResearchData, step?: { label: string; group?: string; discrete?: boolean }) => {
    if (currentRef.current?.id !== project.id) return;
    mutate((p) => ({ ...p, research: change(p.research ?? emptyResearch()) }), undefined,
      { undo: true, label: step?.label ?? "Edit research", discrete: step ? step.discrete : true, group: step?.group });
  };
  // While the open source's row is scrolled away, the title names it and leads back to it.
  const [identity, setIdentity] = useState<SourceIdentity | null>(null);
  // Opened again with no target of its own (the Research heading), the panel shows the tab, the
  // open source and the scroll place it had when it closed. Every explicit open (a source or note row,
  // a citation) bumps researchEpoch, so an unchanged epoch means nothing new was asked for.
  const [restore] = useState(() => {
    const last = memory.current;
    if (!last || last.projectId !== project.id || last.epoch !== researchEpoch) return null;
    // A source that is gone (a blank draft, dropped by the close) must not take the tab and place with it.
    return project.research?.sources.some((s) => s.id === last.sourceId) ? last : { ...last, sourceId: null };
  });
  const pending = useRef(restore); // until it is back on the page, a close must not remember less
  const latest = useRef({ projectId: project.id, epoch: researchEpoch });
  latest.current = { projectId: project.id, epoch: researchEpoch };
  const header = useRef<HTMLElement>(null);
  // Remember the place when the panel closes, however it closes (the aside is still on the page here).
  useLayoutEffect(() => {
    const aside = header.current?.parentElement;
    return () => {
      const body = aside?.querySelector<HTMLElement>(".research-body");
      const tab = aside?.querySelector('.research-tabs button[aria-pressed="true"]')?.getAttribute("data-tab") as ResearchTab;
      if (!body || pending.current?.tab === tab) return;
      const open = aside!.querySelector('button.source-toggle[aria-expanded="true"]')?.getAttribute("aria-controls");
      memory.current = { ...latest.current, tab, sourceId: open ? open.replace(/-panel$/, "") : null, scrollTop: body.scrollTop };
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
      const ready = restore.tab === "folder" // its list is read from disk, so it is drawn later
        ? aside?.querySelector('section[aria-label="Sources from this folder"] .source-list')
        : !restore.sourceId || aside?.querySelector(`button.source-toggle[aria-controls="${CSS.escape(restore.sourceId + "-panel")}"][aria-expanded="true"]`);
      if (body && ready && seen) { body.scrollTop = restore.scrollTop; pending.current = null; return; }
      if (body && ready) seen = true; // one more frame, so the panel's own scroll-into-view runs first
      if (++tries < 60) frame = requestAnimationFrame(step);
      else pending.current = null;
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [restore, asideRef]);
  // Restored: any footnote or source App still names was already shown before the close.
  const back = restore?.epoch === researchEpoch ? restore : null;
  return (
    <>
      <header ref={header} className="bar">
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
            forgetTyped();
            onClose();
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
        initialTab={back?.tab ?? researchTab}
        focusFootnoteId={back ? undefined : focusFootnote}
        focusSourceId={back ? back.sourceId ?? undefined : focusSource}
        footnoteLocations={footnoteLocations(project)}
        onGoToFootnote={goToFootnote}
        onDeleteSource={deleteSource}
        onDeleteTextOnlyFootnote={deleteTextOnlyFootnote}
        bibliography={bibliography}
        bibliographyEmpty={bibliographyEmpty}
        citationContext={citationContext}
        onInsertNote={insertResearchNote}
        onImportCsl={(result) => { if (currentRef.current?.id !== project.id) return; setCslImportPreview({ ...result, projectId: project.id }); }}
        onCaptureQuote={insertResearchNote}
        onAttachPdf={(sourceId, file, fill) => currentRef.current?.id === project.id ? attachPdf(sourceId, file, fill) : Promise.resolve()}
        onOpenPdf={openPdfBeside}
        data={project.research}
        // A panel that has closed holds an old copy of the research: only what is worked out afresh (`onUpdate`) is written.
        onChange={(research, step) => { if (live()) write(() => research, step); }}
        onUpdate={write}
        onReorderSources={(id, to) => reorderResearch("sources", id, to)}
        onInsertFootnote={onInsertFootnote}
        onIdentity={setIdentity}
      />
    </>
  );
}

import type { ComponentProps, MutableRefObject, RefObject } from "react";
import { X } from "lucide-react";
import type { Project } from "../model";
import { ResearchPanel } from "../research/ResearchPanel";
import type { CslImportResult } from "../research/cslImport";
import { footnoteLocations } from "../derived/footnoteLocations";

type PanelProps = ComponentProps<typeof ResearchPanel>;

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
  mutate: (change: (p: Project) => Project) => void;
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
  return (
    <aside ref={asideRef} className="research-aside" style={{ width: asideWidth }}>
      <header className="bar">
        <strong className="panel-title">Research</strong>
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
        focusSourceId={focusSource}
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
        onChange={(research) => {
          // A panel drawn for another project (closed during a lookup or a PDF read) never writes here.
          if (currentRef.current?.id !== project.id) return;
          mutate((p) => ({ ...p, research }));
        }}
        onReorderSources={(id, to) => reorderResearch("sources", id, to)}
        onInsertFootnote={onInsertFootnote}
      />
    </aside>
  );
}

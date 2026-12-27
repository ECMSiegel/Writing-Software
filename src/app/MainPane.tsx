import type { Dispatch, ReactNode, SetStateAction } from "react";
import type { Entry, Project } from "../model";
import type { ResearchData, Source } from "../research/types";
import type { PaneContent, Split } from "../split";
import type { PaneName } from "./panes";
import type { CitationPart } from "../research/citations";
import type { PeekNote } from "../research/NotePeek.tsx";
import type { BibliographyItem } from "../research/bibliography";
import type { RestorePatch } from "../organization/revisionDiff";
import { VersionPages } from "../history/VersionPages";
import { BibliographyPage } from "../research/BibliographyPage";
import { ContentsPage } from "../research/ContentsPage";
import { showBibliography } from "../research/showBibliography";
import type { useContents } from "./useContents";
import { EditorArea } from "./EditorArea";
import { CommentsWithoutPage } from "../comments/CommentLayer";
import type { ScrollProps } from "../editor/WriterShell";
import { defaultPageLayout } from "../editor/formatting";
import { exportSettings } from "../research/documentSettingsDefaults";
import { projectLayout } from "../layoutTraits";
import { listTitle } from "../research/citationStyle";
import { projectType } from "../page/headingLook";
import type { Mutate } from "./useProjectMutation";

export function MainPane({
  preview,
  previewName,
  previewAt,
  project,
  restoreVersion,
  restoreEntry,
  setPreview,
  destination,
  bibliography,
  bibliographyEmpty,
  contents,
  mutate,
  footnoteNumbers,
  inlineCitations,
  peekNote,
  resolveAsset,
  item,
  changeSplit,
  closeSplitPane,
  insertResearchNote,
  paneFooter,
  renderWriter,
  scroll,
  resizePanes,
  setDestination,
  setSplitToolbar,
  split,
  splitOn,
  splitSources,
  add,
  onResearchChange,
}: {
  preview: Project | null;
  previewName: string;
  previewAt: string | undefined;
  project: Project;
  restoreVersion: () => void;
  restoreEntry: (old: Entry, patch?: RestorePatch) => void;
  setPreview: Dispatch<SetStateAction<Project | null>>;
  destination: string;
  bibliography: BibliographyItem[];
  bibliographyEmpty: string;
  contents: ReturnType<typeof useContents>;
  mutate: Mutate;
  footnoteNumbers: Record<string, number>;
  inlineCitations: Record<string, CitationPart[]> | undefined;
  peekNote: PeekNote;
  resolveAsset: (assetId: string) => Promise<string | null>;
  item: Entry | undefined;
  changeSplit: (next: Split | null) => void;
  closeSplitPane: (index: number) => void;
  insertResearchNote: (note: { kind: string; text: string; sourceId?: string; locator?: string }) => void;
  paneFooter: (entry: Entry, side: PaneName, first: boolean) => ReactNode;
  renderWriter: (entry: Entry, pane?: { index: number; count: number }, scroll?: ScrollProps) => ReactNode;
  /** Set only while "Scroll through sections" is on in the one writing pane. */
  scroll?: ScrollProps;
  resizePanes: (index: number, position: number) => void;
  setDestination: Dispatch<SetStateAction<string>>;
  setSplitToolbar: Dispatch<SetStateAction<HTMLElement | null>>;
  split: Split | null;
  splitOn: boolean;
  splitSources: (content: PaneContent) => Source | undefined;
  add: (kind: Entry["kind"]) => void;
  onResearchChange: (update: (research: ResearchData) => ResearchData, label: string) => void;
}) {
  // What the Bibliography and Contents pages share.
  const sheet = {
    type: projectType(project),
    layout: project.pageLayout ?? { ...defaultPageLayout, mode: "pages" as const },
    pageSettings: exportSettings(project.documentSettings),
    templateId: project.templateId,
    traits: projectLayout(project),
    revision: `${project.id}|${project.revision}`,
  };
  return preview ? (
    <VersionPages
      version={preview}
      name={previewName}
      createdAt={previewAt}
      current={project}
      onRestore={() => restoreVersion()}
      onRestoreEntry={restoreEntry}
      onClose={() => setPreview(null)}
      resolveAsset={resolveAsset}
    />
  ) : destination === "bibliography" ? (
    <BibliographyPage
      items={bibliography}
      emptyText={bibliographyEmpty}
      settings={project.documentSettings}
      {...sheet}
      title={listTitle(project.research)}
      onChange={(patch) =>
        mutate((p) => ({
          ...p,
          documentSettings: {
            ...p.documentSettings,
            ...patch,
          },
        }), undefined, { label: "Bibliography setting", undo: true })
      }
    />
  ) : destination === "contents" ? (
    <ContentsPage
      items={contents.items}
      tail={[
        // As a PDF prints them: the endnotes, then the list of sources.
        ...(exportSettings(project.documentSettings).notes === "end" && Object.keys(footnoteNumbers).length
          ? [{ id: "notes" as const, text: "Notes" }]
          : []),
        ...(showBibliography(project) ? [{ id: "bibliography" as const, text: listTitle(project.research) }] : []),
      ]}
      {...sheet}
      onGo={contents.goTo}
      onGoBibliography={() => setDestination("bibliography")}
      project={project}
      numbers={footnoteNumbers}
      inline={inlineCitations}
      peekNote={peekNote}
      resolveAsset={resolveAsset}
    />
  ) : item ? (
    <EditorArea
      changeSplit={changeSplit}
      closeSplitPane={closeSplitPane}
      item={item}
      onInsertQuote={insertResearchNote}
      onResearchChange={onResearchChange}
      paneFooter={paneFooter}
      project={project}
      renderWriter={renderWriter}
      scroll={scroll}
      resizePanes={resizePanes}
      setSplitToolbar={setSplitToolbar}
      split={split}
      splitOn={splitOn}
      splitSources={splitSources}
    />
  ) : (
    <div className="empty-editor">
      <h1>A little room to begin.</h1>
      <button className="primary" onClick={() => add("section")}>
        Create a section
      </button>
      <CommentsWithoutPage />
    </div>
  );
}

import { AlertCircle, Check, History, PanelLeftClose, Trash2 } from "lucide-react";
import { listTitle } from "../research/citationStyle";
import type { Transaction } from "@tiptap/pm/state";
import type { Entry, Project } from "../model";
import type { SaveStatus } from "../save-queue";
import { ExportMenu } from "../export/ExportMenu";
import type { ExportProject } from "../export/document";
import { hintFor } from "../actions/registry";
import { HealthPopover } from "./HealthPopover";

type Mutate = (
  change: (p: Project) => Project,
  edit?: { entryId: string; transaction: Transaction },
  undo?: { label?: string; undo?: boolean; restore?: boolean },
) => void;

/** The bar above the page: sidebar toggle, breadcrumb (with rename and delete for a section), save status, Snapshot and Export. */
export function Topbar({
  writing,
  item,
  rename,
  remove,
  destination,
  status,
  healthAt,
  setHealthAt,
  project,
  exportProject,
  exportMenuOpen,
  setExportMenuOpen,
  setNotice,
  setError,
  mutate,
  exportCompleteProject,
  goToFootnote,
  snapshot,
}: {
  writing: boolean;
  item: Entry | undefined;
  rename: (e: Entry) => void;
  remove: (e: Entry) => void;
  destination: string;
  status: SaveStatus;
  healthAt: DOMRect | null;
  setHealthAt: (at: DOMRect | null) => void;
  project: Project | null;
  exportProject: ExportProject;
  exportMenuOpen: boolean;
  setExportMenuOpen: (open: boolean) => void;
  setNotice: (text: string) => void;
  setError: (text: string) => void;
  mutate: Mutate;
  exportCompleteProject: () => Promise<void>;
  goToFootnote: (footnoteId: string) => void;
  snapshot: () => void;
}) {
  return (
      <header className="topbar bar bar-main">
        <div className="cluster gap-2">
          <button
            className="slot"
            aria-label="Toggle sidebar"
            title={`Toggle sidebar (${hintFor("toggleSidebar")})`}
            onClick={() =>
              window.dispatchEvent(
                new Event("personal-word:reveal-sidebar"),
              )
            }
          >
            <PanelLeftClose size={16} />
          </button>
          <nav className="breadcrumb" aria-label="Breadcrumb">
            <ol>
              <li aria-current="page">
                {writing && item ? (
                  <>
                    <button
                      className="breadcrumb-title"
                      title={"Rename " + item.kind}
                      aria-label={"Rename " + item.kind}
                      onClick={() => rename(item)}
                    >
                      {item.title}
                    </button>
                    <button
                      className="delete-entry"
                      title={"Delete " + item.kind}
                      aria-label={"Delete " + item.kind}
                      onClick={() => remove(item)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </>
                ) : destination === "bibliography" ? (
                  listTitle(project?.research)
                ) : (
                  "Manuscript"
                )}
              </li>
            </ol>
          </nav>
        </div>
        <div className="cluster gap-4">
          <button
            type="button"
            className={"save-status " + status.state}
            aria-haspopup="dialog"
            onClick={(e) => setHealthAt(e.currentTarget.getBoundingClientRect())}
          >
            {status.state === "saved" ? (
              <Check size={16} />
            ) : status.state === "error" ? (
              <AlertCircle size={16} />
            ) : (
              <span className="save-dot" />
            )}
            {status.state === "saved"
              ? "Saved"
              : status.state === "pending"
                ? "Unsaved edits"
                : status.state === "saving"
                  ? "Saving…"
                  : "Save failed"}
          </button>
          {healthAt && project && (
            <HealthPopover
              projectId={project.id}
              status={status}
              anchor={healthAt}
              onClose={() => setHealthAt(null)}
            />
          )}
          <button className="snapshot-button" onClick={snapshot}>
            <History size={16} /> Snapshot
          </button>
          <ExportMenu
            project={exportProject}
            open={exportMenuOpen}
            onOpenChange={setExportMenuOpen}
            onNotice={setNotice}
            onError={setError}
            onSettingsChange={(patch) =>
              mutate((p) => ({ ...p, documentSettings: { ...p.documentSettings, ...patch } }), undefined, {
                label: `Export setting: ${Object.keys(patch).join(", ")}`,
                undo: true,
              })
            }
            onExportComplete={exportCompleteProject}
            onGoToCitation={(i) => { if (i.footnoteId) goToFootnote(i.footnoteId); }}
          />
        </div>
      </header>
  );
}

import { ArrowLeft, History, Plus, X } from "lucide-react";
import type { Entry, Project, Version } from "../model";
import { RevisionComparison } from "../organization/RevisionComparison";
import type { RestorePatch } from "../organization/revisionDiff";
import { TimeSlider } from "./TimeSlider";
import { scrollFadeRef } from "../components/scrollFade";

type Props = {
  project: Project | null;
  versions: Version[] | null;
  history: boolean;
  preview: Project | null;
  previewName: string;
  onShow: (automatic: boolean) => void;
  onClose: () => void;
  onSnapshot: () => void;
  onOpenVersion: (v: Version) => void;
  onClosePreview: () => void;
  onRestoreEntry: (entry: Entry, patch?: RestorePatch) => void;
  onRestoreVersion: () => void;
  loadVersion: (v: Version) => Promise<Project>;
  onRestoreLoaded: (state: Project, name: string) => void;
  onCompareLoaded: (state: Project, name: string) => void;
};

/** The Versions side panel (snapshots and recovery history). */
export function HistoryAside({ versions, history, onShow, onClose, onSnapshot, onOpenVersion, loadVersion, onRestoreLoaded, onCompareLoaded }: Props) {
  if (!versions) return null;
  return (
    <aside className="versions stack gap-4">
      <div className="panel-heading">
        <h2>Versions</h2>
        <button aria-label="Close versions" onClick={onClose}>
          <X size={16} />
        </button>
      </div>
      <div className="version-tabs">
        <button className={!history ? "selected" : ""} onClick={() => onShow(false)}>
          Snapshots
        </button>
        <button className={history ? "selected" : ""} onClick={() => onShow(true)}>
          Recovery history
        </button>
      </div>
      <p className="panel-help">
        {history ? "Previous saved states, kept automatically." : "Milestones you chose to keep."}
      </p>
      {!history && (
        <button className="primary" onClick={onSnapshot}>
          <Plus size={16} /> Create snapshot
        </button>
      )}
      {history && versions.length > 0 && (
        <TimeSlider versions={versions} load={loadVersion} onRestore={onRestoreLoaded} onCompare={onCompareLoaded} />
      )}
      {versions.length === 0 && (
        <p className="empty-hint">
          {history ? "History appears after your next save." : "Keep a version before taking a new direction."}
        </p>
      )}
      <div className="stack gap-0">
        {versions.map((v) => (
          <button className="version-item row" key={v.id} onClick={() => onOpenVersion(v)}>
            <History size={16} />
            <span className="stack gap-1">
              <strong>{v.name}</strong>
              <small>{new Date(v.createdAt).toLocaleString()}</small>
            </span>
          </button>
        ))}
      </div>
    </aside>
  );
}

/** The read-only version dialog: compare, restore a passage, or restore the whole version. */
export function HistoryPreview({ project, preview, previewName, onClosePreview, onRestoreEntry, onRestoreVersion }: Props) {
  if (!preview) return null;
  return (
    <div className="modal-backdrop">
      <div className="preview-dialog stack gap-4">
        <div className="panel-heading">
          <button onClick={onClosePreview}>
            <ArrowLeft size={16} /> Back
          </button>
          <span>READ-ONLY VERSION</span>
        </div>
        <h2>{previewName}</h2>
        <p>Restoring keeps a safety snapshot of your current writing.</p>
        <div className="preview-content" ref={scrollFadeRef}>
          {project && <RevisionComparison before={preview} current={project} onRestore={onRestoreEntry} />}
          {[
            ...preview.order.map((id) => preview.entries.find((e) => e.id === id)!),
            ...preview.entries.filter((e) => e.kind === "fragment"),
          ].map((e) => (
            <section key={e.id} id={"read-" + e.id}>
              <h3>
                {e.title} {e.kind === "fragment" && <small>-- Fragment</small>}
              </h3>
              <div className="read-prose">{e.text}</div>
            </section>
          ))}
        </div>
        <button className="primary" onClick={onRestoreVersion}>
          Restore this version
        </button>
      </div>
    </div>
  );
}

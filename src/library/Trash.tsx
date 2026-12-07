import { useEffect, useState } from "react";
import { ModalFrame } from "../app/ProjectDialogs";
import { useAppContext } from "../actions/context";
import { listTrash, restoreProject, trashNow, type TrashItem } from "../native/trash";
import "./trash.css";

export function Trash({ onClose }: { onClose: () => void }) {
  const ctx = useAppContext();
  const [items, setItems] = useState<TrashItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const reload = async () => {
    try {
      setItems(await listTrash());
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load Recently deleted.");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { void reload(); }, []);

  const act = async (item: TrashItem, action: (id: string) => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await action(item.id);
      await reload();
      window.dispatchEvent(new Event("personal-word:trash-changed"));
      await ctx.refreshLibrary();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "That action failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalFrame title="Recently deleted" size="medium" busy={busy} onCancel={onClose}>
      {error && <p className="trash-error" role="alert">{error}</p>}
      {loading ? (
        <p role="status">Loading Recently deleted…</p>
      ) : items.length === 0 ? (
        <p className="trash-empty">Nothing is in Recently deleted.</p>
      ) : (
        <div className="trash-items stack gap-0" role="list" aria-label="Deleted projects">
          <div className="trash-item trash-head row gap-3" aria-hidden="true">
            <span className="trash-name">Name</span>
            <span className="trash-date">Deleted</span>
            <span className="trash-words">Words</span>
            <span className="trash-act" />
            <span className="trash-act" />
          </div>
          {items.map((item) => (
            <div className="trash-item row gap-3" role="listitem" key={item.id}>
              <span className="trash-name trash-item-title">{item.title}</span>
              <span className="trash-date trash-item-meta">
                {item.deletedAt ? new Date(item.deletedAt).toLocaleDateString() : "Not recorded"}
              </span>
              <span className="trash-words trash-item-meta">{item.wordCount.toLocaleString()}</span>
              <button className="trash-act" type="button" disabled={busy} onClick={() => void act(item, restoreProject)}>Restore</button>
              <button className="trash-act trash-delete" type="button" disabled={busy} onClick={() => void act(item, trashNow)}>Delete now</button>
            </div>
          ))}
        </div>
      )}
    </ModalFrame>
  );
}

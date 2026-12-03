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
      setError(reason instanceof Error ? reason.message : "Could not load Trash.");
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
      setError(reason instanceof Error ? reason.message : "The Trash action failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalFrame title="Trash" busy={busy} onCancel={onClose}>
      {error && <p className="trash-error" role="alert">{error}</p>}
      {loading ? (
        <p role="status">Loading Trash…</p>
      ) : items.length === 0 ? (
        <p className="trash-empty">Trash is empty.</p>
      ) : (
        <ul className="trash-items stack gap-4" aria-label="Deleted projects">
          {items.map((item) => (
            <li className="trash-item row" key={item.id}>
              <div className="trash-item-info stack gap-1">
                <span className="trash-item-title">{item.title}</span>
                <span className="trash-item-meta">
                  {item.deletedAt ? new Date(item.deletedAt).toLocaleDateString() : "Date not recorded"}
                  {" -- "}{item.wordCount.toLocaleString()} {item.wordCount === 1 ? "word" : "words"}
                </span>
              </div>
              <div className="trash-item-actions cluster gap-3">
                <button type="button" disabled={busy} onClick={() => void act(item, restoreProject)}>Restore</button>
                <button className="trash-delete" type="button" disabled={busy} onClick={() => void act(item, trashNow)}>Delete now</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="dialog-actions cluster gap-4">
        <button type="button" disabled={busy} onClick={onClose}>Close</button>
      </div>
    </ModalFrame>
  );
}

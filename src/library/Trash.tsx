import { useEffect, useId, useRef, useState } from "react";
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
  // Delete now asks in its own row first (FP44): the row reads as a question, Cancel takes focus,
  // and only Delete acts. The buttons keep their places, so nothing moves under the pointer.
  const [asking, setAsking] = useState<string | null>(null);
  const focusAfter = useRef<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const questionId = useId();
  const titleId = useId();
  useEffect(() => {
    const which = focusAfter.current;
    focusAfter.current = null;
    if (which) list.current?.querySelector<HTMLElement>(`[data-ask="${CSS.escape(which)}"]`)?.focus();
  }, [asking]);
  // While a row asks, Escape cancels the question wherever focus is: in macOS WebKit the second click of
  // a double-click leaves focus on the page, and the dialog's own Escape would then close it (FP44 session).
  useEffect(() => {
    if (asking === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      e.stopPropagation();
      focusAfter.current = `delete-now:${asking}`;
      setAsking(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [asking]);
  const ask = (id: string | null, focus: string) => {
    focusAfter.current = focus;
    setAsking(id);
  };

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
        <div ref={list} className="trash-items stack gap-0" role="list" aria-label="Deleted projects">
          <div className="trash-item trash-head row gap-3" aria-hidden="true">
            <span className="trash-name">Name</span>
            <span className="trash-date">Deleted</span>
            <span className="trash-words">Words</span>
            <span className="trash-act" />
            <span className="trash-act" />
          </div>
          {items.map((item) => {
            const asked = asking === item.id;
            return (
              <div
                className="trash-item row gap-3"
                role="listitem"
                key={item.id}
              >
                <span className="trash-name trash-item-title" title={item.title} id={asked ? questionId : undefined}>
                  {asked ? "Send to the Mac's Trash?" : item.title}
                </span>
                {asked && <span className="visually-hidden" id={titleId}>{item.title}</span>}
                <span className="trash-date trash-item-meta">
                  {item.deletedAt ? new Date(item.deletedAt).toLocaleDateString() : "Not recorded"}
                </span>
                <span className="trash-words trash-item-meta">{item.wordCount.toLocaleString()}</span>
                {asked ? (
                  // The group's name (question, then the hidden title) tells a screen reader which project is asked about (CB-5b).
                  <span className="cluster gap-3" role="group" aria-labelledby={`${questionId} ${titleId}`}>
                    <button className="trash-act" type="button" data-ask={`cancel:${item.id}`} aria-describedby={questionId} disabled={busy} onClick={() => ask(null, `delete-now:${item.id}`)}>Cancel</button>
                    {/* Delete takes the place of Delete now, so the second click of a double-click (detail 2) must not confirm; a key press has detail 0. */}
                    <button className="trash-act trash-delete" type="button" aria-describedby={questionId} disabled={busy} onClick={(e) => { if (e.detail > 1) return; setAsking(null); void act(item, trashNow); }}>Delete</button>
                  </span>
                ) : (
                  <>
                    <button className="trash-act" type="button" disabled={busy} onClick={() => void act(item, restoreProject)}>Restore</button>
                    <button className="trash-act trash-delete" type="button" data-ask={`delete-now:${item.id}`} disabled={busy} onClick={() => ask(item.id, `cancel:${item.id}`)}>Delete now</button>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </ModalFrame>
  );
}

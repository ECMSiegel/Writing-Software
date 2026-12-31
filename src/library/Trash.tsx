import { useEffect, useId, useRef, useState } from "react";
import { ModalFrame } from "../app/ProjectDialogs";
import { useAppContext } from "../actions/context";
import { leftRecentlyDeleted } from "../components/noticeQueue";
import { listTrash, restoreProject, trashNow, type TrashItem } from "../native/trash";
import { saveEverything } from "../app/saveGate";
import { describeLastCopy, readLastCopy } from "../carry/lastCopy";
import { lackedWords, saveCompleteCopy } from "../carry/saveCopy";
import { driveFile } from "../drive/marks";
import { whyOf, wordsOf } from "../save-queue";
import { capabilities } from "../web/capabilities";
import { formatDate } from "../dates";
import "./trash.css";

export function Trash({ onClose }: { onClose: () => void }) {
  const ctx = useAppContext();
  const [items, setItems] = useState<TrashItem[]>([]);
  const [unreadable, setUnreadable] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Delete now asks in its own row first (FP44): the row reads as a question, Cancel takes focus,
  // and only Delete acts. The buttons keep their places, so nothing moves under the pointer.
  const [asking, setAsking] = useState<string | null>(null);
  const focusAfter = useRef<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  // Where there is no Trash to hand things to, "Delete" erases for good: the row says what became of the last copy.
  const forGood = !capabilities.macTrash();
  const questionId = useId();
  const titleId = useId();
  useEffect(() => {
    const which = focusAfter.current;
    focusAfter.current = null;
    if (forGood) setError(""); // it spoke of the row that asked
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
      const listing = await listTrash();
      setItems(listing.items);
      setUnreadable(listing.unreadable);
      setError("");
    } catch (reason) {
      setError(whyOf("Could not load Recently deleted", reason));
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
      leftRecentlyDeleted(item.id);
      await reload();
      window.dispatchEvent(new Event("personal-word:trash-changed"));
      await ctx.refreshLibrary();
    } catch (reason) {
      setError(whyOf("That action failed", reason));
    } finally {
      setBusy(false);
    }
  };

  const copy = async ({ id, title }: TrashItem) => {
    setBusy(true);
    setError("");
    try {
      const all = await saveEverything();
      if (!all.saved && all.unsaved.includes(id)) {
        setError("Your latest changes are not saved yet, so the copy would miss them: " + all.message);
        return;
      }
      const { result, missing } = await saveCompleteCopy({ id, title, record: true });
      if (result.outcome === "failed") setError(result.message);
      else if (result.outcome !== "cancelled" && missing.length) setError(lackedWords(missing).trim());
    } catch (reason) {
      setError("A copy could not be made: " + wordsOf(reason));
    } finally {
      // Drawn again, the row reads the last copy again.
      setBusy(false);
    }
  };

  const line = error && <p className="trash-error" role="alert">{error}</p>;
  return (
    <ModalFrame title="Recently deleted" size="medium" busy={busy} onCancel={onClose}>
      {!(forGood && asking) && line}
      {unreadable > 0 && (
        <p className="quiet-note">
          {unreadable === 1
            ? "1 deleted project cannot be read. Its folder stays in your writing folder."
            : `${unreadable} deleted projects cannot be read. Their folders stay in your writing folder.`}
        </p>
      )}
      {loading ? (
        <p role="status">Loading Recently deleted…</p>
      ) : items.length === 0 ? (
        !unreadable && <p className="trash-empty">Nothing is in Recently deleted.</p>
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
            const cells = (
              <>
                <span className="trash-name trash-item-title" title={item.title} id={asked ? titleId : undefined}>
                  {item.title}
                </span>
                {asked ? (
                  <span className="trash-question" id={questionId}>{forGood ? "Delete for good?" : "Send to the Mac's Trash?"}</span>
                ) : (
                  <>
                    <span className="trash-date trash-item-meta">
                      {item.deletedAt ? formatDate(new Date(item.deletedAt)) : "Not recorded"}
                    </span>
                    <span className="trash-words trash-item-meta">{item.wordCount.toLocaleString()}</span>
                  </>
                )}
                {asked ? (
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
              </>
            );
            if (!asked || !forGood)
              return <div className="trash-item row gap-3" role="listitem" key={item.id}>{cells}</div>;
            const record = readLastCopy(item.id);
            const inDrive = import.meta.env.VITE_FOLIO_HOME === "web" ? driveFile(item.id) : null;
            const behind = !!inDrive && !(inDrive.revision! >= item.revision!);
            // What Drive has of the project as it is here is a copy of it: "No copy" would then not be true.
            const copyLine = record || !inDrive ? describeLastCopy(record, item.revision!)
              : behind ? "Its copy in Google Drive does not have your latest changes." : "";
            return (
              <div className="trash-item stack gap-1" role="listitem" key={item.id}>
                <div className="row gap-3">{cells}</div>
                {copyLine && (
                  <div className="cluster gap-3">
                    <span className="quiet-note">{copyLine}</span>
                    <button type="button" className="settings-text-action cluster" disabled={busy} onClick={() => void copy(item)}>Save a copy</button>
                  </div>
                )}
                {inDrive && (
                  // A row, so that it stands as far from the rule below as a line with a button does.
                  <div className="row">
                    <p className="quiet-note">
                      Its copy in Google Drive stays{behind && record ? ", without your latest changes" : ""}. You can delete it there.
                    </p>
                  </div>
                )}
                {/* Below the buttons: above them it would push Delete to where Save a copy was just pressed. */}
                {line}
              </div>
            );
          })}
        </div>
      )}
    </ModalFrame>
  );
}

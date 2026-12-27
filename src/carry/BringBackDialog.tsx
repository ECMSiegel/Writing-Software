import { useState } from "react";
import { flushSync } from "react-dom";
import { working } from "../app/atWork";
import { ChoiceList, DialogResult, ModalFrame } from "../app/ProjectDialogs";
import { wordsOf } from "../save-queue";
import type { Question } from "./bringBack";

/** What to do with a file whose project is already here. It stays until an action has worked or it is closed. */
export function BringBackDialog({ question, onClose }: { question: Question; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  const act = async (action: () => Promise<void>) => {
    // At once: Replace takes the focus off the page, and the dialog must have noted the pressed button by then.
    flushSync(() => setBusy(true));
    setResult("");
    try {
      await working(action);
      onClose();
    } catch (e) {
      setResult(wordsOf(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <ModalFrame title={question.title} busy={busy} onCancel={onClose}>
      <p className="dialog-body">{question.body}</p>
      {question.missing.length > 0 && (
        <ChoiceList rows={question.missing.map((m) => ({ id: m.assetId, name: m.name, note: "not in the file", actions: [] }))} />
      )}
      <DialogResult text={result} />
      <div className="dialog-actions cluster gap-4">
        <button type="button" disabled={busy} onClick={onClose}>Cancel</button>
        {question.actions.map((a) => (
          <button key={a.label} type="button" className={a.primary ? "primary" : ""} disabled={busy} onClick={() => void act(a.run)}>
            {a.label}
          </button>
        ))}
      </div>
    </ModalFrame>
  );
}

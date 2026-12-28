/** The "Google Drive" row under the Saved mark, in the web version. */
import { useState } from "react";
import { useOptionalAppContext } from "../actions/context";
import { useDrive } from "../drive/useDrive";
import { savedRow } from "../drive/words";
import { wordsOf } from "../save-queue";
import { isOpenInTab } from "./saveGate";

export function DriveHealth({ projectId, onDone, onClose }: {
  projectId: string;
  /** A pressed button goes with what it did: the keyboard stays in the popover. */
  onDone(): void;
  onClose(): void;
}) {
  const drive = useDrive();
  const reopen = useOptionalAppContext()?.app.reopenProject;
  const [failed, setFailed] = useState("");
  if (!drive?.state.account) return null;
  const { state, store } = drive;
  const row = savedRow(state, projectId, isOpenInTab(projectId));
  if (!row) return null;
  const note = failed || row.note;
  const putBack = () => {
    setFailed("");
    onDone();
    void store.putBack(projectId).catch((e) => setFailed(wordsOf(e)));
  };
  return (
    <>
      <div className="row">
        <span className="row-label">Google Drive</span>
        <span className="row-value">{row.value}</span>
      </div>
      {/* Adds nothing to the popover's width, then takes all of it. */}
      {note && <p className="quiet-note" role="status" style={{ width: 0, minWidth: "100%" }}>{note}</p>}
      {row.action === "putBack" && (
        <div className="row">
          <button type="button" className="settings-text-action" onClick={putBack}>Put back in Google Drive</button>
        </div>
      )}
      {row.action === "newer" && reopen && (
        <div className="row">
          <button type="button" className="settings-text-action" onClick={() => { onClose(); void reopen(projectId); }}>
            Get the newer copy
          </button>
        </div>
      )}
    </>
  );
}

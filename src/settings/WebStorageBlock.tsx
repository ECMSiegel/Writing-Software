/** Settings > Storage in the web version: how much is kept here, and "Remove everything from this browser". */
import { useEffect, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { working } from "../app/atWork";
import { DialogResult, ModalFrame } from "../app/ProjectDialogs";
import { saveEverything } from "../app/saveGate";
import { ACCOUNT_KEY } from "../drive/marks";
import { saveFile } from "../native/saveFile";
import { useDrive } from "../drive/useDrive";
import { wordsOf } from "../save-queue";
import { home } from "../storeHomes/home";
import type { RecoveryCopy } from "../storeHomes/types";
import { CopyList, copyWords, MAKING } from "../web/CopyList";
import { persisted, storageEstimate } from "../web/persist";
import { leftoverJournals, removeEverything } from "../web/wipe";

const size = (bytes: number) =>
  bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${(bytes / 1e6).toFixed(1)} MB`;

export function WebStorageBlock() {
  const [used, setUsed] = useState("");
  const [kept, setKept] = useState("");
  const [removing, setRemoving] = useState(false);
  const signedIn = !!useDrive()?.state.account;
  useEffect(() => {
    void storageEstimate().then((e) => setUsed(e ? `${size(e.used)} of ${size(e.quota)}` : "Unknown"));
    void persisted().then((is) => setKept(is === null ? "Unknown" : is ? "Yes" : "No"));
  }, []);
  return (
    <div className="stack gap-2">
      <div className="row">
        <span className="row-label">Space used</span>
        <span className="row-value">{used}</span>
      </div>
      <div className="row">
        <span className="row-label">Protected by your browser</span>
        <span className="row-value">{kept}</span>
      </div>
      <p className="quiet-note">
        Clearing this site's data in your browser still removes everything{signedIn ? " kept here" : ""}.
      </p>
      <div className="row">
        <button type="button" className="text-danger" onClick={() => setRemoving(true)}>
          Remove everything from this browser...
        </button>
      </div>
      {removing && <RemoveDialog onClose={() => setRemoving(false)} />}
    </div>
  );
}

function RemoveDialog({ onClose }: { onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [line, setLine] = useState("");
  /** The unsaved journals a stop has named; the next press may lose those. */
  const [shown, setShown] = useState<RecoveryCopy[]>([]);
  const [version, setVersion] = useState(0);
  const [keptCopies, setKeptCopies] = useState(0);
  // Read once: the removal itself takes the sign-in away.
  const [signedIn] = useState(() => !!localStorage.getItem(ACCOUNT_KEY));
  useEffect(() => {
    // A list that cannot be read is still offered: saving it says why.
    home().listKeptCopies!().then((copies) => setKeptCopies(copies.length), () => setKeptCopies(1));
  }, [version]);

  const saveRecovery = async () => {
    setLine(MAKING);
    await working(async () => {
      await saveEverything();
      const copies = [...leftoverJournals(localStorage), ...(await home().listKeptCopies!())];
      const { recoveryFile } = await import("../web/recoveryFile");
      const { file, missing } = await recoveryFile(copies);
      const lacked = missing.length ? ` Not in it, because this browser cannot read them: ${missing.join(", ")}.` : "";
      const result = await saveFile(file);
      // What the copy lacks is said only of a copy there is.
      setLine(copyWords(result) + (result.outcome === "handed" || result.outcome === "saved" ? lacked : ""));
    }).catch((e) => setLine("A copy could not be made: " + wordsOf(e)));
  };
  const remove = async () => {
    // Drawn before the hold takes the focus from the pressed button: the dialog then gives it back after a stop.
    flushSync(() => {
      setBusy(true);
      setLine("Removing everything…");
    });
    const stopped = await removeEverything(shown);
    if (stopped.unsaved) setShown(stopped.unsaved);
    setLine(stopped.message);
    setVersion((n) => n + 1);
    setBusy(false);
  };

  const recovery = keptCopies || leftoverJournals(localStorage).length
    ? [{
        id: "recovery",
        name: "Recovery copies and writing never saved",
        actions: [{ label: "Save a copy", disabled: busy, run: () => void saveRecovery() }],
      }]
    : [];
  // Outside the app's root, which is inert while the removal holds typing: what is said here stays readable.
  return createPortal(
    <ModalFrame title="Remove everything from this browser" busy={busy} onCancel={onClose}>
      <p className="dialog-body">
        This removes every project, every version, every recovery copy kept for you and any writing not yet saved, with
        your settings, templates and added fonts. This cannot be undone.
        {signedIn && " What is already in Google Drive stays there; what has not reached it is lost."}
        {signedIn && !navigator.onLine && " You are offline, so this browser stays signed in to Google for this site. To end " +
          "that too, connect first."}
      </p>
      <CopyList onResult={setLine} extra={recovery} busy={busy} version={version} />
      <DialogResult text={line} />
      <div className="dialog-actions cluster gap-4">
        <button type="button" disabled={busy} onClick={onClose}>Cancel</button>
        {/* A stop asks for a second press: a double click or a key held down is not one. */}
        <button type="button" className="primary destructive" disabled={busy}
          onKeyDown={(e) => { if (e.repeat) e.preventDefault(); }}
          onClick={(e) => { if (e.detail < 2) void remove(); }}>
          Remove everything
        </button>
      </div>
    </ModalFrame>,
    document.body,
  );
}

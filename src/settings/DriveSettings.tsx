/** Google Drive in the web version's Settings. General: the account and how it stands. Storage: the folder. */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { DialogResult, ModalFrame } from "../app/ProjectDialogs";
import { saveEverything } from "../app/saveGate";
import type { DriveState } from "../drive/driveStore";
import { useDrive } from "../drive/useDrive";
import { folderNews, noFolder, signOutQuestion, statusLine, unsent } from "../drive/words";
import { storage } from "../storage";
import { MACHINE } from "../machineWord";

/** In a window as narrow as a phone this column is narrower than the first word: it may break, and is not cut. */
const RECONNECT = "Recon\u00ADnect Google Drive";

/** What changes with the sign-in and not with each send, so that it can be read out when it changes. */
function sentence({ account, phase }: DriveState): string {
  if (phase === "signing-in") return "Waiting for Google's window. If it has closed, press the button again.";
  if (phase === "reconnect") return "Google Drive is no longer connected. What waits stays in this browser.";
  if (phase === "unavailable") return "Google Drive cannot be reached just now; it is tried again by itself.";
  if (account) return `Signed in as ${account.email}`;
  return "Your projects stay in this browser; sign in and a copy of each is also kept in your own Google Drive, " +
    `to open on another ${MACHINE}, and the app sees only the files it makes there.`;
}

const canSend = ({ phase, projects }: DriveState) => phase === "on" && Object.values(projects).some(unsent);

export function DriveSettings() {
  const drive = useDrive();
  const [titles, setTitles] = useState<ReadonlyMap<string, string>>(new Map());
  const [question, setQuestion] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const pressed = useRef(false);
  useEffect(() => {
    void storage.list().then(({ projects }) => setTitles(new Map(projects.map((p) => [p.id, p.title]))), () => {});
  }, [drive?.state.projects]);
  // A button that was pressed can be gone with the next state: the keyboard goes to the one that stands there now.
  useLayoutEffect(() => {
    if (pressed.current && !question && document.activeElement === document.body)
      box.current?.querySelector("button")?.focus();
  }, [drive?.state.phase, question]);
  // "Send now" goes once all is sent. Not to "Sign out" then, which a second press would work.
  const sending = !!drive && canSend(drive.state);
  useLayoutEffect(() => {
    if (pressed.current && !sending && document.activeElement === document.body) box.current?.focus();
  }, [sending]);
  if (!drive) return null;
  const { state, store } = drive;
  const { account, phase } = state;
  const on = phase === "on";

  const signOut = async () => {
    // What was just typed is stored first, so that it is counted.
    await saveEverything();
    const ask = signOutQuestion(store.snapshot());
    if (ask) setQuestion(ask);
    else await store.signOut();
  };

  const action = (label: string, onClick: () => void, first?: boolean) => (
    <div className="row" style={{ order: first ? -1 : undefined }}>
      <button type="button" className="settings-text-action" onClick={onClick}>{label}</button>
    </div>
  );

  return (
    // One thing to a row, as "This browser" has it: a narrow window breaks a button's words and cuts none of them.
    <div ref={box} tabIndex={-1} className="stack gap-2" onClickCapture={() => (pressed.current = true)}>
      <div className="row"><p role="status" className="quiet-note">{sentence(state)}</p></div>
      {on && <div className="row"><p className="quiet-note">{statusLine(state, titles)}</p></div>}
      {/* Signed out, this button takes the line of the row's name, with the sentence under it. The sign-in is asked in
          the press itself, or the browser blocks the window. */}
      {(!account || phase === "reconnect" || phase === "signing-in") && action(account ? RECONNECT : "Sign into Google Drive", () => store.signIn(), true)}
      {sending && action("Send now", () => void store.syncNow())}
      {account && action("Sign out", () => void signOut())}
      {account && <p className="quiet-note">Sign out is for this browser only. Your projects stay here.</p>}
      <DialogResult text={state.message ?? ""} />
      {question && createPortal(
        <ModalFrame title="Sign out" onCancel={() => setQuestion(null)}>
          <p className="dialog-body">{question}</p>
          <div className="dialog-actions cluster gap-4">
            <button type="button" onClick={() => setQuestion(null)}>Cancel</button>
            <button type="button" className="primary" onClick={() => { setQuestion(null); void store.signOut(); }}>
              Sign out
            </button>
          </div>
        </ModalFrame>,
        document.body,
      )}
    </div>
  );
}

export function DriveFolder() {
  const drive = useDrive();
  const box = useRef<HTMLDivElement>(null);
  const pressed = useRef(false);
  const phase = drive?.state.phase;
  // Another computer may have chosen another folder since.
  useEffect(() => {
    if (phase === "on") void drive!.store.lookAtFolder();
  }, [phase]);
  const folder = drive?.state.folder ?? {};
  // The links go while a move runs, and "Try again" once it has worked: the keyboard goes to what is there.
  useLayoutEffect(() => {
    const at = document.activeElement;
    if (pressed.current && (at === document.body || at === box.current))
      (box.current?.querySelector("button") ?? box.current)?.focus();
  }, [folder.moving, folder.owed]);
  if (!drive) return null;
  const { state, store } = drive;
  const quiet = noFolder(state);
  if (quiet) return <div className="row"><p className="quiet-note">{quiet}</p></div>;
  const link = (label: string, onClick: () => void) => (
    <div className="row">
      <button type="button" className="settings-text-action" onClick={onClick}>{label}</button>
    </div>
  );

  return (
    <div ref={box} tabIndex={-1} className="stack gap-2" onClickCapture={() => (pressed.current = true)}>
      <div className="row" style={{ overflowWrap: "anywhere" }}>
        {folder.name ?? (folder.unread ? "Google Drive cannot be reached just now." : "Looking at Google Drive…")}
      </div>
      <DialogResult text={folderNews(folder)} />
      {/* No link that would do nothing: none while a move runs, and "Choose folder…" only where the login service says
          that choosing works. */}
      {!folder.moving && folder.owed && link("Try again", () => void store.lookAtFolder())}
      {!folder.moving && folder.chooser && link("Choose folder…", () => store.chooseFolder())}
    </div>
  );
}

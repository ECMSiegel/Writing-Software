import { StrictMode, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import ReactDOM from "react-dom/client";
import App from "../App";
import { ChoiceList } from "../app/ProjectDialogs";
import { lackedWords, saveCompleteCopy } from "../carry/saveCopy";
import { LogoMark } from "../components/LogoMark";
import { initFonts, useInterfaceFont } from "../fonts/registry";
import { ACCOUNT_KEY } from "../drive/marks";
import type { Summary } from "../model";
import { wordsOf } from "../save-queue";
import { storage } from "../storage";
import { openWebDb } from "../storeHomes/web/idb";
import { webHome } from "../storeHomes/web/webHome";
import { doneThisSession, isPrivateWindow, noteDone } from "./browserFacts";
import { handOver, requestHandoff, serveHandoff } from "./handoff";
import { lateParts } from "./lateParts";
import { BlockedStoragePage, PrivateWindowPage } from "./PrivateWindowPage";
import { mayShowApp, watchUpdates } from "./registerSw";
import { acquireWriterLock, type WriterLock } from "./writerLock";

const PRIVATE_SEEN = "folio.web.privateContinue";

/** Throws when this browser refuses what the app cannot do without. It changes nothing. */
async function askStorage(): Promise<void> {
  localStorage.getItem("folio.workspace.appearance");
  new BroadcastChannel("folio.handoff").close();
  const opened = openWebDb().catch((e) => {
    // Anything else, a full disk say, the app tells of itself.
    if (e?.name === "SecurityError") throw e;
  });
  // A refusal comes at once; a slow database must not keep the page empty.
  await Promise.race([opened, new Promise((go) => setTimeout(go, 1000))]);
}

/** The browser version's start-up (main.tsx). A page that reloads itself waits out its old self for a second. */
export async function startWeb(root: HTMLElement): Promise<void> {
  const page = ReactDOM.createRoot(root);
  // Safari brings a page back by Back without the lock it held: load it anew. The app goes first here too, or it
  // would ask about unsaved words, and "stay" would leave a second tab writing.
  const leave = () => {
    page.unmount();
    location.reload();
  };
  addEventListener("pageshow", (e) => void (e.persisted && leave()));
  let lock: Awaited<ReturnType<typeof acquireWriterLock>>;
  try {
    watchUpdates(leave);
    await askStorage();
    lock = await acquireWriterLock({ retryMs: 1000 });
  } catch {
    page.render(<StrictMode><BlockedStoragePage /></StrictMode>);
    return;
  }
  const privateHint = await isPrivateWindow();
  page.render(
    <StrictMode>
      <WebRoot lock={lock.held ? lock : null} privateHint={privateHint} />
    </StrictMode>,
  );
  void lateParts();
}

/** The start-up work of the tab that is about to show the app; the gate page has no use for it. */
function ready(lock: WriterLock): WriterLock | null {
  // The app of an old version is never put over what a newer one has written: the page is on its way to that one.
  if (!mayShowApp()) return null;
  void initFonts();
  // Only the tab that writes talks to Drive. A project opened before that code has come waits for it, but only where
  // someone has signed in.
  const drive = import("../drive/driveStore");
  webHome.beforeOpen = async (id) => {
    if (!localStorage.getItem(ACCOUNT_KEY)) return;
    // The code itself may not arrive; once it is here it keeps to a time of its own.
    const late = new Promise<null>((go) => setTimeout(go, 4_000, null));
    await Promise.race([drive, late]).then((m) => m?.driveStore.beforeOpen(id)).catch(() => {});
  };
  void drive.then((m) => m.startDrive(), () => {});
  return lock;
}

/** The app in the one tab that holds the writer lock, the gate page in every other. */
function WebRoot({ lock, privateHint = false }: { lock: WriterLock | null; privateHint?: boolean }) {
  const [continued, setContinued] = useState(() => !privateHint || doneThisSession(PRIVATE_SEEN));
  const [held, setHeld] = useState(() => (lock && continued ? ready(lock) : null));
  useEffect(() => {
    if (!held) return;
    return serveHandoff(handOver(() => {
      // The app first: it asks before a page with unsaved changes is left.
      flushSync(() => setHeld(null));
      // The page ends, and only that frees the lock. So nothing the app left running (a file still being read, say)
      // writes once another tab has it.
      location.reload();
    }));
  }, [held]);
  if (!continued) {
    return (
      <PrivateWindowPage
        onContinue={() => {
          noteDone(PRIVATE_SEEN);
          setContinued(true);
          if (lock) setHeld(ready(lock));
        }}
      />
    );
  }
  if (held) return <App />;
  return <WriterGate onHeld={(next) => setHeld(ready(next))} />;
}

const TITLE = "Writing Software is open in another tab";

/** A whole page, not a dialog. This tab writes nothing: it reads the list, and one whole project for a copy (K3.6). */
function WriterGate({ onHeld }: { onHeld(lock: WriterLock): void }) {
  const [projects, setProjects] = useState<Summary[]>([]);
  const [line, setLine] = useState("");
  const [again, setAgain] = useState(false);
  const asking = useRef<ReturnType<typeof requestHandoff> | null>(null);
  const copying = useRef(false);
  // The chosen interface font, only read: initFonts is for the tab that writes.
  const font = useInterfaceFont();
  useEffect(() => void document.documentElement.style.setProperty("--ui-font", font), [font]);
  useEffect(() => {
    storage.list().then((found) => setProjects(found.projects), (e) => setLine(wordsOf(e)));
    return () => asking.current?.cancel();
  }, []);
  const useItHere = () => {
    if (asking.current) return;
    setLine("Waiting for the other tab…");
    const request = (asking.current = requestHandoff());
    void request.outcome.then((got) => {
      asking.current = null;
      if (got !== "not-answering" && !("refused" in got)) return onHeld(got);
      setAgain(true);
      setLine(got === "not-answering" ? "The other tab is not answering. Close it, then try again." : got.refused);
    });
  };
  const saveACopy = async ({ id, title }: Summary) => {
    if (copying.current) return;
    copying.current = true;
    setLine("Making a copy…");
    try {
      const { result, missing } = await saveCompleteCopy({ id, title, record: false });
      setLine(result.outcome === "cancelled" ? "" : result.outcome === "failed" ? result.message
        : `A copy as last saved in this browser was ${result.outcome === "handed" ? "handed to your browser" : "saved"}.${lackedWords(missing)}`);
    } catch (e) {
      setLine(wordsOf(e));
    }
    copying.current = false;
  };
  return (
    <main className="library" aria-label={TITLE}>
      <div className="stack gap-5">
        <div className="brand" role="img" aria-label="Writing Software"><LogoMark /></div>
        <h1 className="panel-title">{TITLE}</h1>
        <div className="dialog-body">Only one tab can write at a time. A copy saved here holds your writing as last saved in this browser.</div>
        <ChoiceList rows={projects.map((p) => ({ id: p.id, name: p.title, actions: [{ label: "Save a copy", run: () => void saveACopy(p) }] }))} />
        <div role="status" className={line ? "quiet-note" : "visually-hidden"}>{line}</div>
        <div className="cluster gap-4">
          <button type="button" className="primary" onClick={useItHere}>Use it here</button>
          {again && <button type="button" className="settings-text-action" onClick={useItHere}>Try again</button>}
        </div>
      </div>
    </main>
  );
}

import { StrictMode, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import ReactDOM from "react-dom/client";
import App from "../App";
import { ChoiceList } from "../app/ProjectDialogs";
import { saveCompleteCopy } from "../carry/saveCopy";
import { LogoMark } from "../components/LogoMark";
import { migrateInterfaceFont } from "../fonts/migrateInterfaceFont";
import { initFonts, useInterfaceFont } from "../fonts/registry";
import type { Summary } from "../model";
import { wordsOf } from "../save-queue";
import { storage } from "../storage";
import { handOver, requestHandoff, serveHandoff } from "./handoff";
import { watchUpdates } from "./registerSw";
import { acquireWriterLock, type WriterLock } from "./writerLock";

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
  watchUpdates(leave);
  const lock = await acquireWriterLock({ retryMs: 1000 });
  page.render(
    <StrictMode>
      <WebRoot lock={lock.held ? lock : null} />
    </StrictMode>,
  );
}

/** The start-up calls that write storage: only a tab that is about to show the app makes them. */
function ready(lock: WriterLock): WriterLock {
  migrateInterfaceFont();
  void initFonts();
  return lock;
}

/** The app in the one tab that holds the writer lock, the gate page in every other. */
export function WebRoot({ lock }: { lock: WriterLock | null }) {
  const [held, setHeld] = useState(() => lock && ready(lock));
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
  if (held) return <App />;
  return <WriterGate onHeld={(next) => setHeld(ready(next))} />;
}

const TITLE = "Writing Software is open in another tab";

/** A whole page, not a dialog. This tab writes nothing: it reads the list, and one whole project for a copy (K3.6). */
export function WriterGate({ onHeld }: { onHeld(lock: WriterLock): void }) {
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
      const lacked = missing.length ? ` The project itself lacked: ${missing.join(", ")}.` : "";
      setLine(result.outcome === "cancelled" ? "" : result.outcome === "failed" ? result.message
        : `A copy as last saved in this browser was ${result.outcome === "handed" ? "handed to your browser" : "saved"}.${lacked}`);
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

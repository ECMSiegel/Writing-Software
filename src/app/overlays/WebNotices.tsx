import { useEffect, useRef, useState } from "react";
import type { AppContext } from "../../actions/context";
import { ACCOUNT_KEY } from "../../drive/marks";
import { unsent } from "../../drive/words";
import { focusMounted } from "../../editor/restorePlace";
import { onStored } from "../../storeHomes/web/webHome";
import { type BrowserFacts, doneThisSession, noteDone, readBrowserFacts } from "../../web/browserFacts";
import { CopyList } from "../../web/CopyList";
import { requestPersistence } from "../../web/persist";
import { webWarnings } from "../../web/warnings";
import { defineOverlay } from "../overlays";
import { DialogResult, ModalFrame } from "../ProjectDialogs";
import { editsHeld, saveEverything } from "../saveGate";

const WARNED = "folio.web.warned";

/** Resolves after the first store that leaves something of the writer's own here: a new or a changed project. */
const firstOfTheirOwn = () => new Promise<void>((resolve) => {
  let found = false;
  const look = () => readBrowserFacts().then(({ projects }) => {
    if (!projects.length) return;
    found = true;
    resolve();
  }, () => {});
  // A moment after: what tells a project from a file apart is noted once it is stored.
  onStored(() => void (found || setTimeout(look)));
});

/**
 * Resolves when nothing is on its way to Google Drive any more: what is told then is true, and a project that is about
 * to be sent is not called the only copy. At once for a writer who is not signed in, or when Drive cannot be had; after
 * a minute in any case, for a network that lets the sign-in through and Google Drive not.
 */
async function driveSettled(): Promise<void> {
  if (!localStorage.getItem(ACCOUNT_KEY)) return;
  const { driveStore } = await import("../../drive/driveStore");
  const settled = () => {
    const { account, phase, looked, projects } = driveStore.snapshot();
    if (phase === "reconnect" || phase === "unavailable" || !localStorage.getItem(ACCOUNT_KEY)) return true;
    return !!account && phase === "on" && !!looked && !Object.values(projects).some((p) => unsent(p) && p.state !== "failed");
  };
  if (settled()) return;
  await new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(limit);
      off();
      resolve();
    };
    const limit = setTimeout(done, 60_000);
    const off = driveStore.subscribe(() => void (settled() && done()));
  });
}

/** The browser version only: one notice a session of what puts the writing at risk, and a save when the page is hidden. */
function WebNotices({ ctx }: { ctx: AppContext }) {
  const app = useRef(ctx);
  app.current = ctx;
  const [open, setOpen] = useState(false);
  const [line, setLine] = useState("");

  useEffect(() => {
    // The box typed in since the keyboard came to it.
    let typed: EventTarget | null = null;
    const typing = (event: Event) => {
      typed = event.target;
    };
    const entered = () => {
      typed = null;
    };
    // A best effort, never proof (K2.3). Whoever holds the page saves it, and may be emptying the store (O7).
    const save = () => {
      if (editsHeld()) return;
      // On a touch screen a page put away can be thrown out of memory, and a name or a value still in its box
      // would go with it. The box is told that it was left, which keeps it; the keyboard stays where it is.
      const box = document.activeElement;
      if (box instanceof HTMLInputElement && box === typed && matchMedia("(pointer: coarse)").matches) {
        typed = null;
        box.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
      }
      void saveEverything();
    };
    const hidden = () => {
      if (document.hidden) save();
    };
    document.addEventListener("input", typing, true);
    document.addEventListener("focusin", entered, true);
    document.addEventListener("visibilitychange", hidden);
    addEventListener("pagehide", save);
    return () => {
      document.removeEventListener("input", typing, true);
      document.removeEventListener("focusin", entered, true);
      document.removeEventListener("visibilitychange", hidden);
      removeEventListener("pagehide", save);
    };
  }, []);

  useEffect(() => {
    if (doneThisSession(WARNED)) return;
    let live = true;
    const copy = () => {
      // The notice goes with this press: the dialog gives the keyboard back to the text, not to a button that is gone.
      if (app.current.editor) focusMounted(app.current.editor);
      setLine("");
      setOpen(true);
    };
    const say = (facts: BrowserFacts) => {
      const said = webWarnings(facts);
      if (!live || !said.length) return;
      noteDone(WARNED);
      app.current.notify(said.join(" "), { label: "Save a copy", run: copy });
    };
    readBrowserFacts()
      // Nothing of the writer's own yet (the Welcome project as it came is none): told once there is, and the browser,
      // asked to keep it, has answered. Firefox asks the writer, who may leave that open: after ten seconds nothing is
      // promised, and that is told.
      .then((facts) => (facts.projects.length ? facts : firstOfTheirOwn()
        .then(() => Promise.race([requestPersistence(), new Promise((go) => setTimeout(go, 10_000))])).then(readBrowserFacts)))
      .then((facts) => (localStorage.getItem(ACCOUNT_KEY) ? driveSettled().catch(() => {}).then(readBrowserFacts) : facts))
      .then(say, () => {}); // a list that cannot be read is said by the Projects page
    return () => {
      live = false;
    };
  }, []);

  return open && (
    <ModalFrame title="Save a copy" onCancel={() => setOpen(false)}>
      <CopyList onResult={setLine} />
      <DialogResult text={line} />
    </ModalFrame>
  );
}

// The compile-time test that picks the web home (storeHomes/home.ts), so no other build holds any of this.
if (import.meta.env.VITE_FOLIO_HOME === "web")
  defineOverlay({ id: "webNotices", render: (ctx) => <WebNotices ctx={ctx} /> });

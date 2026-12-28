/** The browser's projects as the engine meets them: the web store, and the rules a carried file is brought in by. */
import { editsHeld, isOpenInTab } from "../app/saveGate";
import { hasJournal } from "../app/sessionState";
import { keep, look, read, replace } from "../carry/bringBack";
import { readStoredBundle } from "../carry/bundle";
import { pairIds } from "../carry/idmap";
import { readSync, writeSync } from "../carry/sync";
import { projectOrigin } from "../model";
import { collectJournal, strayEntries } from "../recoveryCopy";
import { storage } from "../storage";
import { home } from "../storeHomes/home";
import { broughtIn } from "../web/browserFacts";
import { type Shelf, stampOf } from "./sync";

/** The key the Welcome card writes: the project the first visit brought in. */
export const WELCOME_KEY = "folio.web.welcomeProject";

/** A sync record of a file in Drive; the warnings leave these to Drive's own marks. */
const fromDrive = (id: string) => {
  const record = readSync(id);
  if (record) writeSync(id, { ...record, drive: true });
};

export const webShelf: Shelf = {
  async ids() {
    const { projects } = await storage.list();
    const { items } = await home().listAside();
    return [...projects, ...items].map((p) => p.id);
  },
  async info(id) {
    const project = await home().loadRaw(id).catch(() => null);
    if (!project) return null;
    const versions = await home().versions(id, false);
    const { items } = await home().listAside();
    return {
      revision: project.revision,
      stamp: stampOf(project.revision, versions.map((v) => v.id)),
      originId: projectOrigin(project),
      title: project.title,
      // As a carried copy asks it: a section on its own in the journal is writing too.
      journal: hasJournal(id) || !!(collectJournal(localStorage, id) ?? strayEntries(localStorage, id)),
      aside: items.some((p) => p.id === id),
      untouched: localStorage.getItem(WELCOME_KEY) === id && (await broughtIn(id)),
    };
  },
  read: readStoredBundle,
  async add(file) {
    // Held: something is replacing or removing what is here.
    if (editsHeld()) throw new Error("A project from Drive is added once your writing has been saved.");
    const { match } = await look(file);
    if (match.kind === "same") return match.id;
    const id = await keep(file, match.kind === "unrelated" ? file.project.title : `${file.project.title} copy`);
    fromDrive(id);
    return id;
  },
  canReplace: async (id, file) => !!pairIds(file, await read(id)),
  async replace(id, file, known, still) {
    // `still` is asked once, right before the write: after a yes the opening waits for it (beforeOpen).
    if (isOpenInTab(id)) return false;
    const { originId } = file.manifest;
    writeSync(id, { originId, revision: known.revision, receivedFp: known.fp, asReceived: known.revision, drive: true });
    try {
      await replace(file, id, { id, fingerprint: known.fp }, still);
    } catch {
      // Nothing was replaced: it waits for the next opening.
      return false;
    }
    fromDrive(id);
    return true;
  },
  confirmed(id, { originId, revision, fp }) {
    writeSync(id, { originId, revision, receivedFp: fp, asReceived: revision, drive: true });
  },
};

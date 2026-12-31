/** Bringing a complete project file back. When anything is in doubt, both are kept. */
import { appStorage } from "../app/sessionState";
import { holdEdits, isOpenInTab, saveEverything, STILL_TYPING } from "../app/saveGate";
import { type Project, projectOrigin } from "../model";
import { collectJournal, strayEntries } from "../recoveryCopy";
import { wordsOf } from "../save-queue";
import { storage } from "../storage";
import { home } from "../storeHomes/home";
import { sameJson } from "../undo/patch";
import { bundleFingerprint, readStoredBundle, type StoredBundle } from "./bundle";
import { versionFingerprint } from "./fingerprint";
import { type Here, mapIds, pairIds } from "./idmap";
import { classify, type Local, type Match } from "./matchOrigin";
import { lackedWords } from "./saveCopy";
import { readSync, writeSync } from "./sync";
import type { Unpacked } from "./unpack";

export const SAFETY = "Before replacing with a carried copy";

/** A reason a replace stopped that already says nothing was replaced. */
class Stop extends Error {}
const CHANGED = "The project here changed, so it was not replaced.";

/** What the writer is asked, as `BringBackDialog` shows it. An action that fails says why and leaves the dialog. */
export type Question = {
  title: string;
  body: string;
  missing: Unpacked["missing"];
  actions: { label: string; primary?: true; run(): Promise<void> }[];
};
export type BringBackUi = { ask(question: Question): void; tell(text: string): void };

/** An empty header is a journal too: `hasJournal` would not see it. */
const journaled = (id: string) => !!(collectJournal(appStorage(), id) ?? strayEntries(appStorage(), id));

/**
 * What a project here is compared as. A replace that failed after its safety copy leaves that copy, which holds
 * nothing the project does not: it must not be what keeps the next try from replacing.
 */
async function comparedAs(bundle: StoredBundle, file: Unpacked): Promise<string> {
  const full = await bundleFingerprint(bundle);
  if (!bundle.versions.some((v) => v.name === SAFETY)) return full;
  const now = await versionFingerprint(bundle.project);
  const versions: StoredBundle["versions"] = [];
  for (const v of bundle.versions)
    if (v.name !== SAFETY || (await versionFingerprint(v.project)) !== now) versions.push(v);
  const without = await bundleFingerprint({ ...bundle, versions });
  return without === file.fingerprint || without === file.manifest.basedOn ? without : full;
}

/** One project here, and the fingerprint of the file it was last in step with and has not been saved since. */
export type InStep = { id: string; fingerprint: string };

/**
 * The projects here that came from where the file did, as they are now, and what the file is to them. With `only`,
 * what the file is to that one, which Drive knows to be the file's.
 */
export async function look(file: Unpacked, only?: InStep): Promise<{ match: Match; titles: Map<string, string> }> {
  const { originId } = file.manifest;
  const locals: Local[] = [];
  const titles = new Map<string, string>();
  for (const { id, title, originId: from } of (await storage.list()).projects) {
    if (only && id !== only.id) continue;
    const memory = readSync(id);
    // Only a project that may be related is read whole. The Mac's list names no origin, so there it is every one.
    if (from !== undefined && from !== originId && memory?.originId !== originId) continue;
    const stored: Project | null = await home().loadRaw(id).catch(() => null);
    if (memory?.originId !== originId && (!stored || projectOrigin(stored) !== originId)) continue;
    const fingerprint = only ? only.fingerprint
      : await readStoredBundle(id).then((bundle) => comparedAs(bundle, file)).catch(() => null);
    locals.push({ id, revision: stored?.revision ?? null, fingerprint, memory, hasJournal: journaled(id), isOpen: isOpenInTab(id) });
    titles.set(id, title);
  }
  return { match: classify(file, locals, { canReplace: home().kind !== "preview" }), titles };
}

/** A project as a replace pairs it: what is stored, and its named versions with their fingerprints. */
export async function read(id: string): Promise<Here> {
  const project = await home().loadRaw(id);
  if (!project) throw new Stop(CHANGED);
  const versions: Here["versions"] = [];
  for (const { id: key, name, createdAt } of await home().versions(id, false)) {
    const old = await home().version(id, key, false);
    versions.push({ name, createdAt, project: old, fingerprint: await versionFingerprint(old) });
  }
  return { project, versions };
}

/** A second project beside what is here, or the first of its line. */
export async function keep(file: Unpacked, title: string): Promise<string> {
  const bundle = mapIds(file, { mode: "both", title });
  const { revision } = await storage.importComplete(bundle).catch((e) => {
    throw new Error(`Nothing was imported. ${wordsOf(e)}`);
  });
  // Without this a file made here later has no `basedOn`, and where it came from could never be offered Replace.
  writeSync(bundle.project.id, { originId: file.manifest.originId, revision, receivedFp: file.fingerprint, asReceived: revision });
  return bundle.project.id;
}

/**
 * Each step only after the one before; a failure writes nothing more. The safety copy stays. `still` is asked last:
 * whether whoever called still wants it.
 */
export async function replace(file: Unpacked, id: string, only?: InStep, still: () => boolean = () => true): Promise<void> {
  const release = await holdEdits();
  if (!release) throw new Stop(STILL_TYPING);
  try {
    // Before the save: that clears a journal no newer than what it last saved, whatever the journal says.
    if (journaled(id)) throw new Stop(CHANGED);
    const everything = await saveEverything();
    if (!everything.saved) throw new Stop(`Nothing was replaced. ${everything.message} Open that project's tab, then try again.`);
    const fresh = (await look(file, only)).match;
    if (fresh.kind !== "newer" || fresh.id !== id) throw new Stop(CHANGED);

    const key = await home().snapshot(id, SAFETY);
    const safety = await home().version(id, key, false);
    const before = await home().loadRaw(id);
    if (!before || !sameJson(safety, before))
      throw new Stop("The safety copy did not read back the same, so nothing was replaced.");

    const here = await read(id);
    // The revision that was compared with the file, not only the one in the safety copy: a save may lie between.
    if (here.project.revision !== readSync(id)?.revision || journaled(id) || isOpenInTab(id) || !still())
      throw new Stop(CHANGED);
    const pairs = pairIds(file, here);
    if (!pairs) throw new Stop(CHANGED);
    const bundle = mapIds(file, {
      mode: "replace", title: file.project.title, localId: id, expectRevision: here.project.revision,
      localVersions: here.versions, pairs,
    });
    const { revision } = await storage.importComplete(bundle);
    writeSync(id, { originId: file.manifest.originId, revision, receivedFp: file.fingerprint, asReceived: revision });
  } catch (e) {
    const said = wordsOf(e);
    throw e instanceof Stop || said.includes("Nothing was replaced") ? e : new Error(`Nothing was replaced. ${said}`);
  } finally {
    release();
  }
}

export async function bringBack(source: File, open: (id: string) => Promise<void>, ui: BringBackUi): Promise<void> {
  try {
    const { unpackCarryFile } = await import("./unpack");
    const file = await unpackCarryFile(source);
    const { match, titles } = await look(file);
    // It is in place by now: a failure to open it must not look like one to try again.
    const show = async (id: string, title: string, done = "") => {
      const failed = await open(id).then(
        () => "",
        (e) => `“${title}” is among your projects, but it could not be opened: ${wordsOf(e)}`,
      );
      const said = [done, lackedWords(file.missing.map((m) => m.name)).trim(), failed].filter(Boolean).join(" ");
      if (said) ui.tell(said);
    };
    const keepBoth = async (title: string) => show(await keep(file, title), title);
    if (match.kind === "unrelated") return await keepBoth(file.project.title);

    // What the file lacks is named for a match too: the project here lacks the same.
    const question: Question = { title: file.project.title, body: "You already have this.", missing: file.missing, actions: [] };
    if (match.kind !== "same") {
      question.body = "This file and what is here differ. Keep both adds the file as a second project and leaves this one as it is.";
      question.actions = [{ label: "Keep both", primary: true, run: () => keepBoth(`${file.project.title} copy`) }];
      // Replace is offered only where History can be kept joined to the writing.
      if (match.kind === "newer" && pairIds(file, await read(match.id))) {
        const { id } = match;
        const title = titles.get(id)!;
        question.body = "This file holds newer writing than what is here. Replace puts it in place of what is here, which stays in " +
          "History. Keep both adds it as a second project.";
        // Before "Keep both": the filled button stands last.
        question.actions.unshift({
          label: "Replace",
          run: async () => {
            await replace(file, id);
            await show(id, file.project.title, `Replaced ${title} with the newer copy. What was here is kept in History as “${SAFETY}”.`);
          },
        });
      } else if (match.kind === "fork" && match.openTab) {
        question.body += ` “${titles.get(match.ids[0])}” is open in a tab. Close the tab and open this file again to replace it.`;
      }
    }
    ui.ask(question);
  } catch (e) {
    ui.tell(wordsOf(e));
  }
}

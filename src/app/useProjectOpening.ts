import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import type { Project, Summary, Version } from "../model";
import type { NoticeAction } from "../components/Notice";
import { commentsForDisplay } from "../organization/healComments";
import { DamagedJournal, recover, sameStored, scanJournals, wordsOf, type SaveQueue } from "../save-queue";
import { activeOf, pdfHolderIds, select, type Split } from "../split";
import { storage } from "../storage";
import { adoptTimeline, setUndoProject } from "../undo/timeline";
import type { Destination } from "./destinations";
import type { Panel } from "./panelRequest";
import type { ChoiceDialog } from "./ProjectDialogs";
import { announceRecentChanged, pruneRecent } from "./recent";
import { keepStrayEntries, recoveryChoice, stoppedChoice, type Stopped } from "./recoveryChoices";
import { appStorage, hasJournal, loadSplit, recoveryEntries, rememberLastProject } from "./sessionState";
import type { PendingReveal } from "./useSectionJumps";

type ProjectOpeningDeps = {
  queue: SaveQueue;
  current: MutableRefObject<Project | null>;
  opening: MutableRefObject<boolean>;
  locations: MutableRefObject<Record<string, { active: string; destination: string; panel: Panel | null }>>;
  pendingJump: MutableRefObject<{ id: string; entryId: string } | null>;
  pendingContentChange: MutableRefObject<{
    projectId: string;
    entryId: string;
    amend: (project: Project) => Project;
    undoLabel?: string;
  } | null>;
  pendingReveal: MutableRefObject<PendingReveal | null>;
  pendingFootnote: MutableRefObject<{ id: string; entryId: string } | null>;
  remountEditors: () => void;
  startSession: (p: Project) => void;
  resetPanels: (to: Destination, panel?: Panel | null) => void;
  download: (name: string, data: string, type: string) => void;
  setLibrary: Dispatch<SetStateAction<Summary[]>>;
  setLibraryListed: Dispatch<SetStateAction<boolean>>;
  setDamagedJournals: Dispatch<SetStateAction<DamagedJournal[]>>;
  setDamagedFolders: Dispatch<SetStateAction<string[]>>;
  setProject: Dispatch<SetStateAction<Project | null>>;
  setSplit: Dispatch<SetStateAction<Split | null>>;
  setActive: Dispatch<SetStateAction<string>>;
  setVersions: Dispatch<SetStateAction<Version[] | null>>;
  setPreview: Dispatch<SetStateAction<Project | null>>;
  setQuery: Dispatch<SetStateAction<string>>;
  setNotice: (text: string, action?: NoticeAction) => void;
  setChoice: Dispatch<SetStateAction<ChoiceDialog | null>>;
  setError: Dispatch<SetStateAction<string>>;
};

/** Reading the list of projects, and opening one of them: its recovery, its place and its panes. */
export function useProjectOpening({
  queue, current, opening, locations, pendingJump, pendingContentChange, pendingReveal, pendingFootnote, remountEditors,
  startSession, resetPanels, download, setLibrary, setLibraryListed, setDamagedJournals, setDamagedFolders, setProject,
  setSplit, setActive, setVersions, setPreview, setQuery, setNotice, setChoice, setError,
}: ProjectOpeningDeps) {
  const refreshLibrary = useCallback(async () => {
    const { projects, damaged } = await storage.list();
    // Anything that has gone to the Trash leaves File > Open Recent; a project made while the list was read stays.
    pruneRecent(new Set([...projects.map((p) => p.id), current.current?.id ?? ""]));
    announceRecentChanged();
    const scan = scanJournals(recoveryEntries());
    for (const p of scan.recovered)
      if (!projects.some((s) => s.id === p.id))
        try {
          recover(null, appStorage(), p.id);
          projects.unshift({ id: p.id, title: p.title, updatedAt: p.updatedAt });
        } catch (e) {
          // It cannot make a project on its own and there is none stored: a row that hands over its words instead.
          if (!(e instanceof DamagedJournal)) throw e;
          e.said = `“${p.title}” is not among your projects. Export keeps a copy of what was not saved in it.`;
          scan.damaged.push(e);
        }
    setLibrary(projects);
    setLibraryListed(true);
    setDamagedJournals(scan.damaged);
    setDamagedFolders(damaged);
  }, []);
  const enter = useCallback(
    (p: Project, pending: boolean, sectionId: string | null = null) => {
      adoptTimeline(p);
      setUndoProject(p.id);
      pendingJump.current = null;
      pendingContentChange.current = null;
      // K7.6: shown converted and healed. What is saved (the queue's copy, `p`) stays as stored until a change.
      const shown = commentsForDisplay(p);
      const was = current.current;
      current.current = shown;
      // The project on screen, opened in another state (a newer recovery copy): its editors still hold the old words.
      if (was && was !== shown && was.id === p.id && (was.revision !== p.revision || !sameStored(was, shown))) remountEditors();
      startSession(shown);
      setProject(shown);
      const location = locations.current[p.id];
      const linkedSection = p.entries.find((e) => e.id === sectionId && e.kind === "section");
      pendingReveal.current = linkedSection ? { projectId: p.id, entryId: linkedSection.id, caret: "keep" } : null;
      pendingFootnote.current = null;
      const savedSplit = loadSplit(
        p.id,
        p.entries.map((e) => e.id),
        pdfHolderIds(p.research),
      );
      const restoredSplit = linkedSection && savedSplit ? select(savedSplit, linkedSection.id) : savedSplit;
      setSplit(restoredSplit);
      setActive(
        linkedSection?.id ??
          (restoredSplit
            ? activeOf(restoredSplit)
            : location?.active && p.entries.some((e) => e.id === location.active)
              ? location.active
              : (p.order[0] ?? p.entries[0]?.id ?? "")),
      );
      resetPanels(linkedSection || location?.destination === "settings" ? "manuscript" : (location?.destination ?? "manuscript"), location?.panel);
      setVersions(null);
      setPreview(null);
      setQuery("");
      rememberLastProject(p.id);
      if (pending) {
        queue.enqueue(p);
        setNotice("Recovered pending edits from the local journal.");
      }
    },
    [queue],
  );
  const open = useCallback(
    async (id: string, sectionId: string | null = null, before?: Stopped): Promise<void> => {
      if (opening.current) return;
      opening.current = true;
      const stop = (s: Stopped, say: (text: string) => void) => {
        setChoice(stoppedChoice(s));
        if (!s.kept.length) say(s.why);
      };
      // F6: the writer can type on in the project on screen until the moment it is left.
      const leave = async () => current.current?.id === id || queue.safeToLeave(current.current?.id);
      try {
        await queue.flush();
        let saved: Project | null = null;
        let failure: unknown;
        let damaged: unknown; // OW-2/OW-6: stored refused only for a table's grid; repaired once the journal is compared
        try {
          ({ project: saved, refusal: damaged } = await storage.open(id));
        } catch (e) {
          failure = e;
        }
        // The copy kept beside a damaged stored copy is repaired and saved before the journal goes; false: today's path.
        const settle = async (w: Project, fromJournal: boolean) => {
          const fixed = damaged && saved ? await storage.settle(saved, w, damaged, appStorage()) : null;
          if (!fixed) return false;
          setNotice((fromJournal ? "Recovered pending edits from the local journal. " : "") + fixed.notice);
          await leave();
          queue.open(id, fixed.project);
          enter(fixed.project, false, sectionId);
          return true;
        };
        if (!before) await leave();
        // OW-7: queue.open cleans unsafe font values in place; `saved` stays exactly as stored for the kept original.
        const disk = damaged ? structuredClone(saved) : saved;
        const tables = damaged ? storage.repairable : undefined;
        let p: Project | null;
        try {
          // After a choice that stopped, only look: nothing is opened without the writer asking again.
          p = before ? recover(disk, appStorage(), id, tables) : queue.open(id, disk, tables);
        } catch (e) {
          // E4: see src/app/recoveryChoices.ts. Both copies are kept before either choice does anything.
          const ask = saved && disk && recoveryChoice(e, {
            saved, disk, refusal: damaged, journal: appStorage(), before, download,
            opened: async ({ project, notice }) => {
              await leave();
              queue.open(id, project);
              enter(project, false, sectionId);
              setChoice(null);
              setNotice(notice.text, notice.action);
            },
            stopped: (s) => open(id, sectionId, s).catch((err) => stop({ ...s, why: `${s.why} ${wordsOf(err)}` }, setError)),
          });
          if (ask) return setChoice(ask);
          throw saved ? e : failure;
        }
        if (before) return stop({ ...before, why: `${before.why} Open the project again.` }, setNotice);
        if (!p) throw failure;
        if (damaged && (await settle(p, p !== disk))) return;
        const strays = keepStrayEntries(id); // read before the writer can type; kept while they do
        enter(p, p !== saved || hasJournal(id), sectionId);
        if (!saved)
          setNotice(
            "Opened a local recovery copy. Review your writing, then retry saving.",
          );
        const said = await strays;
        if (said) setNotice(said.text, said.action);
      } finally {
        opening.current = false;
      }
    },
    [enter, queue],
  );
  return { refreshLibrary, enter, open };
}

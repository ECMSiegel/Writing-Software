// A paste into a section: what it brings of notes and lists is made ready before the editor reads it, its notes ride
// on the one transaction that lands it, and what could not come along is said.
import { Extension, type Editor } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import type { Node, Slice } from "@tiptap/pm/model";
import { Plugin, type Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { editsHeld } from "../../app/saveGate";
import { insertPastedImages, pastedImageFiles } from "../../import/pasteImages";
import { needsNormalising, normalisePastedHtml } from "../../import/pasteHtml";
import { jsonDepthOk } from "../../model";
import { plainPasteArmed } from "../../native/clipboard";
import { copySerializer, isBlank, markerIdsIn, notesRider, withoutLostMarks, withoutOthersNotes, type PastedNote } from "../../research/pastedNotes";
import { getShortcutOverrides, resolveChord } from "../../shortcuts/store";
import { timelineOf } from "../../undo/timeline";
import { getImageInserter } from "../media";
import { emptyReport, mergeReports, pasteNotice, setPasteReporter, type PasteReport } from "../pasteReport";
import { rideWith } from "../projectRider";
import type { SectionPorts } from "../useSectionEditor";
import type { LivePart } from "./index";

/** One paste, from its event until the microtask after it. */
type Flight = { plain: boolean; notes: PastedNote[]; report: PasteReport; claimed: boolean };
const flights = new WeakMap<EditorView, Flight>();
const landed = new WeakSet<Transaction>();

/** True while a paste without formatting is being handled in this editor. */
export const isPlainPaste = (view: EditorView): boolean => !!flights.get(view)?.plain;

/** True for the one transaction that puts a paste in the text, whoever made it (a paste of cells into a table too). */
export const isPasteTransaction = (tr: Transaction): boolean => landed.has(tr);

/** Forgets what the paste in progress has counted so far: whoever takes the paste says it instead. */
export function dropPendingReport(view: EditorView): void {
  const flight = flights.get(view);
  if (flight) flight.report = emptyReport();
}

const PLAIN_KEY_MS = 1000;
const NO_WORDS = "There are no words on the clipboard to paste.";

/**
 * ProseMirror pastes words only while it holds Shift for down, and it misses a Shift let go outside the text: this paste
 * decides. A key before it that was Insert would overrule the Shift.
 */
function tellPlain(view: EditorView, plain: boolean) {
  const keys = (view as unknown as { input?: { shiftKey: boolean; lastKeyCode: number | null } }).input;
  if (keys) Object.assign(keys, { shiftKey: plain, lastKeyCode: null });
}

/** A text about thirty lists or tables deep cannot be saved, wherever in it a paste put them: that is said, and true. */
export function tooDeep(tr: Transaction, say: (text: string) => void, where = "a section", done = "pasted"): boolean {
  if (jsonDepthOk(tr.doc.toJSON())) return false;
  say(`Nothing was ${done}: here it would nest lists or tables deeper than ${where} can be saved.`);
  return true;
}

/** Blocks inside each other far enough to be worth the full look: 40 of them come to about 90 of the 123 levels. */
const nestsFar = (node: Node, left = 40): boolean =>
  !left || (!node.isTextblock && node.content.content.some((child) => nestsFar(child, left - 1)));

/** The same for every other edit (Tab in a list, "> ", a drop, a font), cheap enough for each key. A text too deep already can be mended. */
export const editTooDeep = (tr: Transaction, say: (text: string) => void, where?: string): boolean =>
  tr.docChanged && nestsFar(tr.doc) && jsonDepthOk(tr.before.toJSON()) && tooDeep(tr, say, where, "changed");

// A screenshot, or "Copy image", arrives as files with no words beside them.
/** Takes such a paste, or answers false. The pictures are stored first, so they go in a moment later. */
function takePictures(view: EditorView, event: ClipboardEvent, slice: Slice, editor: Editor, ports: () => SectionPorts): boolean {
  const store = getImageInserter();
  const data = event.clipboardData;
  if (!store || !data || isPlainPaste(view) || !isBlank(slice) || data.getData("text/plain").trim()) return false;
  const { files, refused } = pastedImageFiles(data);
  if (!files.length && !refused) return false;
  dropPendingReport(view);
  const section = ports().itemRef.current.id;
  const project = ports().actionCtxRef.current.project?.id;
  // Cmd+Z while a file is being stored: putting the picture in then would throw away what was just taken back.
  const takenBack = () => (project ? timelineOf(project).undone.map((item) => item.id) : []);
  const before = takenBack();
  void insertPastedImages({
    editor,
    files,
    refused,
    store,
    // The same page of the same project: its view still shown, its section and the project's way of storing unchanged.
    // And not held for an update or a close: the project would refuse the change, and the screen would keep it.
    stillThere: () =>
      !editsHeld() && !view.isDestroyed && view.dom.isConnected && ports().itemRef.current.id === section &&
      getImageInserter() === store && takenBack().every((id) => before.includes(id)),
    onInsert: (tr) => landed.add(tr),
  }).then((notice) => {
    if (notice) ports().actionCtxRef.current.notify?.(notice);
  });
  return true;
}

export const part: LivePart = {
  build: (ports) =>
    Extension.create({
      name: "sectionPaste",
      // Before the editor's own paste handlers; link paste is at 1000.
      priority: 1100,
      addProseMirrorPlugins() {
        const { editor } = this;
        let flight: Flight | null = null;
        let plainKeyAt = -Infinity;
        const say = (text: string) => ports().actionCtxRef.current.notify?.(text);

        return [new Plugin({
          // The last moment before the history takes the paste in: it starts an undo step of its own.
          filterTransaction(tr) {
            if (!flight || flight.claimed || !tr.docChanged) return !editTooDeep(tr, say);
            if (tooDeep(tr, say)) {
              // Nothing came in, so there is nothing else to say about it.
              flight.notes = [];
              flight.report = emptyReport();
              return false;
            }
            flight.claimed = true;
            landed.add(tr);
            const here = flight.notes.length ? markerIdsIn(tr.doc.toJSON()) : null;
            const notes = flight.notes.filter((note) => here?.has(note.id));
            const entry = ports().itemRef.current;
            if (notes.length && entry) rideWith(tr, notesRider(entry.id, notes));
            else closeHistory(tr);
            return true;
          },
          props: {
            clipboardSerializer: copySerializer(editor.schema, () => ports().actionCtxRef.current.project),
            handleDOMEvents: {
              keydown(_, event) {
                // Unless the writer gave that key to another command: nothing is pasted by it, and the next paste comes whole.
                if (event.shiftKey && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "v" &&
                    (resolveChord(event, getShortcutOverrides()) ?? "pasteWithoutFormatting") === "pasteWithoutFormatting") plainKeyAt = Date.now();
                return false;
              },
              paste(view, event) {
                // The key counts for one paste only, as the menu's plain-paste flag does.
                const plain = plainPasteArmed() || Date.now() - plainKeyAt < PLAIN_KEY_MS;
                plainKeyAt = -Infinity;
                const own: Flight = { plain, notes: [], report: emptyReport(), claimed: false };
                flight = own;
                flights.set(view, own);
                setPasteReporter((report) => { own.report = mergeReports(own.report, report); });
                queueMicrotask(() => {
                  const here = own.notes.length ? markerIdsIn(view.state.doc.toJSON()) : null;
                  own.report.footnotes += own.notes.filter((note) => !here?.has(note.id)).length;
                  const notice = pasteNotice(own.report, own.claimed);
                  if (notice) say(notice);
                  if (flight !== own) return;
                  flight = null;
                  flights.delete(view);
                  setPasteReporter(null);
                });
                tellPlain(view, plain);
                // ProseMirror does both pastes, so that Tiptap's paste rules hear of each and leave our own words alone.
                if (!plain || ["text/plain", "text/uri-list"].some((type) => event.clipboardData?.getData(type))) return false;
                event.preventDefault();
                say(NO_WORDS);
                return true;
              },
            },
            transformPastedHTML(html) {
              const project = ports().actionCtxRef.current.project;
              if (project) html = withoutOthersNotes(html, project);
              if (!flight || flight.plain || !needsNormalising(html)) return html;
              try {
                const ready = normalisePastedHtml(html);
                flight.notes = ready.notes;
                flight.report = mergeReports(flight.report, ready.report);
                return ready.html;
              } catch (error) {
                console.error("Pasted html not read", error);
                return html;
              }
            },
            // A drop too, but for words dragged inside this editor: they move as they are.
            transformPasted(slice, view) {
              const project = ports().actionCtxRef.current.project;
              if (!project || (!flight && view.dragging)) return slice;
              const kept = withoutLostMarks(slice, project.research, flight?.notes);
              const report = { ...emptyReport(), footnotes: kept.lost };
              if (flight) flight.report = mergeReports(flight.report, report);
              else if (kept.lost) say(pasteNotice(report)!);
              return kept.slice;
            },
            handlePaste(view, event, slice) {
              if (!flight) return false;
              if (takePictures(view, event, slice, editor, ports)) return true;
              // Nothing of it can stand in the text (empty lines where pictures were, too): the selected words stay.
              if (!slice.size || (flight.report.pictures && isBlank(slice))) {
                if (flight.plain) say(NO_WORDS);
                return flight.plain || !!event.clipboardData?.getData("text/html");
              }
              // Link paste, next in line, would make the selected words a link when all the text here is an address, and lose
              // the note. Everyone else has their turn, and then it lands as ProseMirror lands it.
              if (!flight.notes.length || view.state.selection.empty) return false;
              const others = view.state.plugins.filter((other) => other !== this && !(other as unknown as { key: string }).key.startsWith("handlePasteLink"));
              if (others.some((other) => other.props.handlePaste?.call(other, view, event, slice))) return true;
              const single = !slice.openStart && !slice.openEnd && slice.content.childCount === 1 ? slice.content.firstChild : null;
              const tr = single ? view.state.tr.replaceSelectionWith(single, false) : view.state.tr.replaceSelection(slice);
              view.dispatch(tr.scrollIntoView().setMeta("paste", true).setMeta("uiEvent", "paste"));
              return true;
            },
          },
        })];
      },
    }),
};

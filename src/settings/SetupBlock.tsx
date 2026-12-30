import { saveJson } from "../native/saveFile";
import { FilePicker } from "../components/controls/FilePicker";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useOptionalAppContext } from "../actions/context";
import { Dropdown } from "../components/Dropdown";
import { setInterfaceFont } from "../fonts/registry";
import { readTemplates, writeTemplates, TEMPLATES_CHANGED_EVENT } from "../app/sessionState";
import { whyOf } from "../save-queue";
import { BUILT_IN_LOOKS } from "../looks/builtin";
import { applyLook, customLooks, deleteCustomLook, resolveLook, saveCustomLook } from "../looks/looks";
import { exportLookFile, loadLookFile } from "../looks/lookFile";
import { MAX_FILE_BYTES } from "../templates/templateFile";
import type { WritingTemplate } from "../templates";
import { appearance } from "./defs/appearance";
import { applyAppearanceExtras } from "./defs/appearance-extra";
import { interfaceFont } from "./defs/general";
import { lookId } from "./defs/look";
import { documentSettings, pageLayout } from "./defs/page";
import { scrollThroughSections } from "./defs/scrollThroughSections";
import { SETUP_LABELS as L, newProjectDefaults, saveProjectAsDefaults } from "./defs/defaults";
import { MAX_SETUP_BYTES, exportSetup, loadSetup, templatesLeftOut } from "./setupFile";
import { readSetting, useSetting, writeSetting } from "./store";

const UNREADABLE = "Nothing was changed. That file could not be read.";

/** A button that opens a file chooser; the chosen file's text goes to `onText`, or `onRefused` says why it was not read. */
function LoadButton({ label, accept, max = MAX_FILE_BYTES, fileLabel, onText, onRefused }: { label: string; accept: string; max?: number; fileLabel: string; onText: (text: string) => void; onRefused: (text: string) => void }) {
  return (
    <FilePicker
      label={fileLabel}
      accept={accept}
      onFiles={([file]) => {
        if (file!.size > max) return onRefused(`Nothing was changed. The file is over ${max / 1_000_000} MB.`);
        file!.text().then(onText, () => onRefused(UNREADABLE));
      }}
    >
      {(open) => <button type="button" className="settings-text-action" onClick={open}>{label}</button>}
    </FilePicker>
  );
}

function Status({ note }: { note: { text: string; error: boolean } | null }) {
  return note ? <p className="settings-status" role="status" data-error={note.error || undefined}>{note.text}</p> : null;
}
type Note = { text: string; error: boolean } | null;
const failed = (error: unknown): Note => ({ text: whyOf("That did not work", error), error: true });

/** Run a load; any throw leaves everything as it was and says so. */
function guarded(setNote: (n: Note) => void, run: () => void) {
  try { run(); } catch { setNote({ text: UNREADABLE, error: true }); }
}

/** Paint the chosen look again by hand: the watcher only repaints when the look's id changes. */
function repaintLook() {
  applyLook(document.documentElement, resolveLook(readSetting(lookId)), readSetting(appearance).theme);
  // A setup file that names no setting tells the settings listeners nothing: put the chosen colours and sizes back on here.
  applyAppearanceExtras(document.documentElement);
}

export function SetupBlock() {
  const [note, setNote] = useState<Note>(null);
  // Settings is always a dialog: the block keeps its own note and Undo.
  const [undo, setUndo] = useState<(() => void) | null>(null);
  const refused = (text: string) => { setUndo(null); setNote({ text, error: true }); };
  const save = () => {
    const left = templatesLeftOut();
    return saveJson("Writing Software Setup.pwsetup", exportSetup())
      .then((done) => setNote(done ? { text: `Settings copied.${left.length ? ` Not included, as this version cannot read them: ${left.join(", ")}.` : ""}`, error: false } : null))
      .catch((e) => setNote(failed(e)));
  };
  const refresh = () => {
    setInterfaceFont(readSetting(interfaceFont));
    repaintLook();
  };
  const load = (text: string) =>
    guarded(setNote, () => {
      const result = loadSetup(text);
      if (!result.ok) return refused(`Nothing was changed. ${result.reason}`);
      refresh();
      const run = () => {
        setUndo(null);
        const back = result.undo();
        if (back.ok) refresh();
        setNote({ text: back.ok ? "Settings put back as they were." : back.reason, error: !back.ok });
      };
      setUndo(() => run);
      setNote({ text: "Settings brought in.", error: false });
    });
  return (
    <div className="stack gap-3 settings-block">
      <div className="cluster row gap-3 settings-actions">
        <button type="button" className="settings-text-action" onClick={() => void save()}>{L.saveSetup}</button>
        <LoadButton label={L.loadSetup} accept=".pwsetup,application/json" max={MAX_SETUP_BYTES} fileLabel={L.setupFileChooser} onText={load} onRefused={refused} />
        {undo && <button type="button" className="settings-text-action" onClick={undo}>{L.undoSetup}</button>}
      </div>
      <Status note={note} />
    </div>
  );
}

export function NewProjectBlock() {
  // As "Back up now": with no project open there are no settings to take.
  const project = useOptionalAppContext()?.project ?? null;
  const [defaults] = useSetting(newProjectDefaults);
  const [note, setNote] = useState<Note>(null);
  const empty = Object.keys(defaults).length === 0;
  const useThis = () => {
    const saved = saveProjectAsDefaults(readSetting(documentSettings), readSetting(pageLayout), readSetting(scrollThroughSections));
    setNote(saved.ok ? { text: "Blank projects will start with this page and export setup.", error: false } : { text: saved.reason, error: true });
  };
  return (
    <div className="stack gap-3 settings-block">
      <div className="cluster row gap-3 settings-actions">
        <button type="button" className="settings-text-action" disabled={!project} onClick={useThis}>{L.useThisProject}</button>
        <button type="button" className="settings-text-action" disabled={empty} onClick={() => { writeSetting(newProjectDefaults, {}); setNote({ text: "Blank projects start with the standard setup.", error: false }); }}>{L.clearDefaults}</button>
      </div>
      <Status note={note} />
    </div>
  );
}

export function LookFileButtons() {
  const [id] = useSetting(lookId);
  const [note, setNote] = useState<Note>(null);
  const [undo, setUndo] = useState<(() => void) | null>(null);
  const save = () => {
    const look = resolveLook(id);
    return saveJson(`${look.name}.pwlook`, exportLookFile(look))
      .then((done) => setNote(done ? { text: `Saved the ${look.name} look.`, error: false } : null))
      .catch((e) => setNote(failed(e)));
  };
  const load = (text: string) =>
    guarded(setNote, () => {
      const result = loadLookFile(text);
      if (!result.ok) return setNote({ text: `Nothing was changed. ${result.reason}`, error: true });
      writeSetting(lookId, result.look.id);
      repaintLook();
      setNote({ text: `Loaded the ${result.look.name} look and switched to it.`, error: false });
    });
  const isCustom = customLooks().some((l) => l.id === id);
  const remove = () => {
    const look = resolveLook(id);
    if (look.id !== id || BUILT_IN_LOOKS.some((l) => l.id === id)) return;
    writeSetting(lookId, BUILT_IN_LOOKS[0].id);
    deleteCustomLook(id);
    repaintLook();
    const run = () => {
      setUndo(null);
      saveCustomLook(look);
      writeSetting(lookId, look.id);
      repaintLook();
      setNote({ text: L.lookPutBack(look.name), error: false });
    };
    setUndo(() => run);
    setNote({ text: L.lookDeleted(look.name), error: false });
  };
  return (
    <div className="stack gap-3 settings-block">
      <div className="cluster row gap-3">
        <button type="button" className="settings-text-action" onClick={() => void save()}>{L.saveLook}</button>
        {isCustom && <button type="button" className="text-danger" onClick={remove}>{L.deleteLook}</button>}
        {undo && <button type="button" className="settings-text-action" onClick={undo}>{L.undoSetup}</button>}
        <LoadButton label={L.loadLook} accept=".pwlook,application/json" fileLabel={L.lookFileChooser} onText={load} onRefused={(text) => setNote({ text, error: true })} />
      </div>
      <Status note={note} />
    </div>
  );
}

/** What the My templates row asks of the page around it: `onAdd` is left out when no project is open. */
export const TemplateActions = createContext<{ onAdd?: () => void; onDelete: (id: string) => void }>({ onDelete: () => {} });

/** Makes a template of the open project; with templates of one's own, their list and what can be done to the chosen one. */
export function TemplatesBlock() {
  const { onAdd, onDelete } = useContext(TemplateActions);
  const own = readTemplates<WritingTemplate>();
  const [chosen, setChosen] = useState("");
  const [note, setNote] = useState<Note>(null);
  const [undo, setUndo] = useState<(() => void) | null>(null);
  const template = own.find((t) => t.id === chosen) ?? own[0];
  // One that was just added (from this project, by Undo) is the one shown.
  const count = useRef(own.length);
  useEffect(() => {
    if (own.length > count.current) setChosen(own.at(-1)!.id);
    count.current = own.length;
  }, [own.length]);
  const remove = () => {
    onDelete(template.id);
    setNote({ text: `Deleted the ${template.name} template.`, error: false });
    setUndo(() => () => {
      writeTemplates([...readTemplates<WritingTemplate>(), template]);
      window.dispatchEvent(new Event(TEMPLATES_CHANGED_EVENT));
      setUndo(null);
      setNote({ text: `Put back the ${template.name} template.`, error: false });
    });
  };
  return (
    <div className="stack gap-1 settings-block">
      <div className="cluster row gap-3 settings-actions">
        <button type="button" className="settings-text-action" disabled={!onAdd} onClick={onAdd}>{L.addTemplate}</button>
        {undo && <button type="button" className="settings-text-action" onClick={undo}>{L.undoSetup}</button>}
      </div>
      {template && (
        <div className="row gap-3">
          <Dropdown label={L.template} value={template.id} options={own.map((t) => ({ value: t.id, label: t.name }))} onChange={setChosen} />
          <button type="button" className="text-danger" aria-label={`${L.deleteTemplate} template`} onClick={remove}>{L.deleteTemplate}</button>
        </div>
      )}
      <Status note={note} />
    </div>
  );
}

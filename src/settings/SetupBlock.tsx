import { useRef, useState } from "react";
import { Dropdown } from "../components/Dropdown";
import { setInterfaceFont } from "../fonts/registry";
import { readTemplates } from "../app/sessionState";
import { BUILT_IN_LOOKS, applyLook, customLooks, deleteCustomLook, resolveLook, saveCustomLook } from "../looks/looks";
import { exportLookFile, loadLookFile } from "../looks/lookFile";
import { MAX_FILE_BYTES, exportTemplateFile, readTemplateFile } from "../templates/templateFile";
import { writingTemplates, type WritingTemplate } from "../templates";
import { appearance } from "./defs/appearance";
import { interfaceFont } from "./defs/general";
import { lookId } from "./defs/look";
import { documentSettings, pageLayout } from "./defs/page";
import { SETUP_LABELS as L, newProjectDefaults, saveProjectAsDefaults } from "./defs/defaults";
import { announce, exportSetup, loadSetup } from "./setupFile";
import { readSetting, useSetting, writeSetting } from "./store";

const TOO_LARGE = "Nothing was changed. The file is over 1 MB.";
const UNREADABLE = "Nothing was changed. That file could not be read.";

/** Hand a file to the person: the Mac's save dialog in the app, a download in the browser. */
async function saveFile(filename: string, data: string): Promise<boolean> {
  if ("__TAURI_INTERNALS__" in window) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const { invoke } = await import("@tauri-apps/api/core");
    const path = await save({ defaultPath: filename });
    if (!path) return false;
    await invoke("export_file", { path, data });
    return true;
  }
  const url = URL.createObjectURL(new Blob([data], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

/** A button that opens a file chooser; the chosen file's text goes to `onText`, or `onRefused` says why it was not read. */
function LoadButton({ label, accept, fileLabel, onText, onRefused }: { label: string; accept: string; fileLabel: string; onText: (text: string) => void; onRefused: (text: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className="settings-button" onClick={() => input.current?.click()}>{label}</button>
      <input
        ref={input}
        hidden
        type="file"
        accept={accept}
        aria-label={fileLabel}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.currentTarget.value = "";
          if (!file) return;
          if (file.size > MAX_FILE_BYTES) return onRefused(TOO_LARGE);
          file.text().then(onText, () => onRefused(UNREADABLE));
        }}
      />
    </>
  );
}

function Status({ note }: { note: { text: string; error: boolean } | null }) {
  return note ? <p className="settings-status" role="status" data-error={note.error || undefined}>{note.text}</p> : null;
}
type Note = { text: string; error: boolean } | null;
const failed = (error: unknown): Note => ({ text: error instanceof Error ? error.message : "That did not work.", error: true });

/** Run a load; any throw leaves everything as it was and says so. */
function guarded(setNote: (n: Note) => void, run: () => void) {
  try { run(); } catch { setNote({ text: UNREADABLE, error: true }); }
}

/** Announce, unless the block sits in a modal (the Projects-page Settings dialog): the app's notice would open behind its backdrop, so the block keeps its own note and Undo. */
function tell(root: HTMLElement | null, notice: Parameters<typeof announce>[1]): boolean {
  return !root?.closest('[role="dialog"]') && announce(window, notice);
}

/** Paint the chosen look again by hand: the watcher only repaints when the look's id changes. */
function repaintLook() {
  applyLook(document.documentElement, resolveLook(readSetting(lookId)), readSetting(appearance).theme);
}

export function SetupBlock() {
  const root = useRef<HTMLDivElement>(null);
  const [note, setNote] = useState<Note>(null);
  // The Undo shown inside the block only when the app did not take the notice (nothing handled the event).
  const [undo, setUndo] = useState<(() => void) | null>(null);
  const refused = (text: string) => { setUndo(null); setNote({ text, error: true }); };
  const save = () =>
    saveFile("Personal Word Setup.pwsetup", exportSetup())
      .then((done) => setNote(done ? { text: "Setup saved.", error: false } : null))
      .catch((e) => setNote(failed(e)));
  const refresh = () => {
    setInterfaceFont(readSetting(interfaceFont));
    repaintLook();
  };
  const load = (text: string) =>
    guarded(setNote, () => {
      const result = loadSetup(text);
      if (!result.ok) return refused(`Nothing was changed. ${result.reason}`);
      refresh();
      let used = false;
      const run = () => {
        if (used) return;
        used = true;
        setUndo(null);
        const back = result.undo();
        if (back.ok) refresh();
        const text = back.ok ? "Setup put back as it was." : back.reason;
        // The block may be gone (another Settings tab) when the app's notice runs this: tell the app first.
        if (!tell(root.current, { text })) setNote({ text, error: !back.ok });
        else setNote(null);
      };
      const shown = tell(root.current, { text: "Setup loaded.", action: { label: L.undoSetup, run } });
      setUndo(shown ? null : () => run);
      setNote(shown ? null : { text: "Setup loaded.", error: false });
    });
  return (
    <div ref={root} className="stack gap-3 settings-block">
      <div className="cluster gap-3 settings-actions">
        <button type="button" className="settings-button" onClick={() => void save()}>{L.saveSetup}</button>
        <LoadButton label={L.loadSetup} accept=".pwsetup,application/json" fileLabel={L.setupFileChooser} onText={load} onRefused={refused} />
        {undo && <button type="button" className="settings-button" onClick={undo}>{L.undoSetup}</button>}
      </div>
      <Status note={note} />
    </div>
  );
}

export function NewProjectBlock() {
  const [defaults] = useSetting(newProjectDefaults);
  const [note, setNote] = useState<Note>(null);
  const empty = Object.keys(defaults).length === 0;
  const useThis = () => {
    const saved = saveProjectAsDefaults(readSetting(documentSettings), readSetting(pageLayout));
    setNote(saved.ok ? { text: "New projects will start with this page and export setup.", error: false } : { text: saved.reason, error: true });
  };
  return (
    <div className="stack gap-3 settings-block">
      <div className="stack gap-2 settings-buttons">
        <button type="button" className="settings-button" onClick={useThis}>{L.useThisProject}</button>
        <button type="button" className="settings-button" disabled={empty} onClick={() => { writeSetting(newProjectDefaults, {}); setNote({ text: "New projects start as before.", error: false }); }}>{L.clearDefaults}</button>
      </div>
      <Status note={note} />
    </div>
  );
}

export function LookFileButtons() {
  const root = useRef<HTMLDivElement>(null);
  const [id] = useSetting(lookId);
  const [note, setNote] = useState<Note>(null);
  // The Undo shown here only when the app did not take the notice (nothing handled the event).
  const [undo, setUndo] = useState<(() => void) | null>(null);
  const save = () => {
    const look = resolveLook(id);
    return saveFile(`${look.name}.pwlook`, exportLookFile(look))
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
    let used = false;
    const run = () => {
      if (used) return;
      used = true;
      setUndo(null);
      saveCustomLook(look);
      writeSetting(lookId, look.id);
      repaintLook();
      const text = `Put back the ${look.name} look.`;
      if (!tell(root.current, { text })) setNote({ text, error: false });
      else setNote(null);
    };
    const text = `Deleted the look ${look.name}`;
    const shown = tell(root.current, { text, action: { label: L.undoSetup, run } });
    setUndo(shown ? null : () => run);
    setNote(shown ? null : { text, error: false });
  };
  return (
    <div ref={root} className="stack gap-3 settings-block">
      <div className="cluster gap-3">
        <button type="button" className="settings-button" onClick={() => void save()}>{L.saveLook}</button>
        {isCustom && <button type="button" className="settings-button" onClick={remove}>{L.deleteLook}</button>}
        {undo && <button type="button" className="settings-button" onClick={undo}>{L.undoSetup}</button>}
        <LoadButton label={L.loadLook} accept=".pwlook,application/json" fileLabel={L.lookFileChooser} onText={load} onRefused={(text) => setNote({ text, error: true })} />
      </div>
      <Status note={note} />
    </div>
  );
}

/** App.tsx listens for this event and adds the template to its saved templates (it holds that list). */
export const ADD_TEMPLATE_EVENT = "personal-word:add-template";

export function TemplateFileButtons() {
  const options = [...writingTemplates.filter((t) => !t.hidden), ...readTemplates<WritingTemplate>()];
  const [chosen, setChosen] = useState(options[0]?.id ?? "");
  const [note, setNote] = useState<Note>(null);
  const template = options.find((t) => t.id === chosen) ?? options[0];
  const save = () =>
    saveFile(`${template.name}.pwtemplate`, exportTemplateFile(template))
      .then((done) => setNote(done ? { text: `Saved the ${template.name} template.`, error: false } : null))
      .catch((e) => setNote(failed(e)));
  const load = (text: string) =>
    guarded(setNote, () => {
      const result = readTemplateFile(text);
      if (!result.ok) return setNote({ text: `Nothing was changed. ${result.reason}`, error: true });
      const event = new CustomEvent(ADD_TEMPLATE_EVENT, { detail: result.template, cancelable: true });
      window.dispatchEvent(event);
      setNote(event.defaultPrevented
        ? { text: `Loaded the ${result.template.name} template.`, error: false }
        : { text: "Nothing was changed. This screen cannot add templates.", error: true });
    });
  return (
    <div className="stack gap-3 settings-block">
      <div className="stack gap-2 settings-buttons">
        <Dropdown label={L.templateToSave} value={template.id} options={options.map((t) => ({ value: t.id, label: t.name }))} onChange={setChosen} />
        <button type="button" className="settings-button" onClick={() => void save()}>{L.saveTemplate}</button>
        <LoadButton label={L.loadTemplate} accept=".pwtemplate,application/json" fileLabel={L.templateFileChooser} onText={load} onRefused={(text) => setNote({ text, error: true })} />
      </div>
      <Status note={note} />
    </div>
  );
}

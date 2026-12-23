import { useRef, useState } from "react";
import { ModalFrame } from "../app/ProjectDialogs";
import { DEFAULT_FONT, setInterfaceFont } from "../fonts/registry";
import type { ShortcutOverrides } from "../shortcuts/store";
import { defaultSidebarPreferences, readSidebarPreferences, writeSidebarPreferences } from "../sidebarPreferences";
import { RESET_LABELS } from "./defs/defaults";
import { allSettings, readSetting, resetSetting, writeSetting } from "./store";
import { drawsRow } from "./SettingRow";
import { EVERYTHING_KEEPS, NOT_ROWS, RESET_ALL_KEEPS } from "./pageConfig";

/** Sent after the sidebar's stored width and pin change, so an open sidebar reads them again. */
const SIDEBAR_PREFS_EVENT = "personal-word:sidebar-prefs-changed";

/** The Reset state of the Settings page: the two reset actions, the confirm question and the Undo line. */
export function useReset({ shortcuts, onShortcuts }: { shortcuts: ShortcutOverrides; onShortcuts: (next: ShortcutOverrides) => void }) {
  const [resetNote, setResetNote] = useState("");
  const [askReset, setAskReset] = useState(false);
  const undo = useRef<(() => void) | null>(null);

  const resetAll = () => {
    // Only what Settings shows goes back to its default (not the hidden values, not file-button rows). Custom looks
    // and the saved new-project defaults are saved things, not rows' values: they stay.
    const defs = allSettings().filter(
      (def) => def.reach === "app" && !RESET_ALL_KEEPS.has(def.id) && !NOT_ROWS.has(def.id) && !def.buttonsOnly && drawsRow(def),
    );
    const before = defs.map((def) => [def, readSetting(def)] as const);
    const font = document.documentElement.style.getPropertyValue("--ui-font");
    for (const def of defs) resetSetting(def);
    setInterfaceFont(DEFAULT_FONT);
    undo.current = () => {
      for (const [def, value] of before) {
        if (value === null) resetSetting(def);
        else writeSetting(def, value);
      }
      if (font) setInterfaceFont(font);
      setResetNote("");
    };
    setResetNote(RESET_LABELS.allDone);
  };

  // Everything the app keeps as a setting (hidden values too) goes back, with the shortcuts; the look the person
  // made, and the writing, projects and templates, are not settings and stay. Undo brings all of it back.
  const resetEverything = () => {
    setAskReset(false);
    const defs = allSettings().filter((def) => def.reach === "app" && !EVERYTHING_KEEPS.has(def.id));
    const before = defs.map((def) => [def, readSetting(def)] as const);
    const font = document.documentElement.style.getPropertyValue("--ui-font");
    const priorShortcuts = shortcuts;
    // The sidebar's width and pin sit in the sidebar's own stored object (not a setting); the open sidebar is told.
    const priorSidebar = readSidebarPreferences(localStorage);
    for (const def of defs) resetSetting(def);
    setInterfaceFont(DEFAULT_FONT);
    onShortcuts({});
    const setSidebar = (width: number, pinned: boolean) => {
      writeSidebarPreferences(localStorage, { width, pinned });
      window.dispatchEvent(new Event(SIDEBAR_PREFS_EVENT));
    };
    setSidebar(defaultSidebarPreferences.width, defaultSidebarPreferences.pinned);
    undo.current = () => {
      for (const [def, value] of before) {
        if (value === null) resetSetting(def);
        else writeSetting(def, value);
      }
      if (font) setInterfaceFont(font);
      onShortcuts(priorShortcuts);
      setSidebar(priorSidebar.width, priorSidebar.pinned);
      setResetNote("");
    };
    setResetNote(RESET_LABELS.done);
  };

  return { askReset, setAskReset, resetNote, undo, resetAll, resetEverything };
}

export type ResetState = ReturnType<typeof useReset>;

/** The Reset section of General: the two reset buttons and the Undo line after one of them. */
export function ResetBlock({ reset }: { reset: ResetState }) {
  return (
    <section className="settings-section stack gap-4">
      <h2>Reset</h2>
      <div className="settings-field row gap-3">
        <span className="settings-label" aria-hidden="true" />
        <div className="settings-actions cluster gap-2">
          <button type="button" className="settings-button" onClick={reset.resetAll}>{RESET_LABELS.all}</button>
          <button type="button" className="settings-button" onClick={() => reset.setAskReset(true)}>{RESET_LABELS.everything}</button>
        </div>
      </div>
      {reset.resetNote && (
        <p className="settings-status cluster gap-2" role="status">
          {reset.resetNote}
          <button type="button" className="settings-text-action" onClick={() => reset.undo.current?.()}>Undo</button>
        </p>
      )}
    </section>
  );
}

/** The question before "Reset everything". */
export function ResetConfirm({ reset }: { reset: ResetState }) {
  return (
    <ModalFrame title={RESET_LABELS.title} onCancel={() => reset.setAskReset(false)}>
      <p className="dialog-body">{RESET_LABELS.body}</p>
      <div className="dialog-actions cluster gap-4">
        <button type="button" onClick={() => reset.setAskReset(false)}>{RESET_LABELS.cancel}</button>
        <button type="button" className="primary destructive" onClick={reset.resetEverything}>{RESET_LABELS.confirm}</button>
      </div>
    </ModalFrame>
  );
}

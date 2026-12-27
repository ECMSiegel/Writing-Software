import { saveJson } from "../native/saveFile";
import { FilePicker } from "../components/controls/FilePicker";
import { composingKey } from "../components/boxKeys";
import "./shortcuts-settings.css";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { isModifierOnly, formatChord, parseChord, sameChord } from "../shortcuts/chords";
import { isMacPlatform } from "../shortcuts/platform";
import {
  BROWSER_RESERVED,
  chordFor,
  listedShortcutActions,
  shortcutActions,
  updateShortcutSet,
  type ActionId,
  type ShortcutOverrides,
} from "../shortcuts/store";
import { matchTier } from "../search/match";
import { wordsFor } from "../search/words";
import { exportKeySet, importKeySet } from "../actions/keyset";
import { whyOf } from "../save-queue";

const OPEN_GROUPS_KEY = "personal-word.shortcuts.openGroups";
const readOpenGroups = (): string[] => {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(OPEN_GROUPS_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((g): g is string => typeof g === "string") : [];
  } catch {
    return [];
  }
};

type Props = {
  overrides: ShortcutOverrides;
  onChange: (next: ShortcutOverrides) => void;
};

const refusalText = (refusals: string[]) =>
  refusals
    .map((refusal) => {
      const split = refusal.indexOf(": ");
      if (split < 0) return refusal;
      const id = refusal.slice(0, split);
      const action = shortcutActions().find((candidate) => candidate.id === id);
      return action ? `${action.label}: ${refusal.slice(split + 2)}` : refusal;
    })
    .join(" ");

export function ShortcutsSettings({ overrides, onChange }: Props) {
  const [recording, setRecording] = useState<ActionId | null>(null);
  const [note, setNote] = useState<{ text: string; error: boolean; row: ActionId | null }>({ text: "", error: false, row: null });
  /** The one message. `row` shows it at that action's row; with nothing given it is cleared. */
  const say = (text = "", error = false, row: ActionId | null = null) => setNote({ text, error, row });
  const [query, setQuery] = useState("");
  const listRef = useRef<HTMLElement>(null);
  const [openGroups, setOpenGroups] = useState<string[]>(readOpenGroups);
  const searching = query.trim() !== "";
  const toggleGroup = (group: string) => {
    // A filtered list shows every group open: a press would only change what is kept for later.
    if (searching) return;
    const next = openGroups.includes(group)
      ? openGroups.filter((g) => g !== group)
      : [...openGroups, group];
    setOpenGroups(next);
    try {
      localStorage.setItem(OPEN_GROUPS_KEY, JSON.stringify(next));
    } catch {
      // Storage can be unavailable; the groups still fold for this session.
    }
  };

  // Recording, and a refusal at a row, bring that row (with its message) into view and keep focus on its button.
  useEffect(() => {
    const id = note.row ?? recording;
    if (!id) return;
    const row = listRef.current?.querySelector<HTMLElement>(`li[data-shortcut="${id}"]`);
    row?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: "nearest" });
  }, [recording, note.row, note.text]);

  useEffect(() => {
    if (!recording) return;
    const onKey = (event: KeyboardEvent) => {
      if (isModifierOnly(event)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") {
        setRecording(null);
        say();
        return;
      }
      const chord = parseChord(event);
      const result = updateShortcutSet(
        { type: "change", id: recording, chord },
        overrides,
        onChange,
      );
      if (result.refused.length) {
        say(refusalText(result.refused), true, recording);
        return;
      }
      setRecording(null);
      // Saved all the same: this browser let the key through, but another may keep it, and the row says so.
      const lost = !isMacPlatform() && BROWSER_RESERVED.some((r) => sameChord(r, chord));
      say(lost ? `Some browsers keep ${formatChord(chord)} for themselves, so it may not work everywhere.` : "", lost, lost ? recording : null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [recording, overrides, onChange]);

  const reset = (id: ActionId) => {
    const result = updateShortcutSet(
      { type: "reset", id },
      overrides,
      onChange,
    );
    if (result.refused.length) say(refusalText(result.refused), true, id);
    else say();
  };

  const actions = listedShortcutActions().filter((action) =>
    matchTier(query, [action.group, action.label, ...(action.words ?? []), ...wordsFor(action.id)]),
  );
  const groups = [...new Set(actions.map((action) => action.group))];
  const saveKeys = async () => {
    try {
      if (await saveJson("Writing Software Key Set.pwkeys", exportKeySet())) say("Key set saved.");
    } catch (error) {
      say(whyOf("Could not save the key set", error), true);
    }
  };
  const loadKeys = async (file: File) => {
    const result = await file.text().then(importKeySet, () => ({ applied: 0, refused: ["Nothing was changed. That file could not be read."] }));
    say(
      result.refused.length
        ? result.refused.join(" ")
        : `Loaded ${result.applied} shortcut${result.applied === 1 ? "" : "s"}.`,
      result.refused.length > 0,
    );
  };

  return (
    <section className="shortcuts-settings stack gap-4" aria-label="Shortcuts" ref={listRef}>
      <div className="stack gap-3">
        <label className="settings-field row gap-3">
          <span className="settings-label">Filter shortcuts</span>
          <input
            type="search"
            className="settings-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              // As in Search settings: with words typed, Escape only empties the box.
              if (composingKey(e)) return e.stopPropagation();
              if (e.key !== "Escape" || query === "") return;
              e.preventDefault();
              e.stopPropagation();
              setQuery("");
            }}
          />
        </label>
        <div className="settings-field row gap-3">
          <span className="settings-label" aria-hidden="true" />
          <button type="button" className="settings-text-action" onClick={() => void saveKeys()}>
            Save key set...
          </button>
          <FilePicker label="Choose key set file" accept=".pwkeys,application/json" onFiles={([file]) => void loadKeys(file!)}>
            {(open) => (
              <button type="button" className="settings-text-action" onClick={open}>
                Load key set...
              </button>
            )}
          </FilePicker>
        </div>
      </div>
      <p role="status" className={note.text && !note.row ? (note.error ? "shortcut-error" : "") : "visually-hidden"}>
        {note.text}
      </p>
      {groups.map((group) => (
        <section className="shortcut-group stack gap-2" key={group} aria-label={group}>
          <h3>
            <button
              type="button"
              className="text-button"
              aria-expanded={searching || openGroups.includes(group)}
              onClick={() => toggleGroup(group)}
            >
              {group}
              {searching || openGroups.includes(group) ? (
                <ChevronDown size={14} aria-hidden="true" />
              ) : (
                <ChevronRight size={14} aria-hidden="true" />
              )}
            </button>
          </h3>
          {searching || openGroups.includes(group) ? (
          <ul>
            {actions
              .filter((action) => action.group === group)
              .map((action) => (
                <li key={action.id} data-shortcut={action.id} data-recording={recording === action.id ? "" : undefined}>
                  <span>{action.label}</span>
                  <kbd className="shortcut-chord">
                    {recording === action.id
                      ? "Press keys…"
                      : (() => {
                          const chord = chordFor(action.id, overrides);
                          return chord ? formatChord(chord) : "None";
                        })()}
                  </kbd>
                  {action.fixedChord ? (
                    <span className="shortcut-fixed">Not editable</span>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="settings-button"
                        aria-pressed={recording === action.id}
                        onClick={() => {
                          say();
                          setRecording(
                            recording === action.id ? null : action.id,
                          );
                        }}
                      >
                        {recording === action.id ? "Cancel" : "Change"}
                      </button>
                      <button
                        type="button"
                        className="settings-text-action"
                        disabled={!overrides[action.id]}
                        onClick={() => reset(action.id)}
                      >
                        Reset
                      </button>
                    </>
                  )}
                  {note.row === action.id &&
                    note.error &&
                    note.text && (
                      <span className="shortcut-clash" role="alert">
                        {note.text}
                      </span>
                    )}
                </li>
              ))}
          </ul>
          ) : null}
        </section>
      ))}
      <div className="settings-field row gap-3">
        <span className="settings-label" aria-hidden="true" />
        <button
          type="button"
          className="settings-button"
          disabled={Object.keys(overrides).length === 0}
          onClick={() => {
            setRecording(null);
            say();
            updateShortcutSet({ type: "reset-all" }, overrides, onChange);
          }}
        >
          Reset all
        </button>
      </div>
    </section>
  );
}

import "./shortcuts-settings.css";
import { useEffect, useRef, useState } from "react";
import { isModifierOnly, formatChord, parseChord } from "../shortcuts/chords";
import {
  chordFor,
  shortcutActions,
  updateShortcutSet,
  type ActionId,
  type ShortcutOverrides,
} from "../shortcuts/store";
import { exportKeySet, importKeySet } from "../actions/keyset";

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
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(false);
  const [messageAction, setMessageAction] = useState<ActionId | null>(null);
  const [query, setQuery] = useState("");
  const keyFile = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!recording) return;
    const onKey = (event: KeyboardEvent) => {
      if (isModifierOnly(event)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") {
        setRecording(null);
        setMessage("");
        setMessageIsError(false);
        setMessageAction(null);
        return;
      }
      const chord = parseChord(event);
      const result = updateShortcutSet(
        { type: "change", id: recording, chord },
        overrides,
        onChange,
      );
      if (result.refused.length) {
        setMessage(refusalText(result.refused));
        setMessageIsError(true);
        setMessageAction(recording);
        return;
      }
      setRecording(null);
      setMessage("");
      setMessageIsError(false);
      setMessageAction(null);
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
    if (result.refused.length) {
      setMessage(refusalText(result.refused));
      setMessageIsError(true);
      setMessageAction(id);
      return;
    }
    setMessage("");
    setMessageIsError(false);
    setMessageAction(null);
  };

  const actions = shortcutActions().filter((action) =>
    `${action.group} ${action.label}`
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const groups = [...new Set(actions.map((action) => action.group))];
  const saveKeys = async () => {
    const filename = "Personal Word Key Set.pwkeys";
    const data = exportKeySet();
    try {
      if ("__TAURI_INTERNALS__" in window) {
        const { save } = await import("@tauri-apps/plugin-dialog");
        const { invoke } = await import("@tauri-apps/api/core");
        const path = await save({ defaultPath: filename });
        if (path) {
          await invoke("export_file", { path, data });
          setMessage("Key set saved.");
          setMessageIsError(false);
          setMessageAction(null);
        }
      } else {
        const url = URL.createObjectURL(
          new Blob([data], { type: "application/json" }),
        );
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setMessage("Key set saved.");
        setMessageIsError(false);
        setMessageAction(null);
      }
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not save the key set.",
      );
      setMessageIsError(true);
      setMessageAction(null);
    }
  };
  const loadKeys = async (file?: File) => {
    if (!file) return;
    const result = importKeySet(await file.text());
    setMessage(
      result.refused.length
        ? result.refused.join(" ")
        : `Loaded ${result.applied} shortcut${result.applied === 1 ? "" : "s"}.`,
    );
    setMessageIsError(result.refused.length > 0);
    setMessageAction(null);
  };

  return (
    <section className="shortcuts-settings stack gap-4" aria-label="Shortcuts">
      <h2>Shortcuts</h2>
      <label className="shortcut-filter stack gap-2">
        Filter shortcuts
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <div className="cluster gap-3">
        <button type="button" onClick={() => void saveKeys()}>
          Save key set...
        </button>
        <button type="button" onClick={() => keyFile.current?.click()}>
          Load key set...
        </button>
        <input
          ref={keyFile}
          className="shortcut-file"
          type="file"
          accept=".pwkeys,application/json"
          aria-label="Choose key set file"
          onChange={(e) => {
            void loadKeys(e.target.files?.[0]);
            e.currentTarget.value = "";
          }}
        />
      </div>
      {message ? (
        <p role="status" className={messageIsError ? "shortcut-error" : ""}>
          {message}
        </p>
      ) : null}
      {groups.map((group) => (
        <section className="shortcut-group stack gap-2" key={group} aria-label={group}>
          <h3>{group}</h3>
          <ul>
            {actions
              .filter((action) => action.group === group)
              .map((action) => (
                <li key={action.id} data-shortcut={action.id}>
                  <span>{action.label}</span>
                  <kbd className="shortcut-chord">
                    {recording === action.id
                      ? "Press keys…"
                      : (() => {
                          const chord = chordFor(action.id, overrides);
                          return chord ? formatChord(chord) : "";
                        })()}
                  </kbd>
                  {action.fixedChord ? (
                    <span className="shortcut-fixed">Not editable</span>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setMessage("");
                          setMessageIsError(false);
                          setMessageAction(null);
                          setRecording(
                            recording === action.id ? null : action.id,
                          );
                        }}
                      >
                        {recording === action.id ? "Cancel" : "Change"}
                      </button>
                      <button
                        type="button"
                        disabled={!overrides[action.id]}
                        onClick={() => reset(action.id)}
                      >
                        Reset
                      </button>
                    </>
                  )}
                  {!action.fixedChord &&
                    messageAction === action.id &&
                    messageIsError &&
                    message && (
                      <span className="shortcut-clash" role="alert">
                        {message}
                      </span>
                    )}
                </li>
              ))}
          </ul>
        </section>
      ))}
      <button
        type="button"
        disabled={Object.keys(overrides).length === 0}
        onClick={() => {
          setRecording(null);
          setMessage("");
          setMessageIsError(false);
          setMessageAction(null);
          const result = updateShortcutSet(
            { type: "reset-all" },
            overrides,
            onChange,
          );
          if (result.refused.length) {
            setMessage(result.refused.join(" "));
            setMessageIsError(true);
          }
        }}
      >
        Reset all
      </button>
    </section>
  );
}

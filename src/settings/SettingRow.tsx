import { useState } from "react";
import type { ReactNode } from "react";
import { Dropdown } from "../components/Dropdown";
import { resetSetting, useSetting, type SettingDef } from "./store";

/** Whether a setting draws a row at all: a custom control that renders nothing is declared only. */
export function drawsRow(def: SettingDef<any>): boolean {
  if (def.control.kind !== "custom") return true;
  return def.control.render({ value: def.default, set: () => {} }) != null;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** What a typed number becomes when it is committed: rounded to the step (counted from min), clamped
 *  into range, or null when nothing usable was typed. */
export function commitNumber(text: string, min: number, max: number, step: number): number | null {
  if (text.trim() === "") return null;
  const n = Number(text);
  if (!Number.isFinite(n)) return null;
  const places = (String(step).split(".")[1] ?? "").length;
  const stepped = Number((min + Math.round((n - min) / step) * step).toFixed(places));
  return Math.min(max, Math.max(min, stepped));
}

/** A number box that keeps what is typed while editing; the value is clamped and saved on blur or Enter. */
function NumberField({ label, value, min, max, step, set }: { label: string; value: unknown; min: number; max: number; step: number; set: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const n = commitNumber(draft, min, max, step);
    if (n !== null) set(n);
    setDraft(null);
  };
  return (
    <input
      type="number"
      aria-label={label}
      min={min}
      max={max}
      step={step}
      value={draft ?? (typeof value === "number" && Number.isFinite(value) ? value : "")}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
        else if (e.key === "Escape") setDraft(null);
      }}
    />
  );
}

/** A slider (native range input, so arrows, Home and End work) with its value written beside it. */
function RangeField({ label, value, min, max, step, set }: { label: string; value: unknown; min: number; max: number; step: number; set: (v: number) => void }) {
  const places = (String(step).split(".")[1] ?? "").length;
  const current = typeof value === "number" && Number.isFinite(value) ? value : min;
  return (
    <>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={current}
        onChange={(e) => set(Number(Number(e.target.value).toFixed(places)))}
      />
      <span className="settings-value">{current.toFixed(places)}</span>
    </>
  );
}

/** The colour a default colour row stands for: the writing text colour for the caret, the system highlight for selection. */
function colourInUse(id: string): string {
  const probe = document.createElement("span");
  document.body.appendChild(probe);
  const selection = id === "selection.colour";
  if (selection) probe.style.backgroundColor = "Highlight";
  const surface = document.querySelector<HTMLElement>(".writing-surface") ?? document.body;
  const rgb = selection ? getComputedStyle(probe).backgroundColor : getComputedStyle(surface).color;
  probe.remove();
  const parts = rgb.match(/\d+(\.\d+)?/g)?.slice(0, 3);
  return parts ? "#" + parts.map((n) => Math.round(Number(n)).toString(16).padStart(2, "0")).join("") : "#000000";
}

/** One setting, drawn by its control kind, with where it reaches and a Reset that shows on hover or focus. */
export function SettingRow({ def }: { def: SettingDef<any> }) {
  const [value, set] = useSetting(def);
  const control = def.control;
  let field: ReactNode;
  if (control.kind === "custom") {
    field = control.render({ value, set: (v) => set(v) });
    if (field == null) return null;
  } else if (control.kind === "toggle") {
    field = null;
  } else if (control.kind === "choice") {
    field = (
      <Dropdown label={def.label} value={String(value)} options={control.options} onChange={(v) => set(v)} />
    );
  } else if (control.kind === "number") {
    field = (
      <>
        <NumberField label={def.label} value={value} min={control.min} max={control.max} step={control.step} set={(v) => set(v)} />
        {control.unit && <span className="settings-unit row">{control.unit}</span>}
      </>
    );
  } else if (control.kind === "range") {
    field = <RangeField label={def.label} value={value} min={control.min} max={control.max} step={control.step} set={(v) => set(v)} />;
  } else if (control.kind === "colour") {
    field = <input type="color" aria-label={def.label} value={value ? String(value) : colourInUse(def.id)} onChange={(e) => set(e.target.value)} />;
  } else {
    field = <input type="text" aria-label={def.label} value={String(value ?? "")} onChange={(e) => set(e.target.value)} />;
  }
  // A row that holds only buttons has neither reach mark nor Reset.
  const buttonsOnly = def.buttonsOnly === true;
  const trail = (
    <span className="row-trail row gap-3">
      {!buttonsOnly && <span className="settings-reach">{def.reach === "project" ? "This project" : "Every project"}</span>}
      {!buttonsOnly && (
        <button
          type="button"
          className="settings-text-action settings-reset"
          disabled={same(value, def.default)}
          onClick={() => resetSetting(def)}
        >
          Reset
        </button>
      )}
    </span>
  );
  if (control.kind === "toggle") {
    return (
      <div className="settings-row row gap-3" data-setting={def.id}>
        <label className="settings-check cluster gap-2">
          <input type="checkbox" checked={!!value} onChange={(e) => set(e.target.checked)} />
          {def.label}
        </label>
        {trail}
      </div>
    );
  }
  return (
    <div className="settings-field row gap-3" data-setting={def.id}>
      <span className="settings-label row">{def.label}</span>
      {field}
      {trail}
    </div>
  );
}

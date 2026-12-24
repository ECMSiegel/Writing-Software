// What the five sections of Document setup share: how a row writes, and the rows that more than one section draws.
import type { Mutate } from "../../app/useProjectMutation";
import { NumberField } from "../../components/controls/NumberField";
import { Dropdown, type DropdownOption } from "../../components/Dropdown";
import type { Project } from "../../model";

type Change = (p: Project) => Project;

export type Write = {
  /** A choice made: one undo step each time, however quickly the next one follows. */
  step: (row: string, change: Change) => void;
  /** Typing in a text row: the one label folds the keystrokes into one step. */
  typing: (label: string, change: Change) => void;
  /** Only how the page is shown: Undo skips it. */
  view: (row: string, change: Change) => void;
};

export type SectionProps = { project: Project; write: Write };

export const writesFor = (mutate: Mutate): Write => ({
  step: (row, change) => { mutate(change, undefined, { label: `Document setup: ${row}`, undo: true, discrete: true }); },
  typing: (label, change) => { mutate(change, undefined, { label, undo: true }); },
  view: (row, change) => { mutate(change, undefined, { label: `Document setup: ${row}`, undo: false }); },
});

export function CheckRow({ field, label, checked, set }: { field: string; label: string; checked: boolean; set: (on: boolean) => void }) {
  return (
    <label className="field-row" data-doc-setup-field={field}>
      <span className="row-label">{label}</span>
      <input type="checkbox" checked={checked} onChange={(event) => set(event.target.checked)} />
    </label>
  );
}

export function DropdownRow({ field, label, value, options, set }: {
  field: string;
  label: string;
  value: string;
  options: DropdownOption<string>[];
  set: (value: string) => void;
}) {
  return (
    <div className="field-row" data-doc-setup-field={field}>
      <span className="row-label">{label}</span>
      <Dropdown label={label} value={value} options={options} onChange={set} />
    </div>
  );
}

/** A number box with its unit. `name` is what a screen reader says when the label alone says too little. */
export function NumberRow({ field, label, name = label, unit, value, min, max, step, set }: {
  field: string;
  label: string;
  name?: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  step: number;
  set: (value: number) => void;
}) {
  return (
    <div className="field-row" data-doc-setup-field={field}>
      <span className="row-label">{label}</span>
      <span className="row-trail">
        {/* The box commits whenever it is left after typing; the number it already showed is not a change. */}
        <NumberField label={name} value={value} min={min} max={max} step={step} set={(next) => { if (next !== value) set(next); }} />
        <span className="settings-unit">{unit}</span>
      </span>
    </div>
  );
}

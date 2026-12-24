import { useEffect, useState, useSyncExternalStore, type ReactElement, type ReactNode } from "react";
import { CheckboxListRow } from "../components/CheckboxListRow";
import { Dropdown } from "../components/Dropdown";
import { commitNumber, NumberField } from "../components/controls/NumberField";
import { RangeField } from "../components/controls/RangeField";
import { OverflowTip } from "../components/OverflowTip";
import { desktop } from "../storage";
import { hasStoredSetting, onSettingsChange, resetSetting, useSetting, type SettingDef } from "./store";

/** Whether a setting draws a row at all: a custom control that renders nothing is declared only. */
export function drawsRow(def: SettingDef<any>): boolean {
  if (def.available && !def.available()) return false;
  if (def.control.kind !== "custom") return true;
  return def.control.render({ value: def.default, set: () => {} }) != null;
}

export { commitNumber, NumberField };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A row's name, with its explanation as a tip when it has one. */
export function tipped(help: string | undefined, rowFocus: boolean, name: ReactElement<any>): ReactElement {
  return help ? <OverflowTip label={help} always rowFocus={rowFocus}>{name}</OverflowTip> : name;
}

/**
 * A project's value comes back a moment after it was typed. The typed text stands there meanwhile: the old value put
 * back in between would take the field's own undo away.
 */
function TextField({ label, value, set }: { label: string; value: string; set: (value: string) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  useEffect(() => setTyped(null), [typed, value]);
  return <input type="text" aria-label={label} value={typed ?? value} onChange={(e) => { setTyped(e.target.value); set(e.target.value); }} />;
}

/** One setting, drawn by its control kind, with where it reaches and a Reset that shows on hover or focus. */
export function SettingRow({ def, showScope }: { def: SettingDef<any>; showScope?: boolean }) {
  const isStored = () => desktop && def.id === "backup.folder" && hasStoredSetting(def);
  const storedBackup = useSyncExternalStore(onSettingsChange, isStored, isStored);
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
  } else {
    field = <TextField label={def.label} value={String(value ?? "")} set={set} />;
  }
  // A row that holds only buttons has neither reach mark nor Reset (a search result still says its reach).
  const buttonsOnly = def.buttonsOnly === true;
  const marks = (
    <>
      {(!buttonsOnly || showScope) && def.reach === "project" && <span className="settings-reach">This project</span>}
      {showScope && def.reach === "app" && <span className="settings-reach">All projects</span>}
      {showScope && buttonsOnly && <span className="settings-text-action settings-scope-reserve" aria-hidden="true">Reset</span>}
      {!buttonsOnly && (
        <button
          type="button"
          className="settings-text-action settings-reset"
          disabled={!storedBackup && same(value, def.default)}
          onClick={() => resetSetting(def)}
        >
          Reset
        </button>
      )}
    </>
  );
  // A toggle is the app's one tick row (J4); its explanation belongs to the whole row.
  if (control.kind === "toggle") {
    return tipped(
      def.help,
      false,
      <div className="settings-row" data-setting={def.id}>
        <CheckboxListRow grip="none" label={def.label} checked={!!value} onChange={(on) => set(on)} end={<span className="cluster gap-3">{marks}</span>} />
      </div>,
    );
  }
  return (
    <div className="settings-field row gap-3" data-setting={def.id}>
      {tipped(def.help, true, <span className="settings-label row">{def.label}</span>)}
      {field}
      <span className="row-trail row gap-3">{marks}</span>
    </div>
  );
}

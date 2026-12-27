import { DraftInput } from "./NumberField";

/** A date input; `value` and `set` use an ISO date ("2026-12-31") or "" for none. `set` is called when the box is left
 *  or on Enter, with "?" for a half-typed date. */
export function DateField({ value, set, label }: { value: string; set: (iso: string) => void; label: string }) {
  return <DraftInput type="date" aria-label={label} value={value} save={set} />;
}

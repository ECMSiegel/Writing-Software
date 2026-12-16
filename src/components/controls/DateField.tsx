/** A date input; `value` and `set` use an ISO date ("2026-12-31") or "" for none. */
export function DateField({ value, set, label }: { value: string; set: (iso: string) => void; label: string }) {
  return (
    <input
      type="date"
      aria-label={label}
      value={value}
      data-empty={value === "" ? "" : undefined}
      onChange={(event) => set(event.target.value)}
    />
  );
}

/** A slider (native range input, so arrows, Home and End work) with its value written beside it. */
export function RangeField({ label, value, min, max, step, set }: { label: string; value: unknown; min: number; max: number; step: number; set: (v: number) => void }) {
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

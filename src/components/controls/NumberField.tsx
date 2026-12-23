import { useState } from "react";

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

/** A number box that keeps what is typed while editing; the value is clamped and saved on blur or Enter.
 *  It carries its own look (`.number-field`, settings-rows.css) wherever it stands. */
export function NumberField({ label, value, min, max, step, set }: { label: string; value: unknown; min: number; max: number; step: number; set: (v: number) => void }) {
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
      className="number-field"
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

import { useState, type InputHTMLAttributes } from "react";
import { composingKey } from "../boxKeys";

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

/** A box that keeps what is typed until it is left or Enter is pressed; Escape takes it back. `save` gets the text, or
 *  "?" for a half-typed number or date: the box gives no text for those, which would read as emptied. */
export function DraftInput({ value, save, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "onBlur" | "onKeyDown"> & { value: string; save: (text: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? value;
  const drop = (box: HTMLInputElement) => {
    // Written by hand: to React a half-typed box is the same as an empty one.
    if (box.validity.badInput) box.value = value;
    setDraft(null);
  };
  const commit = (box: HTMLInputElement) => {
    const half = box.validity.badInput;
    if (draft === null && !half) return;
    drop(box);
    save(half ? "?" : draft!);
  };
  return (
    <input
      {...props}
      value={shown}
      // The date box draws an empty one muted (styles.css).
      data-empty={shown === "" ? "" : undefined}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={(e) => commit(e.currentTarget)}
      onKeyDown={(e) => {
        // An input method's own key saves nothing, drops nothing and reaches no panel.
        if (composingKey(e)) return e.stopPropagation();
        if (e.key === "Enter") commit(e.currentTarget);
        else if (e.key === "Escape" && (shown !== value || e.currentTarget.validity.badInput)) {
          // This Escape only takes the typing back; the next one closes the panel around.
          e.preventDefault();
          e.stopPropagation();
          drop(e.currentTarget);
        }
      }}
    />
  );
}

/** A number box whose value is clamped and saved on blur or Enter.
 *  It carries its own look (`.number-field`, settings-rows.css) wherever it stands. */
export function NumberField({ label, value, min, max, step, set }: { label: string; value: unknown; min: number; max: number; step: number; set: (v: number) => void }) {
  return (
    <DraftInput
      type="number"
      className="number-field"
      aria-label={label}
      min={min}
      max={max}
      step={step}
      value={typeof value === "number" && Number.isFinite(value) ? String(value) : ""}
      save={(text) => {
        const n = commitNumber(text, min, max, step);
        if (n !== null) set(n);
      }}
    />
  );
}

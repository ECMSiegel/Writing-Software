/** Printed page labels ("iv", "201") against the 0-based place of the page in the file (PLAN part PV, D9). Pure code. */

/** The labels if they can be trusted; null when there are none, they do not fit the page count, more than half are empty or more than half are the same. */
export function usableLabels(labels: string[] | null, pageCount: number): string[] | null {
  if (!labels || labels.length === 0 || labels.length !== pageCount) return null;
  const half = labels.length / 2;
  if (labels.filter((label) => label === "").length > half) return null;
  const counts = new Map<string, number>();
  for (const label of labels) if (label !== "") counts.set(label, (counts.get(label) ?? 0) + 1);
  for (const count of counts.values()) if (count > half) return null;
  return labels;
}

/** The page's printed label, or its number (index + 1) when it has none. */
export function labelFor(labels: string[] | null, index: number): string {
  const label = labels?.[index];
  return label ? label : String(index + 1);
}

/** The page a typed label means: a label match first (any case), then a plain number meaning index + 1. Null when it names no page. */
export function indexForLabel(labels: string[] | null, typed: string): number | null {
  const wanted = typed.trim().toLowerCase();
  if (wanted === "") return null;
  const hit = labels?.findIndex((label) => label.toLowerCase() === wanted) ?? -1;
  if (hit >= 0) return hit;
  if (!/^\d+$/.test(wanted)) return null;
  const number = Number(wanted);
  if (number < 1) return null;
  if (labels && number > labels.length) return null;
  return number - 1;
}

const ROMAN: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };

/** The number a roman numeral means, or null when the text is not one. */
export function romanValue(text: string): number | null {
  const lower = text.toLowerCase();
  if (!/^[ivxlcdm]+$/.test(lower)) return null;
  let total = 0;
  for (let i = 0; i < lower.length; i++) {
    const here = ROMAN[lower[i]];
    total += here < (ROMAN[lower[i + 1]] ?? 0) ? -here : here;
  }
  return total;
}

/** "14" when the label is the page number (a roman numeral counts by its value: "iv" on the fourth page), else "14 (PDF page 20)". */
export function pageCaption(labels: string[] | null, index: number): string {
  const label = labelFor(labels, index);
  return label === String(index + 1) || romanValue(label) === index + 1 ? label : `${label} (PDF page ${index + 1})`;
}

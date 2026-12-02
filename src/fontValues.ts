/*
 * Font values in a style declaration. A leaf file: it imports nothing from the app, so both src/model.ts (import
 * validation) and src/editor/formatting.ts (the text-format mark) can share the one rule without an import cycle.
 */

/**
 * Blanks only a value that could break out of one style declaration: it must be a non-empty string with no ; { } < > \,
 * no control character and no url(. No unit, range or length rule: pasted and imported documents hold sizes such as
 * 16px, 120%, medium or 1638pt and names such as "Calibri (Body)".
 */
const breaksOut = /[;{}<>\\\u0000-\u001f\u007f]|url\(/i;
export const safeFontFamily = (value: unknown): string | null =>
  typeof value === "string" && value.trim() && !breaksOut.test(value) ? value : null;
/** A font size: the same rule, and no quote marks either. */
export const safeFontSize = (value: unknown): string | null =>
  safeFontFamily(value) !== null && !/["']/.test(value as string) ? (value as string) : null;

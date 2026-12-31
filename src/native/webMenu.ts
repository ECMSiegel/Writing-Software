/** Where a right-click keeps the system's own menu: text the person can edit (the spelling menu lives there). */
export const TEXT_AREAS = 'input, textarea, [contenteditable="true"], .ProseMirror';

/** The right-clicks a finger's hold sends (components/touchHold.ts). There is no system menu behind them to stop, and
 *  the hold asks whether anything on the page took them. */
export const fingerHolds = new WeakSet<object>();

/**
 * The system's web menu (Reload, Inspect, Download Image...) must not show over the desk, a gap or a
 * picture. Anything the page already handled keeps its own menu; editable text keeps the system one.
 */
export function installWebMenuGuard(doc: Pick<Document, "addEventListener">): void {
  doc.addEventListener("contextmenu", (event) => {
    if (event.defaultPrevented || fingerHolds.has(event)) return;
    const target = event.target as Element | null;
    const inText = !!target?.closest?.(TEXT_AREAS);
    if (inText && target?.tagName !== "IMG") return;
    event.preventDefault();
  });
}

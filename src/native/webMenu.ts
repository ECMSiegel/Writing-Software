/** Where a right-click keeps the system's own menu: text the person can edit (the spelling menu lives there). */
const TEXT_AREAS = 'input, textarea, [contenteditable="true"], .ProseMirror';

/**
 * The system's web menu (Reload, Inspect, Download Image...) must not show over the desk, a gap or a
 * picture. Anything the page already handled keeps its own menu; editable text keeps the system one.
 * Returns a function that removes the guard.
 */
export function installWebMenuGuard(doc: Pick<Document, "addEventListener">): () => void {
  const controller = new AbortController();
  doc.addEventListener(
    "contextmenu",
    (event) => {
      if (event.defaultPrevented) return;
      const target = event.target as Element | null;
      const inText = !!target?.closest?.(TEXT_AREAS);
      if (inText && target?.tagName !== "IMG") return;
      event.preventDefault();
    },
    { signal: controller.signal },
  );
  return () => controller.abort();
}

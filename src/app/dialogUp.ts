/** The dialogs that cover the page now, Settings and the PDF preview among them: each is a ModalFrame. */
export const dialogsUp = (): Element[] => (typeof document === "undefined" ? [] : [...(document.querySelectorAll?.('[aria-modal="true"]') ?? [])]);
export const dialogUp = (): boolean => dialogsUp().length > 0;
/** What had the keyboard before the command palette took it, while the palette is open. A dialog that opens over the
 *  palette shuts it, so the dialog gives the keyboard back to this and not to the palette's box, which is gone. */
export const paletteOpener: { current: HTMLElement | null } = { current: null };

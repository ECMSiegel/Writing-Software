import type { Locator } from "@playwright/test";

type Clip = { html?: string; text?: string };

/** A cut, copy or paste through the editor's own handlers, with a clipboard of the test's: the Mac's is left alone.
 *  `plain`: Shift+Cmd+V. */
export const clip = (editor: Locator, type: "cut" | "copy" | "paste", options: { plain?: boolean; give?: Clip } = {}) =>
  editor.evaluate((el, { type, plain, give }) => {
    const held = window as unknown as { __clip?: DataTransfer };
    if (type !== "paste" || give) held.__clip = new DataTransfer();
    if (give?.html !== undefined) held.__clip!.setData("text/html", give.html);
    if (give?.text !== undefined) held.__clip!.setData("text/plain", give.text);
    if (plain) el.dispatchEvent(new KeyboardEvent("keydown", { key: "V", code: "KeyV", metaKey: true, shiftKey: true, bubbles: true, cancelable: true }));
    el.dispatchEvent(new ClipboardEvent(type, { clipboardData: held.__clip, bubbles: true, cancelable: true }));
  }, { type, plain: !!options.plain, give: options.give });

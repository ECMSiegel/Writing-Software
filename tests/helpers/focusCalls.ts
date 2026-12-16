import type { Page } from "@playwright/test";

export type FocusCall = { target: string; focusVisible: boolean };

/**
 * KB-1: records every `HTMLElement.prototype.focus` call the page makes, with whether it asked the browser to show the
 * ring (`focusVisible: true`). The closest test that can fail for a ring the Mac's web view does not draw: Chromium
 * shows a ring after any key, so `:focus-visible` alone passes there. Call before `page.goto`. `target` is the element's
 * tag and classes, then its accessible name (aria-label, else its first 40 characters of text).
 */
export async function recordFocusCalls(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __focusCalls: FocusCall[]; __focusTarget: (el: Element) => string };
    w.__focusCalls = [];
    w.__focusTarget = (el: Element) => {
      const classes = typeof el.className === "string" && el.className.trim() ? "." + el.className.trim().split(/\s+/).join(".") : "";
      const name = el.getAttribute("aria-label") ?? (el.textContent ?? "").trim().slice(0, 40);
      return `${el.tagName.toLowerCase()}${classes} ${name}`.trim();
    };
    const original = HTMLElement.prototype.focus;
    HTMLElement.prototype.focus = function (this: HTMLElement, options?: FocusOptions) {
      w.__focusCalls.push({
        target: w.__focusTarget(this),
        focusVisible: !!(options as { focusVisible?: boolean } | undefined)?.focusVisible,
      });
      return original.call(this, options);
    };
  });
}

/** The focus calls recorded since the page loaded (or since `clearFocusCalls`), oldest first. */
export async function focusCalls(page: Page): Promise<FocusCall[]> {
  return page.evaluate(() => (window as unknown as { __focusCalls?: FocusCall[] }).__focusCalls ?? []);
}

/** Forgets the calls recorded so far. */
export async function clearFocusCalls(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as unknown as { __focusCalls: FocusCall[] }).__focusCalls = [];
  });
}

/** The recorder's `target` for the element that has focus now. */
export async function activeTarget(page: Page): Promise<string> {
  return page.evaluate(() => {
    const w = window as unknown as { __focusTarget: (el: Element) => string };
    return document.activeElement ? w.__focusTarget(document.activeElement) : "";
  });
}

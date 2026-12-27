import type { Page } from "@playwright/test";

/** Presses `key`; true when something on the page stopped it. */
export async function stopped(page: Page, key: string) {
  await page.evaluate(() => {
    const w = window as unknown as { keyStopped?: boolean };
    w.keyStopped = undefined;
    const last = (event: KeyboardEvent) => {
      if (["Alt", "Meta", "Shift", "Control"].includes(event.key)) return;
      w.keyStopped = event.defaultPrevented;
      window.removeEventListener("keydown", last);
    };
    window.addEventListener("keydown", last);
  });
  await page.keyboard.press(key);
  return page.evaluate(() => (window as unknown as { keyStopped?: boolean }).keyStopped);
}

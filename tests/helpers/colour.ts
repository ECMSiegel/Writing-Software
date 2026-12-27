import type { Page } from "@playwright/test";

/** The colour the page gives `value` ("var(--muted)"), written the way getComputedStyle reports one. */
export const cssColour = (page: Page, value: string) =>
  page.evaluate((value) => {
    const probe = document.createElement("span");
    probe.style.color = value;
    document.body.append(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  }, value);

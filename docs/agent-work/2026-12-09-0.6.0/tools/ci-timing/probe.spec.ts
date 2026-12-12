// CI-3r: proves timing.js is in the page and does what its mode says (read the marker, then measure).
import { test, expect } from "@playwright/test";

const spec = process.env.CI_TIMING ?? "off";
const [mode, msText] = spec.split(":");
const ms = Number(msText ?? 0);

/** How late a page-made selectionchange reaches a document listener, and how late a rAF callback runs. */
const measure = (page: import("@playwright/test").Page) =>
  page.evaluate(async () => {
    const t0 = performance.now();
    const seen = new Promise<number>((resolve) =>
      document.addEventListener("selectionchange", () => resolve(performance.now() - t0), { once: true }));
    const p = document.createElement("p");
    p.textContent = "probe";
    document.body.append(p);
    const range = document.createRange();
    range.selectNodeContents(p);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
    const selectionLate = await seen;
    const t1 = performance.now();
    const rafLate = await new Promise<number>((resolve) => requestAnimationFrame(() => resolve(performance.now() - t1)));
    let cancelledRan = false;
    const id = requestAnimationFrame(() => { cancelledRan = true; });
    cancelAnimationFrame(id);
    await new Promise((resolve) => setTimeout(resolve, 600));
    return { selectionLate, rafLate, cancelledRan, marker: (window as unknown as { __ciTiming?: unknown }).__ciTiming ?? null };
  });

test(`the timing doctor is in the page (${spec})`, async ({ page }) => {
  await page.goto("/");
  const r = await measure(page);
  console.log(`probe ${spec}: ${JSON.stringify(r)}`);
  expect(r.cancelledRan, "cancelAnimationFrame still cancels").toBe(false);
  if (mode === "off") {
    expect(r.marker).toBeNull();
    return;
  }
  expect(r.marker).toMatchObject({ mode, ms });
  if (mode === "selection") {
    expect(r.selectionLate).toBeGreaterThanOrEqual(ms - 1);
    expect((r.marker as { held: number }).held).toBeGreaterThan(0);
  } else {
    expect(r.rafLate).toBeGreaterThanOrEqual(ms - 1);
    expect(r.selectionLate).toBeLessThan(ms);
  }
});

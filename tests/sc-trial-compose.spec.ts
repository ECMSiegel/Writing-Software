import { expect, test } from "@playwright/test";
import { caretAtEnd, dispose, info, liveIds, openTrial, sections, trialLog, trialOff, watchErrors } from "./helpers/scTrial";

// SC-21 step 4: a composition (IME) in Section 2 keeps its body while the view scrolls, and the composed text lands
// in Section 2. Chromium only (CDP Input.imeSetComposition); WebKit cannot be driven: hand-test line 15.
test.skip(trialOff, "SC-21 trial: needs a VITE_SC_TRIAL=1 build");

test("SC-21 compose: a composition in Section 2 keeps its body while the view scrolls", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "IME composition is driven through Chromium's CDP only");
  const errors = watchErrors(page);
  await openTrial(page, { sections: sections(30, 150), cap: 3, layout: "pages" });
  await caretAtEnd(page, "s2");
  const before = (await info(page, "s2"))!.text;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.imeSetComposition", { text: "かな", selectionStart: 2, selectionEnd: 2 });
  await expect.poll(() => page.evaluate(() => {
    const surface = document.querySelector('.section-slot[data-entry="s2"] .writing-surface');
    return !!surface && surface.contains(document.getSelection()?.focusNode ?? null);
  })).toBe(true);
  const box = (await page.locator(".writer-scroll").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let i = 0; i < 60 && !(await trialLog(page)).includes("unmount:s1:1"); i++) {
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(40);
  }
  const during = await trialLog(page);
  expect(during, "the window moved on during the composition").toContain("unmount:s1:1");
  expect(during.some((l) => l.startsWith("unmount:s2:")), "no unmount of the composing body").toBe(false);
  expect(await liveIds(page)).toContain("s2");
  await cdp.send("Input.insertText", { text: "かな" });
  await expect.poll(async () => (await info(page, "s2"))!.text).toBe(`${before}かな`);
  const log = await trialLog(page);
  console.log(`SC21-COMPOSE protections=${[...new Set(log.filter((l) => /^(protect|caret):/.test(l)))].join(" ")} live=${(await liveIds(page)).join(",")}`);
  await dispose(page);
  expect(errors).toEqual([]);
});

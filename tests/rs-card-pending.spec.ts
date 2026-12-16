import { expect, test } from "@playwright/test";
import { create } from "./pages-helpers";

test("an APA citation card replaces the pending previews with the citation and reference", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await create(page, "Tides");
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find(k => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    const section = project.entries.find((entry: { kind: string }) => entry.kind === "section");
    section.text = "Evidence here. ";
    section.content = { type: "doc", content: [{ type: "paragraph", content: [
      { type: "text", text: section.text }, { type: "footnoteReference", attrs: { id: "cite" } },
    ] }] };
    project.research = {
      citationStyle: "apa",
      sources: [{ id: "book", kind: "book", title: "Coastal Methods", authors: ["Ada Okafor"], publisher: "Port Press", year: "2019" }],
      notes: [], footnotes: [{ id: "cite", text: "", sourceId: "book" }],
    };
    localStorage.setItem(key, JSON.stringify(project));
    localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ floating: true }));
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.lastProject", project.id);
  });
  let workerLoads = 0;
  await page.route(/\/apaWorker[^/]*\.(js|ts)(\?.*)?$/, async route => {
    workerLoads++;
    await new Promise(resolve => setTimeout(resolve, 1500));
    await route.continue();
  });
  await page.reload();
  const mark = page.locator('.writing-surface [data-footnote-id="cite"]');
  const previews = page.locator(".citation-card .citation-preview");
  for (const phase of ["cold", "warm"]) {
    // Watch the DOM before clicking so a cached answer can finish within one frame.
    await page.evaluate(() => {
      performance.clearMarks();
      const observer = new MutationObserver(() => {
        const text = document.querySelector(".citation-card .citation-preview")?.textContent;
        if (!text) return;
        if (!performance.getEntriesByName("opened").length) performance.mark("opened");
        if (text === "(…)" && !performance.getEntriesByName("pending").length) performance.mark("pending");
        if (text === "(Okafor, 2019)") {
          performance.mark("ready");
          observer.disconnect();
        }
      });
      observer.observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    await mark.click();
    await expect(previews.first()).toHaveText("(Okafor, 2019)", { timeout: 15000 });
    await expect(previews.nth(1)).toContainText("Okafor, A. (2019).");
    const ms = await page.evaluate(() => performance.getEntriesByName("pending").length
      ? performance.measure("placeholder", "pending", "ready").duration : 0);
    console.log(`${phase} card pending ${ms.toFixed(1)} ms`);
    if (phase === "cold") {
      expect(workerLoads).toBe(1);
      expect(ms).toBeGreaterThan(0);
      await page.keyboard.press("Escape");
      await expect(previews).toHaveCount(0);
    }
  }
});

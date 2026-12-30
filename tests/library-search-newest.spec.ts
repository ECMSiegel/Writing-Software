import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

// The Mac app's search is stood in for: each search waits until the test answers it.
type Asked = { query: string; answer: (words: string) => void; refuse: (why: string) => void };
type Mac = Window & { __asked: Asked[] };

test("a search that a newer one ended is not shown, and one still wanted asks again", async ({ page }) => {
  const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  await page.addInitScript((version) => {
    localStorage.setItem("personal-word.lastSeenVersion", version); // no "What's new" over the page
    const asked: Asked[] = [];
    let next = 1;
    const commands: Record<string, (a: any) => unknown> = {
      "plugin:event|listen": ({ handler }) => handler,
      list_projects: () => ({ projects: [{ id: "p", title: "Tides", createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z" }], damaged: [] }),
      storage_path: () => "/Projects",
      list_trash: () => ({ items: [], unreadable: 0 }),
      font_list: () => [], system_font_families: () => [], take_open_links: () => [],
      search_projects: ({ query }) => new Promise((done, refuse) => asked.push({
        query,
        answer: (words) => done([{ projectId: "p", projectTitle: "Tides", entryId: "e", entryTitle: words, snippet: words, offset: 0 }]),
        refuse,
      })),
    };
    Object.assign(window, {
      __asked: asked,
      isTauri: true,
      __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => {} },
      __TAURI_INTERNALS__: {
        metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main", windowLabel: "main" } },
        transformCallback: () => next++,
        unregisterCallback: () => {},
        convertFileSrc: (path: string) => path,
        invoke: async (name: string, args: unknown) => commands[name]?.(args) ?? null,
      },
    });
  }, version);
  const queries = () => page.evaluate(() => (window as unknown as Mac).__asked.map((search) => search.query));
  const tell = (search: number, how: "answer" | "refuse", words: string) =>
    page.evaluate(({ search, how, words }) => (window as unknown as Mac).__asked[search][how](words), { search, how, words });
  const results = page.locator(".search-results .search-result-title");
  const ended = "A newer search took its place.";

  await page.goto("/");
  await page.getByRole("button", { name: "Search projects" }).click();
  const box = page.getByRole("searchbox", { name: "Filter projects by title" });
  await box.press("s");
  await expect.poll(queries).toEqual(["s"]);
  await box.press("e");
  await expect.poll(queries).toEqual(["s", "se"]);

  // The older one was ended: nobody waits for it, so it is not asked for again.
  await tell(0, "refuse", ended);
  // The newer one was ended instead, because the older one arrived after it.
  await tell(1, "refuse", ended);
  await expect.poll(queries).toEqual(["s", "se", "se"]);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await tell(2, "answer", "the newest");
  await expect(results).toHaveText(["the newest"]);

  // An older answer that comes last changes nothing.
  await box.press("t");
  await expect.poll(queries).toEqual(["s", "se", "se", "set"]);
  await box.press("t");
  await expect.poll(queries).toEqual(["s", "se", "se", "set", "sett"]);
  await tell(4, "answer", "for sett");
  await expect(results).toHaveText(["for sett"]);
  await tell(3, "answer", "for set");
  await page.waitForTimeout(100);
  await expect(results).toHaveText(["for sett"]);

  // Any other reason is still told.
  await box.press("l");
  await expect.poll(async () => (await queries()).length).toBe(6);
  await tell(5, "refuse", "disk is gone");
  await expect(page.getByRole("alert")).toContainText("disk is gone");
});

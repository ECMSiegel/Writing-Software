import { expect, type Page } from "@playwright/test";

export type SeedSectionsInput = {
  count: number;
  scroll?: unknown;
  blocks?: (i: number) => unknown[];
  customHeader?: boolean;
  fragments?: number;
};

export type WriteRecord = {
  key: string;
  at: number;
};

/**
 * Installs a localStorage write spy before navigation that records every
 * `setItem` and `removeItem` call (even when the same bytes are written) into
 * `window.__writes` as `{ key, at }`, `at` being the page's `performance.now()`.
 *
 * The list is per document: every load (a reload included) starts a new, empty
 * list on a new clock, so writes are counted per document, never across reloads.
 * Call it before the first `page.goto`. `seedSections` clears the list once the
 * seeded project shows and saving is idle, so a test starts from zero.
 */
export async function watchWrites(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const win = window as unknown as { __writes?: { key: string; at: number }[]; __writesInstalled?: boolean };
    if (win.__writesInstalled) return;
    win.__writesInstalled = true;
    win.__writes = [];
    const origSet = Storage.prototype.setItem;
    const origRemove = Storage.prototype.removeItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      win.__writes!.push({ key, at: performance.now() });
      return origSet.call(this, key, value);
    };
    Storage.prototype.removeItem = function (key: string) {
      win.__writes!.push({ key, at: performance.now() });
      return origRemove.call(this, key);
    };
  });
}

/** A mark for `writesSince`: the current document's `performance.now()`. */
export async function writeMark(page: Page): Promise<number> {
  return page.evaluate(() => performance.now());
}

/**
 * The writes of the current document recorded after `mark`, a time on this
 * document's clock (from `writeMark`; 0 for every write since the list was last
 * cleared). A mark taken before a reload means nothing after it.
 */
export async function writesSince(page: Page, mark: number): Promise<WriteRecord[]> {
  return page.evaluate(
    (m) => ((window as unknown as { __writes?: WriteRecord[] }).__writes ?? []).filter((w) => w.at > m),
    mark,
  );
}

/**
 * Sorts a written key (browser preview): "project" for the project itself
 * (`folio.preview.project.<id>`), "journal" for its history and snapshots
 * (`folio.preview.history.<id>`, `folio.preview.snapshots.<id>`), and "ui" for
 * everything else (tabs, last project, preferences, the library ...).
 */
export function writeKind(key: string): "project" | "journal" | "ui" {
  if (key.startsWith("folio.preview.project.")) return "project";
  if (key.startsWith("folio.preview.history.") || key.startsWith("folio.preview.snapshots.")) return "journal";
  return "ui";
}

/**
 * Seeds a preview project with `count` sections ("Section 1"...) with distinct text,
 * optional custom header and fragments, and `writing.scrollThroughSections = input.scroll`
 * only when `scroll` is provided; reloads and waits for the editor. Returns section ids.
 * When `watchWrites` is installed, `window.__writes` is cleared once the editor shows,
 * the save mark reads "Saved" and no write has come for 500 ms.
 */
export async function seedSections(page: Page, input: SeedSectionsInput): Promise<string[]> {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Scroll trial");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();

  // A function cannot cross into the page: build each section's blocks here.
  const prebuilt = input.blocks ? Array.from({ length: input.count }, (_, i) => input.blocks!(i)) : undefined;
  const ids = await page.evaluate((cfg) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    const now = new Date().toISOString();
    const sections: unknown[] = [];
    const order: string[] = [];
    const outIds: string[] = [];
    const groupId = cfg.customHeader ? "grp-custom-1" : undefined;

    for (let i = 0; i < cfg.count; i++) {
      const id = `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`; // entry ids must be UUIDs
      outIds.push(id);
      order.push(id);
      const blocks = cfg.prebuilt
        ? cfg.prebuilt[i]
        : [{ type: "paragraph", content: [{ type: "text", text: `Section ${i + 1} body text.` }] }];
      const text = (blocks as { content?: { text?: string }[] }[])
        .map((b) => (b.content ?? []).map((c) => c.text ?? "").join(""))
        .join("\n");
      sections.push({
        id,
        kind: "section",
        title: `Section ${i + 1}`,
        text,
        content: { type: "doc", content: blocks },
        updatedAt: now,
        origin: null,
        ...(groupId && i >= Math.floor(cfg.count / 2) ? { group: groupId } : {}),
      });
    }

    const frags: unknown[] = [];
    for (let f = 0; f < (cfg.fragments ?? 0); f++) {
      const fid = `00000000-0000-4000-9000-${String(f + 1).padStart(12, "0")}`;
      order.push(fid);
      frags.push({
        id: fid,
        kind: "fragment",
        title: `Fragment ${f + 1}`,
        text: `Fragment ${f + 1} text.`,
        content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: `Fragment ${f + 1} text.` }] }] },
        updatedAt: now,
        origin: null,
      });
    }

    p.entries = [...sections, ...frags];
    p.order = order;
    if (groupId) {
      p.groups = [{ id: groupId, title: "Part Two" }];
    }
    if ("scroll" in cfg && cfg.scroll !== undefined) {
      p.settings = { ...(p.settings ?? {}), "writing.scrollThroughSections": cfg.scroll };
    }
    localStorage.setItem(key, JSON.stringify(p));
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.lastProject", p.id);
    localStorage.setItem("personal-word.prose-check", "false");
    return outIds;
  }, { count: input.count, scroll: input.scroll, customHeader: input.customHeader, fragments: input.fragments, prebuilt });

  await page.reload();
  const editorBox = page.getByRole("textbox", { name: /Writing editor/ }).first();
  // A very large project restores its tab but may land on the Projects page: open the tab.
  if (!(await editorBox.waitFor({ state: "visible", timeout: 15_000 }).then(() => true, () => false))) {
    await page.getByRole("navigation", { name: "Open projects" }).getByRole("button", { name: "Scroll trial", exact: true }).click();
  }
  await expect(editorBox).toBeVisible({ timeout: 90_000 });

  // Reset the write marks after seeding, once saving is idle (only when watchWrites is installed).
  if (await page.evaluate(() => Boolean((window as unknown as { __writesInstalled?: boolean }).__writesInstalled))) {
    await expect(page.locator(".save-status.saved")).toBeVisible({ timeout: 30_000 });
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const writes = (window as unknown as { __writes: { at: number }[] }).__writes;
            const last = writes.length ? writes[writes.length - 1].at : 0;
            return performance.now() - last >= 500;
          }),
        { timeout: 30_000, intervals: [100] },
      )
      .toBe(true);
    await page.evaluate(() => {
      (window as unknown as { __writes: unknown[] }).__writes.length = 0;
    });
  }
  return ids;
}

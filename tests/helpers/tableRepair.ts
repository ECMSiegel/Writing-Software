import type { Page } from "@playwright/test";

// What the three table repair specs (ow-table-open, -restore, -journal) do alike. Browser preview storage only.

type Entry = { id: string; title: string; kind: string; content: { content: { type: string; content: { content: unknown[] }[] }[] } };
export type Stored = { id: string; revision: number; title: string; entries: Entry[]; order: string[] };

/** Writes `blocks` into the first section of the saved copy (plus an optional extra entry); the caller reloads. */
export async function seed(page: Page, blocks: unknown[], extra?: unknown) {
  await page.evaluate(
    ({ blocks, extra }) => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
      const p = JSON.parse(localStorage.getItem(key)!);
      const section = p.entries.find((e: { kind: string }) => e.kind === "section");
      section.content = { type: "doc", content: blocks };
      section.text = "Before the table.\nNorth South\nEast\nAfter the table.";
      if (extra) {
        p.entries.push(extra);
        p.order.push((extra as { id: string }).id);
      }
      localStorage.setItem(key, JSON.stringify(p));
      localStorage.setItem("personal-word.restoreTabs", "true");
      localStorage.setItem("folio.lastProject", p.id);
    },
    { blocks, extra },
  );
}

export const stored = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    return JSON.parse(localStorage.getItem(key)!);
  }) as Promise<Stored>;
export const snapshots = (page: Page, id: string) =>
  page.evaluate((id) => JSON.parse(localStorage.getItem("folio.preview.snapshots." + id) ?? "[]"), id) as Promise<
    { name: string; project: Stored }[]
  >;
export const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });

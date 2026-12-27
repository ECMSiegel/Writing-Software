import { type Page } from "@playwright/test";

export const ROOT = "dddd0001-0000-4000-8000-000000000001";
export const FIRST = "dddd0002-0000-4000-8000-000000000002";
export const DEEP = "dddd0003-0000-4000-8000-000000000003";

const seeds = [
  { id: ROOT, title: "Root draft", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-03-01T00:00:00.000Z" },
  { id: FIRST, title: "Essay", createdAt: "2026-01-02T00:00:00.000Z", updatedAt: "2026-03-02T00:00:00.000Z" },
  { id: DEEP, title: "Deep draft", createdAt: "2026-01-03T00:00:00.000Z", updatedAt: "2026-03-03T00:00:00.000Z" },
];

export const PREFS = "folio.workspace.library";
export const props = [
  { id: "status", name: "Status", kind: "choice", options: ["Draft", "Done"] },
  { id: "due", name: "Due", kind: "date" },
];

/** A page with the seed projects, the library overridden by `library` and saved display preferences `prefs`. */
export async function seedWith(page: Page, opts: { library?: Record<string, unknown>; prefs?: Record<string, unknown>; width?: number }) {
  await page.setViewportSize({ width: opts.width ?? 1280, height: 850 });
  await page.goto("/");
  await page.evaluate(([projects, library, prefs, key]) => {
    for (const project of projects as typeof seeds)
      localStorage.setItem(`folio.preview.project.${project.id}`, JSON.stringify({ ...project, revision: 1, order: [], entries: [] }));
    localStorage.setItem("folio.preview.library", JSON.stringify(library));
    if (prefs) localStorage.setItem(key as string, JSON.stringify(prefs));
  }, [seeds, {
    version: 1,
    folders: [
      { id: "essays", name: "Essays", parent: null },
      { id: "drafts", name: "Drafts", parent: "essays" },
    ],
    placement: { [FIRST]: "essays", [DEEP]: "drafts" },
    order: {},
    ...opts.library,
  }, opts.prefs ?? null, PREFS] as const);
  await page.reload();
}

export async function chooseColumnMenuItem(page: Page, label: string) {
  const menu = page.getByRole("menu", { name: "Columns" });
  const rows = await menu.locator('[role="menuitem"], [role="menuitemcheckbox"]').allTextContents();
  const index = rows.findIndex((text) => text.trim() === label);
  if (index < 0) throw new Error(`Column menu item not found: ${label}; found: ${rows.join(" | ")}`);
  await menu.press("Home");
  for (let i = 0; i < index; i++) await menu.press("ArrowDown");
  await menu.press("Enter");
}

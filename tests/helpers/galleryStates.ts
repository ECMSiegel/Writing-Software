import { expect, type Page } from "@playwright/test";
import { openProjectWithEntry } from "../layout-helpers";
import { setPageView } from "../pages-helpers";
import { showTuckedSidebar } from "./settings";
import { insertAction } from "./toolbarMenus";
import { goToComments } from "./goToComments";

// The layout gallery's list of states (moved out of tests/layout-gallery.spec.ts; same states, same
// order). Shared by the gallery and by tests/fp-parity.spec.ts. Isolated browser storage only:
// every project is created through the app's UI.

const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor" });
const sidebar = (page: Page) => page.locator(".sidebar");
const groupTitle = (page: Page, name: string) =>
  page.locator(".group-title").filter({ hasText: new RegExp(`^${name}$`) });

export async function settle(page: Page) {
  await page.waitForFunction(() => !document.querySelector(".save-status.pending, .save-status.saving"), undefined, { timeout: 5000 });
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== "running" && a.playState !== "pending"),
  );
  await page.waitForTimeout(150);
}

/** Clicks an add button; fills the name dialog when one opens. */
async function addNamed(page: Page, button: string, title: string) {
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: button, exact: true }).first().click();
  const dialog = page.getByRole("dialog");
  if (await dialog.waitFor({ timeout: 2000 }).then(() => true, () => false)) {
    await page.getByLabel("Title", { exact: true }).fill(title);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog).toHaveCount(0);
  }
}

/** A project with three Manuscript sections and one custom top-level section ("Part two"). */
export async function richProject(page: Page) {
  await openProjectWithEntry(page, "Gallery project");
  await addNamed(page, "New section", "Chapter two");
  await editor(page).fill("The second chapter begins here.");
  await addNamed(page, "New section", "Chapter three");
  await addNamed(page, "Add header", "Part two");
  await addNamed(page, "New section in Part two", "Interlude");
  await editor(page).fill("An interlude between the parts.");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 10_000 });
}

export type Surface = { name: string; run: (page: Page) => Promise<void> };

export const SURFACES: Surface[] = [
  {
    name: "projects",
    run: async (page) => {
      await openProjectWithEntry(page, "Gallery project");
      await page.getByRole("button", { name: "Projects", exact: true }).click();
      await expect(page.getByRole("button", { name: "Start new project" })).toBeVisible();
    },
  },
  {
    name: "new-project-menu",
    run: async (page) => {
      await page.goto("/");
      await page.getByRole("button", { name: "Start new project" }).click();
      await expect(page.getByRole("button", { name: "Blank", exact: true })).toBeVisible();
    },
  },
  { name: "editor-sidebar", run: richProject },
  {
    name: "heading-context-menu",
    run: async (page) => {
      await richProject(page);
      await showTuckedSidebar(page);
      await page.locator('.sidebar-groups [data-group="manuscript"] .group-title').click({ button: "right" });
      await expect(page.getByRole("menu")).toBeVisible();
    },
  },
  {
    name: "entry-context-menu",
    run: async (page) => {
      await richProject(page);
      await showTuckedSidebar(page);
      await sidebar(page).locator(".entry-main").first().click({ button: "right" });
      await expect(page.getByRole("menu")).toBeVisible();
    },
  },
  {
    name: "export-menu",
    run: async (page) => {
      await openProjectWithEntry(page, "Gallery project");
      await page.locator(".topbar").getByRole("button", { name: "Export", exact: true }).click();
      await expect(page.getByRole("menu", { name: "Export" })).toBeVisible();
    },
  },
  ...[
    ["popover-zoom", "Editor zoom"],
    ["popover-paragraph-style", "Paragraph style"],
    ["popover-font", "Font family"],
    ["popover-line-spacing", "Line and paragraph spacing"],
    ["popover-page-setup", "Page setup"],
    ["popover-prose-check", "Prose check"],
  ].map(
    ([name, button]): Surface => ({
      name,
      run: async (page) => {
        await openProjectWithEntry(page, "Gallery project");
        await page.getByRole("button", { name: button, exact: true }).click();
      },
    }),
  ),
  {
    name: "popover-table-controls",
    run: async (page) => {
      await openProjectWithEntry(page, "Gallery project");
      await insertAction(page, "Insert table");
      await page.getByRole("button", { name: "Table controls", exact: true }).click();
    },
  },
  {
    name: "more-formatting-narrow",
    run: async (page) => {
      await page.setViewportSize({ width: 1000, height: 900 });
      await openProjectWithEntry(page, "Gallery project");
      await page.getByRole("button", { name: "More formatting", exact: true }).click();
    },
  },
  {
    name: "command-palette",
    run: async (page) => {
      await openProjectWithEntry(page, "Gallery project");
      await editor(page).click();
      await page.keyboard.press("ControlOrMeta+Shift+P");
      await expect(page.getByRole("dialog", { name: "Command palette" })).toBeVisible();
    },
  },
  {
    name: "settings-general",
    run: async (page) => {
      await openProjectWithEntry(page, "Gallery project");
      await page.getByRole("button", { name: "Settings", exact: true }).click();
      await expect(page.locator(".project-settings .settings-nav")).toBeVisible();
    },
  },
  {
    name: "settings-appearance",
    run: async (page) => {
      await openProjectWithEntry(page, "Gallery project");
      await page.getByRole("button", { name: "Settings", exact: true }).click();
      await page.getByRole("tab", { name: "Appearance", exact: true }).click();
      // Color shows its Section colours row (test storage only).
      await page.locator(".project-settings").getByRole("radio", { name: "Color", exact: true }).or(
        page.locator(".project-settings").getByRole("button", { name: "Color", exact: true }),
      ).first().click();
      await expect(page.locator("html")).toHaveAttribute("data-palette", "color");
    },
  },
  {
    name: "name-dialog",
    run: async (page) => {
      await openProjectWithEntry(page, "Gallery project");
      await page.getByRole("button", { name: "Add header", exact: true }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
    },
  },
  {
    name: "comments-panel",
    run: async (page) => {
      await openProjectWithEntry(page, "Gallery project");
      await showTuckedSidebar(page);
      await goToComments(page);
    },
  },
  {
    name: "research-source",
    run: async (page) => {
      await openProjectWithEntry(page, "Gallery project");
      await showTuckedSidebar(page);
      await groupTitle(page, "Research").click();
      await expect(page.locator(".research-panel")).toBeVisible();
      await page.getByRole("button", { name: "Enter manually" }).click();
      await page.getByLabel("Title", { exact: true }).fill("Interior Chinatown");
      await page.getByLabel("Authors", { exact: true }).fill("Charles Yu");
      await page.getByLabel("Publisher", { exact: true }).fill("Pantheon Books");
      await page.getByLabel("Year", { exact: true }).fill("2020");
    },
  },
  {
    name: "fragments-panel",
    run: async (page) => {
      await openProjectWithEntry(page, "Gallery project");
      await editor(page).press("ControlOrMeta+a");
      await page.getByRole("button", { name: "Move to Fragments" }).click();
      await showTuckedSidebar(page);
      await groupTitle(page, "Fragments").click();
      await expect(page.locator(".fragment-library")).toBeVisible();
    },
  },
  {
    name: "read-manuscript",
    run: async (page) => {
      await richProject(page);
      await showTuckedSidebar(page);
      await page.getByRole("button", { name: "Read manuscript", exact: true }).click();
    },
  },
  {
    name: "split-view",
    run: async (page) => {
      await richProject(page);
      await showTuckedSidebar(page);
      await sidebar(page).locator(".entry-main", { hasText: "Chapter two" }).hover();
      await page.getByRole("button", { name: "Open Chapter two beside" }).click();
      await expect(page.locator(".split-pane")).toHaveCount(2);
    },
  },
  {
    name: "floating-sidebar",
    run: async (page) => {
      await page.addInitScript(() => {
        let saved: Record<string, unknown> = {};
        try {
          saved = JSON.parse(localStorage.getItem("folio.workspace.sidebar") ?? "{}") ?? {};
        } catch {
          saved = {};
        }
        localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ ...saved, floating: true }));
      });
      await richProject(page);
      await setPageView(page, true);
      await expect(page.locator(".sidebar-shell")).toHaveClass(/is-floating/);
    },
  },
];

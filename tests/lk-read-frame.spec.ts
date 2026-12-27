import { expect, test, type Locator } from "@playwright/test";
import { create } from "./pages-helpers";

const background = (node: Locator) => node.evaluate(el => getComputedStyle(el).backgroundColor);
const prose = "The last ferry left the harbour just before dusk.";

for (const look of ["paper", "sepia", "night", "high-contrast", "default"]) {
  for (const scheme of ["light", "dark"] as const) {
    for (const palette of ["plain", "color"]) {
      test(`one desk through the editor and Bibliography: ${look} ${scheme} ${palette}`, async ({ page }, info) => {
        test.setTimeout(120_000);
        const wide = { width: 2560, height: 1415 };
        await page.setViewportSize(wide);
        await page.emulateMedia({ colorScheme: scheme });
        await page.addInitScript(({ look, palette }) => {
          localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...({ "look.id": look }) }));
          localStorage.setItem("folio.workspace.appearance", JSON.stringify({ palette }));
        }, { look, palette });
        await create(page, "Evening crossing");
        // The sidebar offers Bibliography only once the project has a source.
        await page.evaluate(() => {
          const key = Object.keys(localStorage).find(k => k.startsWith("folio.preview.project."))!;
          const project = JSON.parse(localStorage.getItem(key)!);
          project.research = {
            sources: [{ id: "book", kind: "book", title: "Crossings", authors: ["Anne Reed"], year: "1994", publisher: "Port Press" }],
            notes: [], footnotes: [], autoShortNotes: true,
          };
          project.documentSettings = { ...project.documentSettings, bibliographyScope: "all" };
          localStorage.setItem(key, JSON.stringify(project));
          localStorage.setItem("folio.lastProject", project.id);
          localStorage.setItem("personal-word.restoreTabs", "true");
        });
        await page.reload();
        if (palette === "color") await expect(page.locator("html")).toHaveAttribute("data-palette", palette);
        const editor = page.getByRole("textbox", { name: "Writing editor" });
        await editor.fill(prose);
        const desk = page.locator(".writer .is-paged");
        const original = await background(desk);
        const section = page.locator('[data-group="manuscript"] .entry-main').first();
        await page.locator('[data-group="research"] .entry-main').filter({ hasText: "Bibliography" }).first().click({ timeout: 10000 });
        const bib = page.locator(".bibliography-page.is-page-view");
        expect.soft(await background(bib), "Bibliography vs editor").toBe(original);
        expect.soft(await background(bib), "Bibliography pane vs desk").toBe(await background(bib.locator(".is-paged")));
        if (info.errors.length) return;
        await section.click();
        await expect(editor).toContainText(prose);
        expect(await background(desk)).toBe(original);
      });
    }
  }
}

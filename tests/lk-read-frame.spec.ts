import { expect, test, type Locator } from "@playwright/test";
import { create } from "./pages-helpers";

const background = (node: Locator) => node.evaluate(el => getComputedStyle(el).backgroundColor);
const sizes = [[2560, 1415], [1240, 840], [862, 682], [850, 600]];
const prose = "The last ferry left the harbour just before dusk.";

for (const look of ["paper", "sepia", "night", "high-contrast", "default"]) {
  for (const scheme of ["light", "dark"] as const) {
    for (const palette of ["plain", "color"]) {
      test(`one desk through Read, editor and Bibliography: ${look} ${scheme} ${palette}`, async ({ page }, info) => {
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
        const read = page.getByRole("button", { name: "Read manuscript", exact: true });
        const section = page.locator('[data-group="manuscript"] .entry-main').first();
        const pane = page.locator(".manuscript-read.is-page-view");
        const shots = async (view: string, control: Locator) => {
          for (const [width, height] of sizes) {
            await page.setViewportSize({ width, height });
            const shot = (state: string) => page.screenshot({
              path: info.outputPath(`${view}-${width}x${height}-${state}.png`), animations: "disabled",
            });
            await page.mouse.move(width - 5, height - 5);
            await shot("rest");
            if (look === "default") {
              await control.hover();
              await shot("hover");
              await page.mouse.move(width - 5, height - 5);
              await control.focus();
              await page.keyboard.press("Tab");
              await shot("focus");
              await page.emulateMedia({ reducedMotion: "reduce" });
              await shot("reduced");
              await page.emulateMedia({ reducedMotion: "no-preference" });
            }
          }
          await page.setViewportSize(wide);
        };
        await read.click();
        await expect(pane).toContainText(prose);
        const colour = await background(pane);
        expect.soft(colour, "Read pane vs desk").toBe(await background(pane.locator(".is-paged")));
        expect.soft(colour, "Read vs editor").toBe(original);
        await section.click();
        await expect(editor).toContainText(prose);
        expect(await background(desk)).toBe(original);
        await read.click();
        await expect(pane).toContainText(prose);
        expect(await background(pane)).toBe(colour);
        await page.locator('[data-group="research"] .entry-main').filter({ hasText: "Bibliography" }).first().click({ timeout: 10000 });
        const bib = page.locator(".bibliography-page.is-page-view");
        expect.soft(await background(bib), "Bibliography pane vs desk").toBe(await background(bib.locator(".is-paged")));
        if (info.errors.length) return;
        await read.click();
        await expect(pane).toContainText(prose);
        await shots("read", pane.getByRole("checkbox", { name: "Page view" }));
        await section.click();
        await expect(editor).toContainText(prose);
        await shots("editor", editor);
      });
    }
  }
}

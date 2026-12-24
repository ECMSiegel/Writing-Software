import { expect, test, type Page } from "@playwright/test";
import { create, setPageView } from "./pages-helpers";
import { tabKey } from "./helpers/tab";

// AP-14: the citation card in an APA project shows "In-text" and "Reference" previews and a Narrative toggle;
// in a Chicago project it is exactly as before (Note, Bibliography, Note form, no Narrative).

async function useApa(page: Page) {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  const row = page.locator('[data-setting="research.citationStyle"]');
  await row.scrollIntoViewIfNeeded();
  await row.getByRole("button", { name: "Citation style" }).click();
  await page.getByRole("option", { name: "APA 7", exact: true }).click();
  await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close", exact: true }).click();
}

// The card floats only beside a page in floating mode, in a window wide enough for the margin.
async function openCard(page: Page, title: string, apa: boolean, width = 1600) {
  await page.setViewportSize({ width, height: 1000 });
  await page.addInitScript(() => {
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ floating: true }));
  });
  await create(page, title);
  await setPageView(page, true);
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await editor.pressSequentially("Evidence here.");
  if (apa) await useApa(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  const card = page.locator(".citation-card");
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Enter manually" }).click();
  await card.getByLabel("Authors", { exact: true }).fill("Ada Okafor");
  await card.getByLabel("Title", { exact: true }).fill("Coastal Methods");
  await card.getByLabel("Year", { exact: true }).fill("2019");
  return card;
}

const storedFootnotes = (page: Page) => page.evaluate(() => {
  const key = Object.keys(localStorage).find((name) => name.startsWith("folio.preview.project."))!;
  return JSON.parse(localStorage.getItem(key)!).research.footnotes as { narrative?: boolean }[];
});

test("APA: the card previews In-text and Reference, and Narrative changes the sentence and the record", async ({ page }, testInfo) => {
  const card = await openCard(page, "APA card", true);
  await expect(card.locator(".preview .field-label")).toHaveText(["In-text", "Reference"]);
  await expect(card.locator(".citation-preview").first()).toHaveText("(Okafor, 2019)");
  await expect(card.locator(".citation-preview").nth(1)).toContainText("Okafor, A. (2019).");
  await expect(card.getByText("Bibliography", { exact: true })).toHaveCount(0);

  await card.getByRole("button", { name: "Cite here" }).click();
  await expect(card.getByLabel("Page", { exact: true })).toBeVisible();
  await expect(card.getByText("Note form")).toHaveCount(0);
  await expect(card.getByText("Ibid.")).toHaveCount(0);
  const narrative = card.getByRole("checkbox", { name: "Narrative (Author (year))" });
  await expect(narrative).not.toBeChecked();
  await expect(card.locator(".preview .field-label")).toHaveText(["In-text", "Reference"]);
  await expect(card.locator(".citation-preview").first()).toHaveText("(Okafor, 2019)");
  await page.screenshot({ path: testInfo.outputPath("apa-cited-light.png") });

  await narrative.check();
  await expect(card.locator(".citation-preview").first()).toHaveText("Okafor (2019)");
  await expect.poll(async () => (await storedFootnotes(page))[0]?.narrative).toBe(true);
  await narrative.uncheck();
  await expect(card.locator(".citation-preview").first()).toHaveText("(Okafor, 2019)");
});

test("Chicago: the card is as before", async ({ page }) => {
  const card = await openCard(page, "Chicago card", false);
  await expect(card.locator(".preview .field-label")).toHaveText(["Note", "Bibliography"]);
  await expect(card.getByText("In-text", { exact: true })).toHaveCount(0);
  await card.getByRole("button", { name: "Cite here" }).click();
  await expect(card.getByText("Note form")).toBeVisible();
  await expect(card.getByText("Narrative")).toHaveCount(0);
});

// SHOTS: the APA card in the preview and cited stages, at rest, hovered and keyboard-focused, light and dark,
// with and without Reduce Motion, in both palettes, at 1600 px (the card floats only in a wide margin: at 1280 and
// 900 it does not fit, and a card that is hidden by a resize starts again from "new" when it comes back, so
// those two widths are whole-page pictures of what shows instead). Saved through testInfo.outputPath.
for (const palette of ["Plain", "Color"] as const) {
  test(`SHOTS: the APA card, ${palette} palette`, async ({ page }, testInfo) => {
    const card = await openCard(page, `APA shots ${palette}`, true);
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("tab", { name: "Appearance", exact: true }).click();
    await page.getByRole("group", { name: "Palette" }).getByRole("button", { name: palette, exact: true }).click();
    await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close", exact: true }).click();
    await expect(card).toBeVisible();
    const looks: [string, "light" | "dark", boolean][] = [
      ["light", "light", false], ["dark", "dark", false], ["light-reduce", "light", true], ["dark-reduce", "dark", true],
    ];
    const look = async (scheme: "light" | "dark", reduced: boolean) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: reduced ? "reduce" : "no-preference" });
      await page.waitForTimeout(150);
    };
    const shoot = (name: string, tag: string) => card.screenshot({ path: testInfo.outputPath(`${name}-${palette}-${tag}-1600.png`) });
    for (const [tag, scheme, reduced] of looks) {
      await look(scheme, reduced);
      await shoot("preview-rest", tag);
      await card.getByRole("button", { name: "Cite here" }).hover();
      await shoot("preview-hover-cite", tag);
      await page.mouse.move(0, 0);
    }
    await look("light", false);
    await card.getByRole("button", { name: "Cite here" }).click();
    const narrative = card.getByRole("checkbox", { name: "Narrative (Author (year))" });
    await expect(narrative).toBeVisible();
    for (const [tag, scheme, reduced] of looks) {
      await look(scheme, reduced);
      await card.getByLabel("Page", { exact: true }).focus();
      await shoot("cited-rest", tag);
      await narrative.hover();
      await shoot("cited-hover-narrative", tag);
      await page.mouse.move(0, 0);
      await card.getByLabel("Page", { exact: true }).focus();
      await page.keyboard.press(tabKey(page));
      await expect(narrative).toBeFocused();
      await shoot("cited-focus-narrative", tag);
      await page.keyboard.press("Space");
      await shoot("cited-narrative-on", tag);
      await page.keyboard.press("Space");
    }
    for (const width of [1280, 900]) {
      await page.setViewportSize({ width, height: 1000 });
      for (const scheme of ["light", "dark"] as const) {
        await look(scheme, false);
        await page.screenshot({ path: testInfo.outputPath(`nocard-page-${palette}-${scheme}-${width}.png`) });
      }
    }
  });
}

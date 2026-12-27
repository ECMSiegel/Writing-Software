import { expect, test, type Page } from "@playwright/test";
import { closeSettings, openSettings } from "./helpers/settings";
import { create } from "./pages-helpers";

test.use({ viewport: { width: 1440, height: 900 } });

async function writingSettings(page: Page) {
  await openSettings(page, "Writing");
  return page.locator(".settings-page");
}

async function openProject(page: Page, title: string) {
  await page
    .locator(".project-row")
    .filter({ hasText: title })
    .getByRole("button", { name: title, exact: true })
    .click();
}

test("words typed in the ignore boxes are kept when Escape closes Settings", async ({ page }) => {
  await page.goto("/");
  await create(page, "Kept by Escape");
  for (const [id, words] of [["prose.ignore", "Gandalf"], ["prose.projectIgnore", "mithril"]]) {
    const settings = await writingSettings(page);
    const box = settings.locator(`[data-setting="${id}"] input`);
    await box.fill(words);
    await box.press("Escape"); // the row's tip takes the first one
    await box.press("Escape");
    await expect(settings).toBeHidden();
    await expect((await writingSettings(page)).locator(`[data-setting="${id}"] input`)).toHaveValue(words);
    await closeSettings(page);
  }
});

test("prose options and ignore lists persist and affect the project analysis", async ({
  page,
}) => {
  const title = "Remembered prose options";
  await create(page, title);

  const settings = await writingSettings(page);
  const rules = settings.locator('[data-setting="prose.rules"]');
  await rules.getByRole("checkbox", { name: "Adverbs ending in -ly" }).check();
  await rules.getByRole("checkbox", { name: "Common clichés" }).check();
  await rules
    .getByRole("checkbox", { name: "Repeated sentence openers" })
    .check();
  await settings
    .locator('[data-setting="prose.longSentence"] input')
    .fill("10");
  await settings
    .locator('[data-setting="prose.longSentence"] input')
    .press("Enter");
  await settings.locator('[data-setting="prose.ignore"] input').fill("river");
  await settings.locator('[data-setting="prose.ignore"] input').press("Enter");
  await settings
    .locator('[data-setting="prose.projectIgnore"] input')
    .fill("swiftly");
  await settings
    .locator('[data-setting="prose.projectIgnore"] input')
    .press("Enter");

  await page.reload();
  await openProject(page, title);
  const reopenedSettings = await writingSettings(page);
  const savedRules = reopenedSettings.locator('[data-setting="prose.rules"]');
  await expect(
    savedRules.getByRole("checkbox", { name: "Adverbs ending in -ly" }),
  ).toBeChecked();
  await expect(
    savedRules.getByRole("checkbox", { name: "Common clichés" }),
  ).toBeChecked();
  await expect(
    savedRules.getByRole("checkbox", { name: "Repeated sentence openers" }),
  ).toBeChecked();
  await expect(
    reopenedSettings.locator('[data-setting="prose.longSentence"] input'),
  ).toHaveValue("10");
  await expect(
    reopenedSettings.locator('[data-setting="prose.ignore"] input'),
  ).toHaveValue("river");
  await expect(
    reopenedSettings.locator('[data-setting="prose.projectIgnore"] input'),
  ).toHaveValue("swiftly");

  await closeSettings(page);
  await page.locator(".sidebar .entry-main").first().click();
  const editor = page.getByRole("textbox", {
    name: "Writing editor",
    exact: true,
  });
  await editor.fill(
    "Quickly, the river river moved swiftly. Quickly, it was a blessing in disguise while the river continued to glow.",
  );
  await page.getByRole("button", { name: "Prose check", exact: true }).click();
  await page.getByRole("checkbox", { name: "On", exact: true }).check();
  const issues = page.getByRole("region", { name: "Prose issues" });
  await expect(issues.getByText("6 issues", { exact: true })).toBeVisible();
  await expect(
    issues.getByRole("button", { name: /Possible adverb: swiftly/ }),
  ).toHaveCount(0);
});

const RULE_LABELS = [
  "Repeated words",
  "Possible passive voice",
  "Filler words",
  "Long sentences",
  "Adverbs ending in -ly",
  "Common clichés",
  "Repeated sentence openers",
];

for (const width of [1000]) {
  test(`prose rule boxes sit inside the Settings page at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await create(page, `Prose rule boxes ${width}`);
    const settings = await writingSettings(page);
    const rules = settings.locator('[data-setting="prose.rules"]');
    const pageBox = (await settings.boundingBox())!;
    const problems: string[] = [];
    for (const name of RULE_LABELS) {
      const checkbox = rules.getByRole("checkbox", { name, exact: true });
      const label = checkbox.locator("xpath=ancestor::label[1]");
      for (const [what, target] of [
        ["checkbox", checkbox],
        ["row", label],
      ] as const) {
        const box = (await target.boundingBox())!;
        const inside =
          box.x >= pageBox.x - 0.5 &&
          box.x + box.width <= pageBox.x + pageBox.width + 0.5 &&
          box.x >= 0 &&
          box.x + box.width <= width + 0.5;
        if (!inside) problems.push(`${name} ${what}: x ${Math.round(box.x)}..${Math.round(box.x + box.width)} in page ${Math.round(pageBox.x)}..${Math.round(pageBox.x + pageBox.width)}, viewport ${width}`);
      }
    }
    expect(problems, "rule boxes clipped or outside the page").toEqual([]);
  });
}

import { expect, test, type Page } from "@playwright/test";
import { closeSettings } from "./helpers/settings";

test.use({ viewport: { width: 1440, height: 900 } });

async function create(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
}

async function writingSettings(page: Page) {
  await page
    .locator(".group-title")
    .filter({ hasText: /^Settings$/ })
    .click();
  const settings = page.locator(".settings-page");
  await settings.getByRole("tab", { name: "Writing", exact: true }).click();
  return settings;
}

async function openProject(page: Page, title: string) {
  const projects = page.getByRole("button", {
    name: "Projects",
    exact: true,
  });
  if (await projects.isVisible().catch(() => false)) await projects.click();
  await page
    .locator(".project-row")
    .filter({ hasText: title })
    .getByRole("button", { name: title, exact: true })
    .click();
}

test("prose options and ignore lists persist and affect the project analysis", async ({
  page,
}) => {
  const title = "Remembered prose options";
  await page.goto("/");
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
    issues.getByRole("button", { name: /Possible adverb: Quickly/ }),
  ).toHaveCount(2);
  await expect(
    issues.getByRole("button", { name: /Possible adverb: swiftly/ }),
  ).toHaveCount(0);
  await expect(
    issues.getByRole("button", { name: /Cliché: a blessing in disguise/i }),
  ).toHaveCount(1);
  await expect(
    issues.getByRole("button", { name: /Repeated sentence opener: Quickly/ }),
  ).toHaveCount(1);
  await expect(
    issues.getByRole("button", { name: /Repeated word: Quickly/ }),
  ).toHaveCount(1);
  await expect(
    issues.getByRole("button", { name: /Long sentence: 13 words/ }),
  ).toHaveCount(1);
  await expect(
    issues.getByRole("button", { name: /Repeated word: river/ }),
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

for (const width of [1280, 1000]) {
  test(`prose rule boxes sit inside the Settings page at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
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

const MY40_SHOTS = process.env.MY_SHOTS ? "notes" : "";
for (const scheme of ["light", "dark"] as const) {
  test(`Settings > Writing prose rules screenshot at 1280 px (${scheme})`, async ({ page }, testInfo) => {
    test.skip(!MY40_SHOTS, "set MY_SHOTS to save screenshots");
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");
    await create(page, `Prose rule shots ${scheme}`);
    const settings = await writingSettings(page);
    await settings.locator('[data-setting="prose.rules"]').scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`${MY40_SHOTS}/my40-settings-${scheme}.png`) });
  });
}

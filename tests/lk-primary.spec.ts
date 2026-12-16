import { expect, test, type Page, type TestInfo } from "@playwright/test";

type Scene = { look: string; scheme: "light" | "dark"; palette: "plain" | "color" };
const scenes: Scene[] = [
  { look: "default", scheme: "light", palette: "plain" },
  { look: "default", scheme: "dark", palette: "plain" },
  { look: "paper", scheme: "light", palette: "plain" },
  { look: "sepia", scheme: "light", palette: "plain" },
  { look: "night", scheme: "light", palette: "plain" },
  { look: "night", scheme: "dark", palette: "plain" },
  { look: "high-contrast", scheme: "light", palette: "plain" },
  { look: "high-contrast", scheme: "dark", palette: "plain" },
  { look: "default", scheme: "light", palette: "color" },
  { look: "default", scheme: "dark", palette: "color" },
];
const sizes = [
  { width: 2560, height: 1415 },
  { width: 1240, height: 840 },
];

async function openProjects(page: Page, scene: Scene) {
  await page.emulateMedia({ colorScheme: scene.scheme });
  await page.goto("/");
  await page.evaluate(({ scene }) => {
    const projects = ["Alpha", "Bravo", "Charlie"].map((title, i) => ({
      id: `b000000${i + 1}-0000-4000-8000-00000000000${i + 1}`,
      title,
      createdAt: `2026-01-0${i + 1}T00:00:00.000Z`,
      updatedAt: `2026-01-0${i + 1}T00:00:00.000Z`,
      revision: 1,
      order: [],
      entries: [],
    }));
    for (const project of projects)
      localStorage.setItem(`folio.preview.project.${project.id}`, JSON.stringify(project));
    localStorage.setItem("folio.workspace.settings", JSON.stringify({ "look.id": scene.look }));
    localStorage.setItem("folio.workspace.appearance", JSON.stringify({
      theme: "system", palette: scene.palette,
      sections: { manuscript: "blue", fragments: "green", research: "orange" },
    }));
    localStorage.setItem("folio.workspace.library", JSON.stringify({ sort: "name", reverse: false }));
    localStorage.setItem("folio.preview.library", JSON.stringify({
      version: 1, folders: [], placement: {}, order: {},
    }));
  }, { scene });
  await page.reload();
  await expect(page.locator(".library")).toBeVisible();
  await expect(page.locator(".project-row")).toHaveCount(3);
}

async function primaryContrast(page: Page, selector: string) {
  return page.locator(selector).evaluate((el) => {
    const rgb = (value: string) => {
      const m = value.match(/[\d.]+/g)?.map(Number) ?? [];
      return [m[0] ?? 0, m[1] ?? 0, m[2] ?? 0];
    };
    const lum = (value: string) => {
      const [r, g, b] = rgb(value).map((n) => n / 255).map((n) =>
        n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4,
      );
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const style = getComputedStyle(el);
    const text = style.color;
    const background = style.backgroundColor;
    const [a, b] = [lum(text), lum(background)].sort((x, y) => y - x);
    return { text, background, ratio: (a + 0.05) / (b + 0.05) };
  });
}

async function selectedNameContrast(page: Page) {
  return page.locator('.outline-row[data-selected] .outline-title').first().evaluate((el) => {
    const color = getComputedStyle(el).color;
    let node: Element | null = el;
    let background = "transparent";
    while (node) {
      const value = getComputedStyle(node).backgroundColor;
      const channels = value.match(/[\d.]+/g)?.map(Number) ?? [];
      if (value !== "transparent" && (channels.length < 4 || channels[3] > 0)) {
        background = value;
        break;
      }
      node = node.parentElement;
    }
    const rgb = (value: string) => value.match(/[\d.]+/g)?.slice(0, 3).map(Number) ?? [0, 0, 0];
    const luminance = (value: string) => {
      const [r, g, b] = rgb(value).map((n) => n / 255).map((n) =>
        n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4,
      );
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [a, b] = [luminance(color), luminance(background)].sort((x, y) => y - x);
    return { color, background, ratio: (a + 0.05) / (b + 0.05) };
  });
}

async function picture(page: Page, info: TestInfo, scene: Scene, size: number, state: string) {
  await page.screenshot({
    path: info.outputPath(`${scene.look}-${scene.scheme}-${scene.palette}-${sizes[size].width}-${state}.png`),
    fullPage: true,
  });
}

for (const scene of scenes) {
  test(`primary and selected names: ${scene.look} ${scene.scheme} ${scene.palette}`, async ({ page }, info) => {
    const defaultDark = scene.look === "default" && scene.scheme === "dark" && scene.palette === "plain";
    const color = scene.palette === "color";
    let selectionMeasurement: { color: string; background: string; ratio: number } | undefined;

    for (const [sizeIndex, size] of sizes.entries()) {
      await page.setViewportSize(size);
      await openProjects(page, scene);
      const button = page.getByRole("button", { name: "Start new project", exact: true });

      const resting = await primaryContrast(page, ".library .primary");
      console.log(`LK-2 main-button ${scene.look}/${scene.scheme}/${scene.palette}/${size.width}: ${JSON.stringify(resting)}`);
      if (scene.look === "night" && scene.scheme === "dark" || scene.look === "high-contrast" && scene.scheme === "dark")
        expect(resting.ratio, `${scene.look} ${scene.scheme}: ${JSON.stringify(resting)}`).toBeGreaterThanOrEqual(4.5);
      if (defaultDark) {
        expect(resting.text).toBe("rgb(255, 255, 255)");
        expect(resting.background).toBe("rgb(100, 168, 255)");
      }
      if (scene.palette === "plain" && (scene.look === "night" || scene.look === "high-contrast") && scene.scheme === "light")
        expect(resting.text).toBe("rgb(255, 255, 255)");
      if (color) {
        expect(resting.text).toBe("rgb(255, 255, 255)");
        expect(resting.background).toBe(scene.scheme === "light" ? "rgb(0, 114, 239)" : "rgb(0, 116, 232)");
      }
      await picture(page, info, scene, sizeIndex, "rest");

      await button.hover();
      const hovered = await primaryContrast(page, ".library .primary");
      if (!defaultDark) expect(hovered.ratio).toBeGreaterThanOrEqual(4.5);
      await picture(page, info, scene, sizeIndex, "hover");

      await button.focus();
      const focused = await primaryContrast(page, ".library .primary");
      if (!defaultDark) expect(focused.ratio).toBeGreaterThanOrEqual(4.5);
      await picture(page, info, scene, sizeIndex, "focus");

      const rows = page.locator(".project-row");
      await rows.filter({ hasText: "Alpha" }).locator(".outline-open").click({ modifiers: ["Meta"] });
      await rows.filter({ hasText: "Bravo" }).locator(".outline-open").click({ modifiers: ["Meta"] });
      await expect(page.locator('.outline-row[data-selected] .outline-title')).toHaveCount(2);
      selectionMeasurement = await selectedNameContrast(page);
      expect(selectionMeasurement.color).not.toBe("");
      expect(selectionMeasurement.background).not.toBe("transparent");
      await picture(page, info, scene, sizeIndex, "two-selected");
    }

    console.log(`LK-2 selected-name ${scene.look}/${scene.scheme}/${scene.palette}: ${JSON.stringify(selectionMeasurement)}`);

    if (scene.look === "night" && scene.scheme === "dark" && scene.palette === "plain") {
      await page.getByRole("button", { name: "Start new project", exact: true }).click();
      await page.getByRole("button", { name: "Blank", exact: true }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      const confirm = await primaryContrast(page, '[role="dialog"] .primary');
      expect(confirm.ratio).toBeGreaterThanOrEqual(4.5);
      await picture(page, info, scene, 1, "confirm-dialog");
    }
  });
}

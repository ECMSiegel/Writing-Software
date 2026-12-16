import { expect, test, type Page } from "@playwright/test";

// TB-9: The font menu's checked row (even when low in a long list) must lie whole inside the menu's visible rect.

async function setupLowFont(page: Page, title: string) {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("tb9-seeded")) {
      localStorage.setItem(
        "folio.recentFonts",
        JSON.stringify(["Arial", "Georgia", "Verdana", "Helvetica"]),
      );
      sessionStorage.setItem("tb9-seeded", "1");
    }
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();

  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Sample text for font menu check.");
  await editor.press("ControlOrMeta+a");
  // Set Courier New (the last row in the built-in list) without adding it to Recent,
  // so its only checked row sits at the bottom of the >320px list.
  await editor.evaluate((element: HTMLElement & { editor?: { chain: () => any } }) =>
    element.editor?.chain().focus().setMark("textFormat", { fontFamily: "Courier New" }).run(),
  );
  await editor.locator("p").first().click();
}

async function measureCheckedRow(page: Page) {
  const fontBtn = page.getByRole("button", { name: "Font family", exact: true });
  await fontBtn.click();
  const menu = page.getByRole("listbox", { name: "Font family" });
  await expect(menu).toBeVisible();
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
  return menu.evaluate((el) => {
    const mb = el.getBoundingClientRect();
    const visTop = mb.top + el.clientTop;
    const visBottom = visTop + el.clientHeight;
    const checked = el.querySelector<HTMLElement>('[role="option"][aria-selected="true"]');
    const cb = checked?.getBoundingClientRect();
    return {
      text: checked?.textContent?.trim() ?? "",
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
      scrollTop: el.scrollTop,
      visTop,
      visBottom,
      rowTop: cb?.top ?? -1,
      rowBottom: cb?.bottom ?? -1,
    };
  });
}

for (const size of [
  { width: 1280, height: 800 },
  { width: 862, height: 500 },
] as const) {
  test(`TB-9: checked low row lies whole inside the font menu at ${size.width} x ${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await setupLowFont(page, `TB9 ${size.width}`);
    const m = await measureCheckedRow(page);
    console.log(
      `TB9_MEASURE ${size.width}x${size.height}: text="${m.text}" scrollH=${m.scrollHeight} clientH=${m.clientHeight} scrollTop=${m.scrollTop} vis=[${m.visTop.toFixed(1)},${m.visBottom.toFixed(1)}] row=[${m.rowTop.toFixed(1)},${m.rowBottom.toFixed(1)}]`,
    );
    expect(m.text).toBe("Courier New");
    expect(m.scrollHeight, "font menu overflows and scrolls").toBeGreaterThan(m.clientHeight);
    expect(m.rowTop, `row top ${m.rowTop} >= menu visTop ${m.visTop}`).toBeGreaterThanOrEqual(m.visTop - 0.5);
    expect(m.rowBottom, `row bottom ${m.rowBottom} <= menu visBottom ${m.visBottom}`).toBeLessThanOrEqual(
      m.visBottom + 0.5,
    );
  });
}

test("TB-9 shots: font menu open on a low row at 2560 x 1415, light and dark", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await setupLowFont(page, "TB9 shots");
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await measureCheckedRow(page);
    await page.mouse.move(0, 0);
    await page.screenshot({
      path: testInfo.outputPath(`tb9-font-menu-2560x1415-${scheme}.png`),
      animations: "disabled",
    });
    await page.keyboard.press("Escape");
  }
});

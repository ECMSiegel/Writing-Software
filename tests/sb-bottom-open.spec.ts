import { test, expect, type Page } from "@playwright/test";

// SB-6: the bottom rows' open look, measured. Written look (design-system "Sidebar selection"):
// Read and History keep their own look -- 500 at rest, 600 when their page is open, in the
// normal text colour in Plain and the tint in Color -- and are never lit by data-open. Settings is a
// popover, so it looks the same with the popover open as at rest.

type Reading = { weight: string; color: string; shadow: string };
type Palette = "plain" | "color";

async function start(page: Page, palette: Palette) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  if (palette === "color") {
    await page.addInitScript(() =>
      localStorage.setItem(
        "folio.workspace.appearance",
        JSON.stringify({
          theme: "system",
          palette: "color",
          sections: { manuscript: "blue", fragments: "green", research: "orange" },
        }),
      ),
    );
  }
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(`Bottom open ${palette}`);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  if (palette === "color") await expect(page.locator("html")).toHaveAttribute("data-palette", "color");
  else await expect(page.locator("html")).not.toHaveAttribute("data-palette", /.*/);
}

/** Pointer away and focus off the rows, so the shared hover/focus emphasis is not read as the open look. */
async function readRow(page: Page, id: string) {
  await page.mouse.move(0, 0);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  return page.evaluate((groupId) => {
    const group = document.querySelector(`.sidebar-bottom-groups .sidebar-group[data-group="${groupId}"]`) as HTMLElement;
    const title = group.querySelector(".group-title") as HTMLElement;
    const probe = (value: string) => {
      const el = document.createElement("span");
      el.style.color = value;
      group.appendChild(el);
      const colour = getComputedStyle(el).color;
      el.remove();
      return colour;
    };
    const cs = getComputedStyle(title);
    return {
      reading: { weight: cs.fontWeight, color: cs.color, shadow: cs.textShadow } as Reading,
      text: probe("var(--text)"),
      muted: probe("var(--muted)"),
      tint: probe("var(--tint)"),
      dataOpen: group.hasAttribute("data-open"),
    };
  }, id);
}

for (const palette of ["plain", "color"] as const) {
  test(`bottom rows keep their own open look (${palette})`, async ({ page }, testInfo) => {
    await start(page, palette);
    const table: string[] = [];
    for (const id of ["read", "history"]) { // Comments is a switch, not a page (tests/cv-row.spec.ts)
      const rest = await readRow(page, id);
      await page
        .locator(`.sidebar-bottom-groups .sidebar-group[data-group="${id}"] .group-title`)
        .click();
      await expect(
        page.locator(`.sidebar-bottom-groups .sidebar-group[data-group="${id}"] .group-title.selected`),
      ).toHaveCount(1);
      const open = await readRow(page, id);
      table.push(
        `${palette} ${id}: rest ${JSON.stringify(rest.reading)} | open ${JSON.stringify(open.reading)} | text ${open.text} muted ${open.muted} tint ${open.tint}`,
      );
      expect(rest.reading.weight, `${id} rest weight`).toBe("500");
      expect(rest.reading.shadow, `${id} rest shadow`).toBe("none");
      expect(open.reading.weight, `${id} open weight`).toBe("600");
      expect(open.reading.shadow, `${id} open shadow`).toBe("none");
      expect(open.reading.color, `${id} open colour`).toBe(palette === "color" ? open.tint : open.text);
      expect(rest.dataOpen, `${id} rest data-open`).toBe(false);
      expect(open.dataOpen, `${id} open data-open`).toBe(false);
      await expect(page.locator(".sidebar-bottom-groups .sidebar-group[data-open]")).toHaveCount(0);
      // Back to the manuscript so the next row starts from the same state.
      await page
        .locator('.sidebar-group[data-group="manuscript"] .entry-row .entry-main')
        .first()
        .click();
    }
    const settingsRest = await readRow(page, "settings");
    await page
      .locator('.sidebar-bottom-groups .sidebar-group[data-group="settings"] .group-title')
      .click();
    await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
    const settingsOpen = await readRow(page, "settings");
    table.push(
      `${palette} settings: rest ${JSON.stringify(settingsRest.reading)} | popover open ${JSON.stringify(settingsOpen.reading)} | text ${settingsOpen.text} tint ${settingsOpen.tint}`,
    );
    expect(settingsOpen.reading).toEqual(settingsRest.reading);
    expect(settingsOpen.reading.weight).toBe("500");
    expect(settingsOpen.reading.shadow).toBe("none");
    expect(settingsOpen.dataOpen).toBe(false);
    await testInfo.attach("table", { body: table.join("\n"), contentType: "text/plain" });
    console.log(table.join("\n"));
  });
}

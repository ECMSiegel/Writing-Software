import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// SB-5: A 1 px --line rule above the first bottom row (Read manuscript by default),
// inset by --edge like rows 1 and 2; Settings (row 3) keeps its edge-to-edge rule;
// in floating mode all four rules are transparent and the floating sidebar stays unboxed.

async function seedSidebar(page: Page, floating: boolean, palette: "plain" | "color" = "plain") {
  await page.addInitScript(
    ({ fl, pal }) => {
      localStorage.setItem(
        "folio.workspace.sidebar",
        JSON.stringify({ width: 280, pinned: true, hover: false, floating: fl }),
      );
      localStorage.setItem(
        "folio.workspace.appearance",
        JSON.stringify({
          theme: "system",
          palette: pal,
          sections: { manuscript: "blue", fragments: "green", research: "orange" },
        }),
      );
    },
    { fl: floating, pal: palette },
  );
}

async function resolveLineToken(page: Page): Promise<string> {
  return page.evaluate(() => {
    const probe = document.createElement("span");
    probe.style.color = "var(--line)";
    document.body.appendChild(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  });
}

test("SB-5: docked at 1240 x 840, row 0 has a 1 px --line top border inset like rows 1-2 and row 3 keeps its edge-to-edge rule", async ({
  page,
}) => {
  await seedSidebar(page, false, "plain");
  await page.setViewportSize({ width: 1240, height: 840 });
  await create(page, "SB5 docked");

  const lineColor = await resolveLineToken(page);
  const rows = await page.locator(".sidebar-bottom-groups > .sidebar-group").evaluateAll((els) =>
    els.map((el) => {
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return {
        borderTopWidth: cs.borderTopWidth,
        borderTopColor: cs.borderTopColor,
        left: Number(r.left.toFixed(1)),
        right: Number(r.right.toFixed(1)),
      };
    }),
  );
  console.log("SB5_DOCKED_ROWS:", JSON.stringify({ lineColor, rows }));
  expect(rows).toHaveLength(4);

  // Row 0 has a 1 px top border in --line.
  expect(rows[0].borderTopWidth, "row 0 border-top-width").toBe("1px");
  expect(rows[0].borderTopColor, "row 0 border-top-color").toBe(lineColor);

  // Rows 0, 1, 2 share the same inset left and right edges (16 px --edge inside 280 px sidebar).
  for (const i of [0, 1, 2] as const) {
    expect(Math.abs(rows[i].left - rows[0].left)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(rows[i].right - rows[0].right)).toBeLessThanOrEqual(0.5);
    expect(rows[i].borderTopWidth).toBe("1px");
    expect(rows[i].borderTopColor).toBe(lineColor);
  }
  expect(rows[0].left).toBeGreaterThan(rows[3].left);
  expect(rows[0].right).toBeLessThan(rows[3].right);

  // Row 3 (Settings) keeps its untouched edge-to-edge border and bounds (left=0, right=279 inside 280px sidebar with 1px right border).
  expect(rows[3].borderTopWidth).toBe("1px");
  expect(rows[3].borderTopColor).toBe(lineColor);
  expect(rows[3].left).toBe(0);
  expect(rows[3].right).toBe(279);
});

test("SB-5: floating at 1600 x 900, all four bottom rules are 1 px transparent and the floating sidebar is unboxed", async ({
  page,
}) => {
  await seedSidebar(page, true, "plain");
  await page.setViewportSize({ width: 1600, height: 900 });
  await create(page, "SB5 floating");

  await expect(page.locator(".sidebar-shell.is-floating")).toBeVisible();
  const rows = await page.locator(".sidebar-bottom-groups > .sidebar-group").evaluateAll((els) =>
    els.map((el) => {
      const cs = getComputedStyle(el);
      return {
        borderTopWidth: cs.borderTopWidth,
        borderTopColor: cs.borderTopColor,
      };
    }),
  );
  expect(rows).toHaveLength(4);
  for (const [idx, row] of rows.entries()) {
    expect(row.borderTopWidth, `floating row ${idx} border-top-width`).toBe("1px");
    expect(row.borderTopColor, `floating row ${idx} border-top-color`).toBe("rgba(0, 0, 0, 0)");
  }

  // Unboxed floating margin (review scene "Floating").
  const shellStyles = await page.locator(".sidebar-shell.is-floating").evaluate((shell) => {
    const scs = getComputedStyle(shell);
    const sb = shell.querySelector<HTMLElement>(".sidebar")!;
    const sbcs = getComputedStyle(sb);
    return {
      shellBg: scs.backgroundColor,
      shellBorder: scs.borderTopWidth,
      shellShadow: scs.boxShadow,
      sidebarBg: sbcs.backgroundColor,
      sidebarBorder: sbcs.borderTopWidth,
      sidebarShadow: sbcs.boxShadow,
    };
  });
  expect(shellStyles.shellBg).toBe("rgba(0, 0, 0, 0)");
  expect(shellStyles.shellBorder).toBe("0px");
  expect(shellStyles.shellShadow).toBe("none");
  expect(shellStyles.sidebarBg).toBe("rgba(0, 0, 0, 0)");
  expect(shellStyles.sidebarBorder).toBe("0px");
  expect(shellStyles.sidebarShadow).toBe("none");
});

test("SB-5 shots: 2560 (docked + floating + floating note peek), 1240, 862, light/dark, Plain/Color", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await create(page, "SB5 shots");
  await page.evaluate(() => localStorage.setItem("personal-word.restoreTabs", "true"));

  const applyPrefs = async (floating: boolean, palette: "plain" | "color") => {
    await page.evaluate(
      ({ fl, pal }) => {
        localStorage.setItem(
          "folio.workspace.sidebar",
          JSON.stringify({ width: 280, pinned: true, hover: false, floating: fl }),
        );
        localStorage.setItem(
          "folio.workspace.appearance",
          JSON.stringify({
            theme: "system",
            palette: pal,
            sections: { manuscript: "blue", fragments: "green", research: "orange" },
          }),
        );
      },
      { fl: floating, pal: palette },
    );
    await page.reload();
  };

  for (const palette of ["plain", "color"] as const) {
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });

      // 2560 x 1415 docked
      await page.setViewportSize({ width: 2560, height: 1415 });
      await applyPrefs(false, palette);
      await page.mouse.move(0, 0);
      await page.screenshot({
        path: testInfo.outputPath(`sb5-2560-docked-${palette}-${scheme}.png`),
        animations: "disabled",
      });

      // 1240 x 840 docked
      await page.setViewportSize({ width: 1240, height: 840 });
      await page.mouse.move(0, 0);
      await page.screenshot({
        path: testInfo.outputPath(`sb5-1240-docked-${palette}-${scheme}.png`),
        animations: "disabled",
      });

      // 862 x 682 docked (show sidebar if tucked so bottom rows are visible)
      await page.setViewportSize({ width: 862, height: 682 });
      const toggle = page.getByRole("button", { name: "Toggle sidebar", exact: true });
      if (await toggle.isVisible().catch(() => false)) {
        await toggle.click();
      }
      await page.mouse.move(0, 0);
      await page.screenshot({
        path: testInfo.outputPath(`sb5-862-docked-${palette}-${scheme}.png`),
        animations: "disabled",
      });

      // 2560 x 1415 floating
      await page.setViewportSize({ width: 2560, height: 1415 });
      await applyPrefs(true, palette);
      await expect(page.locator(".sidebar-shell.is-floating")).toBeVisible();
      await page.mouse.move(0, 0);
      await page.screenshot({
        path: testInfo.outputPath(`sb5-2560-floating-${palette}-${scheme}.png`),
        animations: "disabled",
      });
    }
  }

  // Review scene "Floating layout": 2560 x 1415 floating with a footnote's note peek open (WS-10's peek).
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 2560, height: 1415 });
  await applyPrefs(true, "plain");
  await expect(page.locator(".sidebar-shell.is-floating")).toBeVisible();
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.fill("Opening sentence with a footnote.");
  await page.locator('.sidebar-group[data-group="research"] .group-title').click();
  // RS-8 (RS-D15): after Cite here the card is named "Edit citation".
  const card = page.getByRole("dialog", { name: /^(Add a|Edit) citation$/ });
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Enter manually", exact: true }).click();
  await page.keyboard.type("Charles Yu");
  await card.getByRole("button", { name: "Cite here", exact: true }).click();
  await card.getByRole("button", { name: "Done", exact: true }).click();
  await expect(card).toHaveCount(0);
  await editor.locator("[data-footnote-id]").first().hover();
  await expect(page.locator(".note-peek")).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("sb5-2560-floating-note-peek-light.png"),
    animations: "disabled",
  });
});

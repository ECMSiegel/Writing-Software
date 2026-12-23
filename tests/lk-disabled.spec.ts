import { expect, test, type Locator, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { openSettings } from "./helpers/settings";
import { textPdf } from "../src/research/pdf/testPdfs";

// LK-3: Disabled controls use --disabled-opacity: 0.65 (coordinator ruling on Q077) and the Research panel's
// disabled Look up button has no fill (transparent background, muted text, 1 px --line inset outline).

type LookCase = {
  look: string;
  scheme: "light" | "dark";
  palette?: "plain" | "color";
  label: string;
};

const LOOKS: LookCase[] = [
  { look: "default", scheme: "light", label: "default-light" },
  { look: "default", scheme: "dark", label: "default-dark" },
  { look: "paper", scheme: "light", label: "paper-light" },
  { look: "sepia", scheme: "light", label: "sepia-light" },
  { look: "night", scheme: "light", label: "night-light" },
  { look: "night", scheme: "dark", label: "night-dark" },
  { look: "high-contrast", scheme: "light", label: "high-contrast-light" },
  { look: "high-contrast", scheme: "dark", label: "high-contrast-dark" },
];

const COMPACT_LOOKS: LookCase[] = [
  ...LOOKS,
  { look: "default", scheme: "light", palette: "color", label: "color-light" },
];

async function applyLookAndPalette(page: Page, c: LookCase) {
  await page.emulateMedia({ colorScheme: c.scheme });
  await page.addInitScript(({ look, palette }) => {
    localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...({ "look.id": look }) }));
    if (palette === "color") {
      localStorage.setItem("folio.workspace.appearance", JSON.stringify({
        theme: "system",
        palette: "color",
        sections: { manuscript: "blue", fragments: "green", research: "orange" },
      }));
    }
  }, { look: c.look, palette: c.palette ?? "plain" });
}

async function effectiveContrast(locator: Locator, backgroundLocator?: Locator) {
  const bgColor = backgroundLocator
    ? await backgroundLocator.evaluate((el) => {
        let node: Element | null = el;
        while (node) {
          const bg = getComputedStyle(node).backgroundColor;
          const m = bg.match(/[\d.]+/g)?.map(Number) ?? [];
          if (bg !== "transparent" && (m.length < 4 || m[3] > 0)) return bg;
          node = node.parentElement;
        }
        return "rgb(255, 255, 255)";
      })
    : null;

  return locator.evaluate((el, forcedBg) => {
    const parse = (c: string) => {
      const m = c.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 1];
      return [m[0] ?? 0, m[1] ?? 0, m[2] ?? 0, m.length >= 4 ? m[3] : 1] as const;
    };
    const findBg = (start: Element | null): string => {
      let node: Element | null = start;
      while (node) {
        const bg = getComputedStyle(node).backgroundColor;
        const [, , , a] = parse(bg);
        if (bg !== "transparent" && a > 0) return bg;
        node = node.parentElement;
      }
      return "rgb(255, 255, 255)";
    };
    const style = getComputedStyle(el);
    const opacity = parseFloat(style.opacity || "1");
    const [fr, fg, fb, fa] = parse(style.color);
    const [ownR, ownG, ownB, ownA] = parse(style.backgroundColor);
    const parentBgStr = forcedBg ?? findBg(el.parentElement);
    const [pr, pg, pb] = parse(parentBgStr);
    // Group opacity composites the element (its own bg + text) over its parent surface.
    const effBgR = ownA > 0 ? ownR * (ownA * opacity) + pr * (1 - ownA * opacity) : pr;
    const effBgG = ownA > 0 ? ownG * (ownA * opacity) + pg * (1 - ownA * opacity) : pg;
    const effBgB = ownA > 0 ? ownB * (ownA * opacity) + pb * (1 - ownA * opacity) : pb;
    const fgOverOwnR = ownA > 0 ? fr * fa + ownR * (1 - fa) : fr;
    const fgOverOwnG = ownA > 0 ? fg * fa + ownG * (1 - fa) : fg;
    const fgOverOwnB = ownA > 0 ? fb * fa + ownB * (1 - fa) : fb;
    const fgAlpha = ownA > 0 ? opacity : Math.min(1, Math.max(0, fa * opacity));
    const r = fgOverOwnR * fgAlpha + pr * (1 - fgAlpha);
    const g = fgOverOwnG * fgAlpha + pg * (1 - fgAlpha);
    const b = fgOverOwnB * fgAlpha + pb * (1 - fgAlpha);
    const lum = (rr: number, gg: number, bb2: number) => {
      const [lr, lg, lb] = [rr, gg, bb2].map((n) => n / 255).map((n) =>
        n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4,
      );
      return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
    };
    const l1 = lum(r, g, b);
    const l2 = lum(effBgR, effBgG, effBgB);
    const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
    return {
      ratio: Number(((hi + 0.05) / (lo + 0.05)).toFixed(2)),
      opacity,
      color: style.color,
      backgroundColor: style.backgroundColor,
      resolvedBg: parentBgStr,
    };
  }, bgColor);
}

async function openResearch(page: Page) {
  const panel = page.locator(".research-panel");
  if (!(await panel.isVisible())) {
    const toggle = page.getByRole("button", { name: "Toggle sidebar", exact: true });
    const heading = page.locator(".group-title").filter({ hasText: /^Research$/ });
    if (!(await heading.isVisible()) && (await toggle.isVisible())) await toggle.click();
    await heading.click();
    await expect(panel).toBeVisible();
  }
  return panel;
}

async function resizeResearchToMin(page: Page) {
  const resizer = page.getByRole("separator", { name: "Resize side panel" });
  await expect(resizer).toBeVisible();
  await resizer.focus();
  for (let i = 0; i < 12; i++) {
    const now = Number(await resizer.getAttribute("aria-valuenow"));
    if (now <= 260) break;
    await page.keyboard.press("ArrowRight");
  }
  await expect(resizer).toHaveAttribute("aria-valuenow", "260");
}

test("LK-3: disabled Look up is transparent with >= 2.4 contrast across all looks, and toolbar Undo is 0.65 opacity", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const c of LOOKS) {
    await applyLookAndPalette(page, c);
    await page.goto("/");
    await create(page, `LK3 ${c.label}`);
    const panel = await openResearch(page);
    const lookup = panel.getByRole("button", { name: "Look up", exact: true });
    await expect(lookup).toBeDisabled();

    const m = await effectiveContrast(lookup, panel);
    console.log(`LK3-LOOKUP ${c.label} ratio=${m.ratio} opacity=${m.opacity} bg=${m.backgroundColor}`);
    expect(m.backgroundColor, `${c.label} Look up background is transparent`).toMatch(/rgba\(0,\s*0,\s*0,\s*0\)|transparent/);
    expect(m.ratio, `${c.label} Look up effective contrast >= 2.4`).toBeGreaterThanOrEqual(2.4);
    expect(m.opacity, `${c.label} Look up opacity is 0.65`).toBeCloseTo(0.65, 2);

    if (c.label === "default-light") {
      const undo = page.getByRole("toolbar", { name: "Formatting" }).getByRole("button", { name: /^Undo/ }).first();
      await expect(undo).toBeDisabled();
      expect(Number(await undo.evaluate((el) => getComputedStyle(el).opacity))).toBeCloseTo(0.65, 2);
      const bold = page.getByRole("toolbar", { name: "Formatting" }).getByRole("button", { name: /^Bold/ }).first();
      await expect(bold).toBeEnabled();
      expect(Number(await bold.evaluate((el) => getComputedStyle(el).opacity))).toBeCloseTo(1, 2);
    }
  }
});

test("LK-3: compact 260 px Research panel ratios across looks and close/reopen round trip", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  for (const c of COMPACT_LOOKS) {
    await applyLookAndPalette(page, c);
    await page.goto("/");
    await create(page, `LK3 compact ${c.label}`);
    const panel = await openResearch(page);

    // Create one source so an open source is shown in the panel.
    await panel.getByRole("button", { name: "Enter manually", exact: true }).click();
    const titleField = panel.getByLabel("Title", { exact: true });
    await expect(titleField).toBeVisible();
    await titleField.fill("Compact Source");
    await resizeResearchToMin(page);

    // Measure (i) field label vs panel, (ii) typed value in lookup field vs field bg, (iii) disabled Look up, (iv) open source name.
    const fieldLabel = panel.locator("label").filter({ hasText: /^Title$/ }).first();
    const lookupInput = panel.getByRole("textbox", { name: "DOI, ISBN, or web address" });
    await lookupInput.fill("10.1000/xyz123");
    const typedRatio = await effectiveContrast(lookupInput);
    await lookupInput.fill("");
    const lookupBtn = panel.getByRole("button", { name: "Look up", exact: true });
    await expect(lookupBtn).toBeDisabled();

    const labelRatio = await effectiveContrast(fieldLabel, panel);
    const lookupRatio = await effectiveContrast(lookupBtn, panel);
    // Open source name: use panel header title if RS-12 landed, else the active source button/title.
    const sourceNameLoc = panel.locator(".research-panel-header, .source-item.is-selected, .source-item button").first();
    const sourceNameRatio = await effectiveContrast(sourceNameLoc, panel);

    console.log(
      `LK3-COMPACT ${c.label} label=${labelRatio.ratio} typed=${typedRatio.ratio} lookup=${lookupRatio.ratio} source=${sourceNameRatio.ratio}`,
    );
    expect(labelRatio.ratio).toBeGreaterThan(0);
    expect(typedRatio.ratio).toBeGreaterThan(0);
    expect(lookupRatio.ratio, `${c.label} compact Look up >= 2.4`).toBeGreaterThanOrEqual(2.4);
    expect(sourceNameRatio.ratio).toBeGreaterThan(0);

    if (c.label === "default-light") {
      // Round trip (R6): close and reopen the panel; source and ratios stay the same.
      await page.getByRole("button", { name: "Close research", exact: true }).click();
      await expect(panel).toHaveCount(0);
      await openResearch(page);
      const sourceBtn = panel.getByRole("button", { name: /Compact Source/i }).first();
      await expect(sourceBtn).toBeVisible();
      if (!(await panel.getByLabel("Title", { exact: true }).isVisible())) await sourceBtn.click();
      await expect(panel.getByLabel("Title", { exact: true })).toHaveValue("Compact Source");
      const afterLookup = await effectiveContrast(panel.getByRole("button", { name: "Look up", exact: true }), panel);
      expect(afterLookup.ratio).toBeGreaterThanOrEqual(2.4);

      // Compact 850 x 600 screenshot.
      await page.setViewportSize({ width: 850, height: 600 });
      await page.screenshot({ path: testInfo.outputPath("lk3-compact-850x600-default-light.png") });
      await page.setViewportSize({ width: 1240, height: 840 });
    }
  }
});

test("LK-3 shots: 2560 and 1240 across looks and disabled surfaces (a) to (i)", async ({
  page,
}, testInfo) => {
  // (a) Research lookup row across looks at 2560 x 1415 first, then 1240 x 840 (disabled vs enabled).
  for (const size of [{ width: 2560, height: 1415 }, { width: 1240, height: 840 }] as const) {
    await page.setViewportSize(size);
    for (const c of LOOKS) {
      await applyLookAndPalette(page, c);
      await page.goto("/");
      await create(page, `LK3 shot ${c.label} ${size.width}`);
      const panel = await openResearch(page);
      const lookup = panel.getByRole("button", { name: "Look up", exact: true });
      await expect(lookup).toBeDisabled();
      await page.screenshot({ path: testInfo.outputPath(`lk3-a-lookup-disabled-${c.label}-${size.width}.png`) });
      if (size.width === 1240 && (c.label === "default-light" || c.label === "default-dark" || c.label === "high-contrast-dark")) {
        await panel.getByRole("textbox", { name: "DOI, ISBN, or web address" }).fill("10.1000/test");
        await expect(lookup).toBeEnabled();
        await page.screenshot({ path: testInfo.outputPath(`lk3-a-lookup-enabled-${c.label}-${size.width}.png`) });
      }
    }
  }

  // (b)-(g), (i): Default light and dark at 1240 x 840 showing each surface --disabled-opacity reaches.
  await page.setViewportSize({ width: 1240, height: 840 });
  for (const scheme of ["light", "dark"] as const) {
    await applyLookAndPalette(page, { look: "default", scheme, label: `default-${scheme}` });
    await page.goto("/");
    await create(page, `LK3 surfaces ${scheme}`);

    // (a) Citation card's Look up button (floating mode at 2560 x 1415).
    await page.setViewportSize({ width: 2560, height: 1415 });
    await page.goto("/");
    await page.evaluate(() => {
      localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ width: 270, pinned: true, hover: false, floating: true }));
    });
    await page.reload();
    await create(page, `LK3 card ${scheme}`);
    await page.locator('.sidebar-group[data-group="research"] .group-title').click();
    const card = page.getByRole("dialog", { name: "Add a citation" });
    await expect(card).toBeVisible();
    const cardLookup = card.getByRole("button", { name: "Look up", exact: true });
    await expect(cardLookup).toBeDisabled();
    const cardM = await effectiveContrast(cardLookup, card);
    console.log(`LK3-SURFACE (a) citation-card-lookup ${scheme} ratio=${cardM.ratio} opacity=${cardM.opacity}`);
    await card.screenshot({ path: testInfo.outputPath(`lk3-a-citation-card-${scheme}.png`), animations: "disabled" });
    await page.keyboard.press("Escape");

    // Reset floating off for 1240 x 840 surface captures.
    await page.evaluate(() => {
      localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ width: 270, pinned: true, hover: false, floating: false }));
    });
    await page.setViewportSize({ width: 1240, height: 840 });
    await page.goto("/");
    await create(page, `LK3 surfaces ${scheme}`);

    // (b) & (i) Formatting bar: Undo/Redo disabled, Extract disabled.
    const bar = page.getByRole("toolbar", { name: "Formatting" });
    const undo = bar.getByRole("button", { name: /^Undo/ }).first();
    const undoM = await effectiveContrast(undo, bar);
    console.log(`LK3-SURFACE (b)/(i) toolbar-undo ${scheme} ratio=${undoM.ratio} opacity=${undoM.opacity}`);
    await bar.screenshot({ path: testInfo.outputPath(`lk3-bi-toolbar-${scheme}.png`) });

    // (c) Menu with a disabled row: sidebar right-click menu on the only section (Delete section disabled or Move up disabled).
    const firstRow = page.locator(".sidebar .entry-row").first();
    await firstRow.click({ button: "right" });
    const menu = page.locator('[role="menu"]').first();
    if (await menu.isVisible()) {
      const disabledItem = menu.locator('[aria-disabled="true"], button:disabled').first();
      if (await disabledItem.isVisible()) {
        const cM = await effectiveContrast(disabledItem, menu);
        console.log(`LK3-SURFACE (c) menu-disabled ${scheme} ratio=${cM.ratio} opacity=${cM.opacity}`);
      }
      await menu.screenshot({ path: testInfo.outputPath(`lk3-c-menu-${scheme}.png`) });
      await page.keyboard.press("Escape");
    }

    // (d) Dialog with disabled confirm button: Take snapshot with empty name (also save a snapshot for (f)).
    await page.getByRole("textbox", { name: "Writing editor", exact: true }).fill("Draft line for history slider.");
    await page.getByRole("button", { name: "Snapshot", exact: true }).click();
    const snapDialog = page.getByRole("dialog", { name: /Take snapshot/i });
    await expect(snapDialog).toBeVisible();
    const nameInput = snapDialog.locator("input").first();
    await nameInput.fill("");
    const disabledConfirm = snapDialog.locator("button:disabled").first();
    await expect(disabledConfirm).toBeVisible();
    const dM = await effectiveContrast(disabledConfirm, snapDialog);
    console.log(`LK3-SURFACE (d) snapshot-dialog ${scheme} ratio=${dM.ratio} opacity=${dM.opacity}`);
    await snapDialog.screenshot({ path: testInfo.outputPath(`lk3-d-dialog-${scheme}.png`) });
    // Create one snapshot so History (f) has a timeline slider with a disabled end button.
    await nameInput.fill("Snapshot 1");
    await snapDialog.locator("button.button-primary, button[type='submit']").first().click();
    await expect(snapDialog).toHaveCount(0);

    // (e) Editor Find bar with no match (disabled previous/next).
    await page.locator(".ProseMirror").first().click();
    await page.keyboard.press("Meta+f");
    const findBar = page.locator(".find-bar").first();
    await expect(findBar).toBeVisible();
    const findInput = findBar.locator("input").first();
    await findInput.fill("zzzz-no-match-xyz");
    const editorFindDisabled = findBar.locator("button:disabled").first();
    await expect(editorFindDisabled).toBeVisible();
    const eEditorM = await effectiveContrast(editorFindDisabled, findBar);
    console.log(`LK3-SURFACE (e) editor-find-bar ${scheme} ratio=${eEditorM.ratio} opacity=${eEditorM.opacity}`);
    await findBar.screenshot({ path: testInfo.outputPath(`lk3-e-find-${scheme}.png`) });
    await page.keyboard.press("Escape");

    // (e) PDF Find bar with no match (disabled previous/next).
    const pdfBytes = Buffer.from(await textPdf([["Loose paper page one"]]));
    const researchPanel = await openResearch(page);
    await researchPanel.locator('input[type="file"][aria-label="PDF file"]').setInputFiles({
      name: "LK3 Sample.pdf",
      mimeType: "application/pdf",
      buffer: pdfBytes,
    });
    await expect(researchPanel.locator(".pdf-item")).toHaveCount(1);
    await researchPanel.locator(".pdf-item").getByRole("button", { name: "Open beside" }).click();
    const pdfFind = page.locator(".pdf-find").first();
    await expect(pdfFind).toBeVisible();
    await pdfFind.locator(".pdf-find-input").fill("zzzz-no-match-xyz");
    await pdfFind.locator(".pdf-find-input").press("Enter");
    const pdfFindDisabled = pdfFind.locator("button:disabled").first();
    await expect(pdfFindDisabled).toBeVisible();
    const ePdfM = await effectiveContrast(pdfFindDisabled, pdfFind);
    console.log(`LK3-SURFACE (e) pdf-find-bar ${scheme} ratio=${ePdfM.ratio} opacity=${ePdfM.opacity}`);
    await pdfFind.screenshot({ path: testInfo.outputPath(`lk3-e-pdf-find-${scheme}.png`) });
    const closeResearch = page.getByRole("button", { name: "Close research", exact: true });
    if (await closeResearch.isVisible().catch(() => false)) await closeResearch.click();

    // (f) History slider buttons at an end (Recovery history tab with a saved revision).
    const closeRight = page.getByRole("button", { name: "Close right pane", exact: true });
    if (await closeRight.isVisible().catch(() => false)) await closeRight.click();
    const historyTrigger = page.locator(".group-title").filter({ hasText: /Snapshots & history/ });
    if (!(await historyTrigger.isVisible().catch(() => false))) {
      const toggle = page.getByRole("button", { name: "Toggle sidebar" });
      if (await toggle.isVisible().catch(() => false)) await toggle.click();
    }
    await historyTrigger.click();
    await expect(page.getByRole("heading", { name: "Snapshots & history" })).toBeVisible();
    await page.getByRole("button", { name: "Recovery history", exact: true }).click();
    const historyAside = page.locator("aside").filter({ has: page.getByRole("heading", { name: "Snapshots & history" }) }).first();
    await expect(historyAside.locator(".time-slider")).toBeVisible();
    const sliderDisabled = historyAside.locator("button:disabled, [aria-disabled='true']").first();
    if (await sliderDisabled.count()) {
      const fM = await effectiveContrast(sliderDisabled, historyAside);
      console.log(`LK3-SURFACE (f) history-slider ${scheme} ratio=${fM.ratio} opacity=${fM.opacity}`);
    } else {
      const compareBtn = historyAside.getByRole("button", { name: "Compare", exact: true });
      const fM = await effectiveContrast(compareBtn, historyAside);
      console.log(`LK3-SURFACE (f) history-slider-loaded ${scheme} ratio=${fM.ratio} opacity=${fM.opacity}`);
    }
    await historyAside.screenshot({ path: testInfo.outputPath(`lk3-f-history-${scheme}.png`), animations: "disabled" });

    // (g) Settings: Storage disabled Back up now + hovered Settings row faint Reset at default.
    const settingsStorage = await openSettings(page, "Storage");
    const backupBtn = settingsStorage.getByRole("button", { name: "Back up now", exact: true });
    if (await backupBtn.isVisible() && (await backupBtn.isDisabled())) {
      const gM = await effectiveContrast(backupBtn, settingsStorage);
      console.log(`LK3-SURFACE (g) settings-backup ${scheme} ratio=${gM.ratio} opacity=${gM.opacity}`);
    }
    await settingsStorage.screenshot({ path: testInfo.outputPath(`lk3-g-settings-storage-${scheme}.png`) });
    await settingsStorage.getByRole("tab", { name: "Appearance", exact: true }).click();
    const resetBtn = settingsStorage.locator("button.settings-reset:disabled").first();
    const resetRow = resetBtn.locator("xpath=ancestor::*[@data-setting][1]");
    await expect(resetRow).toBeVisible();
    await resetRow.hover();
    const gResetM = await effectiveContrast(resetBtn, settingsStorage);
    console.log(`LK3-SURFACE (g) settings-reset ${scheme} ratio=${gResetM.ratio} opacity=${gResetM.opacity}`);
    await resetRow.screenshot({ path: testInfo.outputPath(`lk3-g-settings-reset-${scheme}.png`), animations: "disabled" });
    await page.keyboard.press("Escape");
  }
});

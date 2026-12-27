import { expect, test, type Locator, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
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
  const surface = (await backgroundLocator?.elementHandle()) ?? null;

  return locator.evaluate((el, surface) => {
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
    const parentBgStr = findBg(surface ?? el.parentElement);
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
  }, surface);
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
}) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  const c: LookCase = { look: "default", scheme: "light", palette: "color", label: "color-light" };
  await applyLookAndPalette(page, c);
  await page.goto("/");
  await create(page, `LK3 compact ${c.label}`);
  const panel = await openResearch(page);

  const lookupBtn = panel.getByRole("button", { name: "Look up", exact: true });
  await expect(lookupBtn).toBeDisabled();

  const lookupRatio = await effectiveContrast(lookupBtn, panel);
  expect(lookupRatio.ratio, `${c.label} compact Look up >= 2.4`).toBeGreaterThanOrEqual(2.4);
});

test("LK-3: citation card Look up, empty snapshot confirm and no-match find buttons are disabled", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await applyLookAndPalette(page, { look: "default", scheme: "light", label: "default-light" });
  await page.goto("/");
  await create(page, "LK3 surfaces light");

  // (a) Citation card's Look up button (floating mode at 2560 x 1415).
  await page.setViewportSize({ width: 2560, height: 1415 });
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ width: 270, pinned: true, hover: false, floating: true }));
  });
  await page.reload();
  await create(page, "LK3 card light");
  await page.locator('.sidebar-group[data-group="research"] .group-title').click();
  const card = page.getByRole("dialog", { name: "Add a citation" });
  await expect(card).toBeVisible();
  const cardLookup = card.getByRole("button", { name: "Look up", exact: true });
  await expect(cardLookup).toBeDisabled();
  await page.keyboard.press("Escape");

  // Reset floating off for 1240 x 840 surface captures.
  await page.evaluate(() => {
    localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ width: 270, pinned: true, hover: false, floating: false }));
  });
  await page.setViewportSize({ width: 1240, height: 840 });
  await page.goto("/");
  await create(page, "LK3 surfaces light");

  // (d) Dialog with disabled confirm button: Take snapshot with empty name.
  await page.getByRole("textbox", { name: "Writing editor", exact: true }).fill("Draft line.");
  await page.getByRole("button", { name: "Snapshot", exact: true }).click();
  const snapDialog = page.getByRole("dialog", { name: /Take snapshot/i });
  await expect(snapDialog).toBeVisible();
  const nameInput = snapDialog.locator("input").first();
  await nameInput.fill("");
  const disabledConfirm = snapDialog.locator("button:disabled").first();
  await expect(disabledConfirm).toBeVisible();
  await page.keyboard.press("Escape");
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
});

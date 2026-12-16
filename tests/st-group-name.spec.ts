import { expect, test, type Locator, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { openSettings } from "./helpers/settings";

// ST-14: in Settings, while a group scrolls its name stays at the top of the panel (sticky), the next group's name
// replaces it, the stuck name is not faded, nothing keyboard-focused hides under it, and a Footer row moved by the
// keyboard lands whole just under it.

type Size = { width: number; height: number };
const SIZES: Size[] = [{ width: 1240, height: 840 }, { width: 862, height: 682 }];

/** Opened at 1240 x 840 (below that the sidebar, which holds Settings, is tucked), then the window is set. */
async function openWriting(page: Page, title: string, size: Size, scheme: "light" | "dark") {
  await page.setViewportSize({ width: 1240, height: 840 });
  await page.emulateMedia({ colorScheme: scheme });
  await create(page, title);
  const settings = await openSettings(page, "Writing");
  await page.setViewportSize(size);
  return { settings, panel: settings.getByRole("tabpanel") };
}

const heading = (panel: Locator, name: string) => panel.getByRole("heading", { level: 2, name, exact: true });

/** The panel's and one group's boxes, in window pixels, plus where the group's name sits in the panel's content. */
async function measure(panel: Locator, name: string) {
  return heading(panel, name).evaluate((h, panelEl) => {
    const p = (panelEl as HTMLElement).getBoundingClientRect();
    const hr = h.getBoundingClientRect();
    const s = h.closest(".settings-section")!.getBoundingClientRect();
    const scrollTop = (panelEl as HTMLElement).scrollTop;
    return {
      panelTop: p.top, panelBottom: p.bottom, h2Top: hr.top, h2Bottom: hr.bottom, h2Height: hr.height,
      sectionTop: s.top, sectionBottom: s.bottom, scrollTop,
      // The positions in the panel's content (independent of the scroll) of the section's top and the name's resting top.
      sectionInContent: s.top - p.top + scrollTop,
      sectionHeight: s.height,
    };
  }, await panel.elementHandle());
}

/** Scrolls the panel to `top` and waits two frames (the fade attributes are set on the next frame). */
async function scrollTo(page: Page, panel: Locator, top: number) {
  await panel.evaluate((el, t) => { el.scrollTop = t; }, top);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

/** Scrolls so the middle of the panel is inside the group, with the group's top above the panel's top. */
async function intoMiddleOf(page: Page, panel: Locator, name: string) {
  const m = await measure(panel, name);
  const clientHeight = await panel.evaluate((el) => el.clientHeight);
  const target = Math.max(m.sectionInContent + m.sectionHeight / 2 - clientHeight / 2, m.sectionInContent + 60);
  await scrollTo(page, panel, Math.round(target));
}

/** The resting offset of every group name inside its section (the "ordinary place"). */
async function restingOffsets(panel: Locator) {
  return panel.evaluate((el) =>
    [...el.querySelectorAll<HTMLElement>(".settings-section > h2")].map((h) => Math.round(h.getBoundingClientRect().top - h.parentElement!.getBoundingClientRect().top)),
  );
}

/** How much ink (difference from the paper) a PNG of a name holds, worked out in the page with a canvas. */
async function ink(page: Page, png: Buffer) {
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext("2d")!;
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    // The paper is the most common colour: the bottom-right pixel of a name's box is paper (no glyph reaches it).
    const i0 = (c.width * c.height - 1) * 4;
    const [r0, g0, b0] = [d[i0]!, d[i0 + 1]!, d[i0 + 2]!];
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += Math.abs(d[i]! - r0) + Math.abs(d[i + 1]! - g0) + Math.abs(d[i + 2]! - b0);
    return sum;
  }, png.toString("base64"));
}

for (const size of SIZES) {
  for (const scheme of ["light", "dark"] as const) {
    test.describe(`ST-14 at ${size.width} x ${size.height}, ${scheme}`, () => {
      test("(a) the group's name sticks at the panel's top, and the next group's name replaces it", async ({ page }) => {
        const { panel } = await openWriting(page, "Group name stick", size, scheme);
        await intoMiddleOf(page, panel, "This document");
        const doc = await measure(panel, "This document");
        console.log(`ST14-H2 ${size.width}x${size.height} ${scheme} height=${doc.h2Height}`);
        expect(Math.abs(doc.h2Top - doc.panelTop), JSON.stringify(doc)).toBeLessThanOrEqual(1);
        expect(doc.h2Bottom, "the name is fully visible").toBeLessThanOrEqual(doc.panelBottom);
        await expect(heading(panel, "This document")).toBeVisible();

        // Toolbar then Footer: scroll until Footer's name would rest 5 px above the panel's top.
        await intoMiddleOf(page, panel, "Toolbar");
        const tool = await measure(panel, "Toolbar");
        expect(Math.abs(tool.h2Top - tool.panelTop), JSON.stringify(tool)).toBeLessThanOrEqual(1);
        const footer = await measure(panel, "Footer");
        const footerRestInContent = footer.h2Top - footer.panelTop + footer.scrollTop;
        await scrollTo(page, panel, Math.round(footerRestInContent + 5));
        const [tool2, footer2] = [await measure(panel, "Toolbar"), await measure(panel, "Footer")];
        expect(Math.abs(footer2.h2Top - footer2.panelTop), JSON.stringify(footer2)).toBeLessThanOrEqual(1);
        expect(tool2.h2Bottom, "Toolbar's name has left the top").toBeLessThanOrEqual(tool2.panelTop + 1);
      });

      test("(b) the stuck name has the panel's own background, no border and no shadow; (b2) it is not faded", async ({ page }) => {
        const { panel } = await openWriting(page, "Group name look", size, scheme);
        // At rest: Footer's name in the middle of the panel, away from both fades.
        const footer = await measure(panel, "Footer");
        const clientHeight = await panel.evaluate((el) => el.clientHeight);
        const footerRestInContent = footer.h2Top - footer.panelTop + footer.scrollTop;
        await scrollTo(page, panel, Math.round(footerRestInContent - clientHeight / 2));
        await page.mouse.move(0, 0);
        const rest = (await heading(panel, "Footer").boundingBox())!;
        const clip = (box: { x: number; y: number }) => ({ x: Math.round(box.x), y: Math.round(box.y), width: Math.round(rest.width), height: Math.round(rest.height) });
        const restInk = await ink(page, await page.screenshot({ clip: clip(rest) }));

        await scrollTo(page, panel, Math.round(footerRestInContent + 5));
        const stuck = await measure(panel, "Footer");
        expect(Math.abs(stuck.h2Top - stuck.panelTop), JSON.stringify(stuck)).toBeLessThanOrEqual(1);
        const look = await heading(panel, "Footer").evaluate((h) => {
          let back = "rgba(0, 0, 0, 0)";
          for (let el = h.parentElement; el; el = el.parentElement) {
            const c = getComputedStyle(el).backgroundColor;
            if (c !== "rgba(0, 0, 0, 0)" && c !== "transparent") { back = c; break; }
          }
          const s = getComputedStyle(h);
          return { background: s.backgroundColor, panelBackground: back, borders: [s.borderTopStyle, s.borderRightStyle, s.borderBottomStyle, s.borderLeftStyle], shadow: s.boxShadow };
        });
        expect(look.background, JSON.stringify(look)).toBe(look.panelBackground);
        expect(look.borders).toEqual(["none", "none", "none", "none"]);
        expect(look.shadow).toBe("none");

        const stuckBox = (await heading(panel, "Footer").boundingBox())!;
        const stuckInk = await ink(page, await page.screenshot({ clip: clip(stuckBox) }));
        console.log(`ST14-INK ${size.width}x${size.height} ${scheme} rest=${restInk} stuck=${stuckInk}`);
        expect(stuckInk / restInk, "the stuck name holds the same ink as at rest (no fade)").toBeGreaterThan(0.9);
        expect(stuckInk / restInk).toBeLessThan(1.1);
      });

      test("(c) Tab down and Shift+Tab back up through This document: no focused control hides under the name", async ({ page }) => {
        const { panel } = await openWriting(page, "Group name tab", size, scheme);
        const section = panel.locator(".settings-section").filter({ has: page.getByRole("heading", { level: 2, name: "This document", exact: true }) });
        await section.locator("button, input, select, textarea, [tabindex='0']").first().focus();
        let stuckSteps = 0;
        const check = async (step: string) => {
          const at = await page.evaluate(() => {
            const f = document.activeElement as HTMLElement;
            const s = f.closest(".settings-section");
            const h = s?.querySelector(":scope > h2");
            if (!s || !h || h.textContent !== "This document") return null;
            const p = f.closest(".tabs-panel")!.getBoundingClientRect();
            const fr = f.getBoundingClientRect();
            const hr = h.getBoundingClientRect();
            const fs = getComputedStyle(f);
            // The ring reaches outline-offset + outline-width above the box (0 for a control drawn without one).
            const ringRoom = fs.outlineStyle === "none" ? 0 : parseFloat(fs.outlineOffset) + parseFloat(fs.outlineWidth);
            return { focusTop: fr.top - ringRoom, focusBottom: fr.bottom, h2Top: hr.top, h2Bottom: hr.bottom, sectionTop: s.getBoundingClientRect().top, panelTop: p.top, panelBottom: p.bottom, what: f.outerHTML.slice(0, 80) };
          });
          if (!at) return false;
          const stuck = Math.abs(at.h2Top - at.panelTop) <= 1 && at.sectionTop < at.panelTop;
          if (stuck) {
            stuckSteps++;
            expect(at.focusTop, `${step} (ring included): ${JSON.stringify(at)}`).toBeGreaterThanOrEqual(at.h2Bottom - 0.5);
          }
          expect(at.focusTop, `${step}: in view`).toBeGreaterThanOrEqual(at.panelTop - 0.5);
          return true;
        };
        let down = 0;
        while ((await check(`down ${down}`)) && down < 60) { await page.keyboard.press("Tab"); down++; }
        // Back up the same way: here controls come into view at the top, under the name.
        await page.keyboard.press("Shift+Tab");
        for (let up = 0; up < down - 1; up++) {
          await check(`up ${up}`);
          await page.keyboard.press("Shift+Tab");
        }
        console.log(`ST14-TAB ${size.width}x${size.height} ${scheme} steps=${down} stuck=${stuckSteps}`);
        expect(stuckSteps, "the name was stuck for some of the steps").toBeGreaterThan(0);
      });

      // The Customise-toolbar list refocuses a moved row with KB-1's focusByKey (keyboard ring); the Footer list uses a
      // plain focus(), which draws no ring after an Option chord (measured), so the ring is checked on the toolbar list.
      test("(d) a Customise-toolbar row moved up by Option+Up lands whole just under the stuck name, with its ring", async ({ page }) => {
        const { panel } = await openWriting(page, "Group name move", size, scheme);
        const rows = panel.locator("[data-toolbar-setting-group]");
        const id = (await rows.nth(3).getAttribute("data-toolbar-setting-group"))!;
        const moved = panel.locator(`[data-toolbar-setting-group="${id}"]`);
        // Scroll so Toolbar's name is stuck and the fourth row sits just under it: the rows above it are under the name.
        const placed = await moved.evaluate((row) => {
          const panelEl = row.closest<HTMLElement>(".tabs-panel")!;
          const h = row.closest(".settings-section")!.querySelector<HTMLElement>(":scope > h2")!;
          const height = h.getBoundingClientRect().height;
          const p = panelEl.getBoundingClientRect();
          panelEl.scrollTop += row.getBoundingClientRect().top - p.top - height - 4;
          return height;
        });
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        await moved.focus();
        await page.keyboard.press("Alt+ArrowUp");
        await expect(rows.nth(2)).toHaveAttribute("data-toolbar-setting-group", id);
        await expect(moved).toBeFocused();
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        const at = await rows.nth(2).evaluate((row) => {
          const panelEl = row.closest<HTMLElement>(".tabs-panel")!;
          const h = row.closest(".settings-section")!.querySelector<HTMLElement>(":scope > h2")!;
          const f = document.activeElement as HTMLElement;
          const probe = document.createElement("span");
          probe.style.outline = "var(--focus-ring)";
          f.parentElement!.appendChild(probe);
          const want = getComputedStyle(probe);
          const ring = { style: want.outlineStyle, width: want.outlineWidth, color: want.outlineColor };
          probe.remove();
          const fs = getComputedStyle(f);
          const p = panelEl.getBoundingClientRect();
          const r = row.getBoundingClientRect();
          const hr = h.getBoundingClientRect();
          return {
            panelTop: p.top, panelBottom: p.bottom, rowTop: r.top, rowBottom: r.bottom, h2Top: hr.top, h2Bottom: hr.bottom,
            visible: f.matches(":focus-visible"), ring, got: { style: fs.outlineStyle, width: fs.outlineWidth, color: fs.outlineColor },
            ringRoom: parseFloat(fs.outlineOffset) + parseFloat(fs.outlineWidth),
          };
        });
        console.log(`ST14-MOVE ${size.width}x${size.height} ${scheme} h2=${placed} ${JSON.stringify(at)}`);
        expect(Math.abs(at.h2Top - at.panelTop), "Toolbar's name is stuck at the top").toBeLessThanOrEqual(1);
        expect(at.rowTop - at.ringRoom, "the moved row and its ring are below the name").toBeGreaterThanOrEqual(at.h2Bottom - 0.5);
        expect(at.rowBottom, "the moved row is inside the panel").toBeLessThanOrEqual(at.panelBottom + 0.5);
        expect(at.visible, "keyboard ring").toBe(true);
        expect(at.got).toEqual(at.ring);
        expect(at.ring.style).toBe("solid");
        expect(at.ring.width).toBe("2px");
      });

      test("(e) back at the top the names are in their places, and a tab switch keeps the panel at its top", async ({ page }) => {
        const { settings, panel } = await openWriting(page, "Group name return", size, scheme);
        const before = await restingOffsets(panel);
        await intoMiddleOf(page, panel, "This document");
        await scrollTo(page, panel, 0);
        expect(await restingOffsets(panel)).toEqual(before);
        await settings.getByRole("tab", { name: "Appearance", exact: true }).click();
        await settings.getByRole("tab", { name: "Writing", exact: true }).click();
        await expect.poll(() => settings.getByRole("tabpanel").evaluate((el) => el.scrollTop)).toBe(0);
        expect(await restingOffsets(settings.getByRole("tabpanel"))).toEqual(before);
      });
    });
  }
}

// Pictures (comparison pair: run once before ST-14's CSS and once after). Question: "Which group am I in, and is the
// moved row whole?" -- Writing scrolled to the middle of This document, and a Footer-items row just moved by the keyboard.
for (const size of [{ width: 2560, height: 1415 }, { width: 1240, height: 840 }, { width: 862, height: 682 }, { width: 850, height: 600 }]) {
  for (const scheme of ["light", "dark"] as const) {
    test(`ST-14 shots at ${size.width} x ${size.height}, ${scheme}`, async ({ page }, testInfo) => {
      const { panel } = await openWriting(page, `Group shots ${size.width} ${scheme}`, size, scheme);
      await page.mouse.move(0, 0);
      await intoMiddleOf(page, panel, "This document");
      await page.screenshot({ path: testInfo.outputPath(`st14-this-document-${size.width}-${scheme}.png`) });
      const rows = panel.locator("[data-footer-item]");
      await rows.nth(2).evaluate((row) => {
        const panelEl = row.closest<HTMLElement>(".tabs-panel")!;
        const h = row.closest(".settings-section")!.querySelector<HTMLElement>(":scope > h2")!;
        panelEl.scrollTop += row.getBoundingClientRect().top - panelEl.getBoundingClientRect().top - h.getBoundingClientRect().height - 4;
      });
      const wordCount = panel.getByRole("checkbox", { name: "Word count", exact: true });
      await wordCount.focus();
      await page.keyboard.press("Alt+ArrowUp");
      await expect(rows.nth(1)).toHaveAttribute("data-footer-item", "words");
      await expect(wordCount).toBeFocused();
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      await page.screenshot({ path: testInfo.outputPath(`st14-footer-moved-${size.width}-${scheme}.png`) });
      // The same move in the Customise-toolbar list, whose moved row gets the keyboard ring (focusByKey).
      const tools = panel.locator("[data-toolbar-setting-group]");
      const id = (await tools.nth(3).getAttribute("data-toolbar-setting-group"))!;
      const tool = panel.locator(`[data-toolbar-setting-group="${id}"]`);
      await tool.evaluate((row) => {
        const panelEl = row.closest<HTMLElement>(".tabs-panel")!;
        const h = row.closest(".settings-section")!.querySelector<HTMLElement>(":scope > h2")!;
        panelEl.scrollTop += row.getBoundingClientRect().top - panelEl.getBoundingClientRect().top - h.getBoundingClientRect().height - 4;
      });
      await tool.focus();
      await page.keyboard.press("Alt+ArrowUp");
      await expect(tools.nth(2)).toHaveAttribute("data-toolbar-setting-group", id);
      await expect(tool).toBeFocused();
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      await page.screenshot({ path: testInfo.outputPath(`st14-toolbar-moved-${size.width}-${scheme}.png`) });
    });
  }
}

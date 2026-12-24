import { test, expect, type Page } from "@playwright/test";
import { create, setPageView, setZoom } from "./pages-helpers";
import { textPdf } from "../src/research/pdf/testPdfs";

const heading = (page: Page, name: string) => page.locator(".group-title").filter({ hasText: new RegExp("^" + name + "$") });
const shell = ".research-aside, .citation-card-float";

async function start(page: Page, card = false, zoom = false, template = "Blank") {
  await page.setViewportSize({ width: 2560, height: 1440 });
  if (card) await page.addInitScript(() => localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ floating: true })));
  await create(page, "Leaving", template);
  if (card || zoom) await setPageView(page, true);
  if (zoom) await setZoom(page, 125);
  // Hold the very first frame, even on a loaded runner. An unexpected exit also
  // stays on screen, so an instant-close assertion cannot pass by waiting.
  await page.evaluate((selector) => {
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const a = animate.apply(this, args);
      if (this.matches(selector) && a.effect?.getTiming().duration === 120) {
        a.pause();
        a.currentTime = 0;
        requestAnimationFrame(() => {
          const page = document.querySelector(".writer-scroll")!.getBoundingClientRect();
          const box = this.getBoundingClientRect();
          this.setAttribute("data-first", JSON.stringify([box.x, box.y, box.width, box.height, page.x, page.y, page.width, page.height]));
        });
      }
      return a;
    };
  }, shell);
}

async function settled(page: Page) {
  await page.waitForFunction((s) => {
    const el = document.querySelector(s);
    return el && !el.getAnimations().length;
  }, shell);
}

for (const name of ["Research", "Fragments"]) test(`${name} holds its box after the window only grew taller`, async ({ page }) => {
  await start(page);
  await page.setViewportSize({ width: 1440, height: 700 });
  await heading(page, name).click();
  await settled(page);
  const panel = page.locator(shell);
  const low = (await panel.boundingBox())!.height;
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect.poll(async () => (await panel.boundingBox())!.height).toBe(low + 300);
  const before = (await panel.boundingBox())!;
  await panel.locator("header button").first().click();
  await expect(panel).toHaveAttribute("data-first", /./, { timeout: 3000 });
  const first: number[] = JSON.parse((await panel.getAttribute("data-first"))!);
  expect(first.slice(0, 4)).toEqual([before.x, before.y, before.width, before.height]);
});

for (const name of ["Research", "Fragments"]) {
  for (const width of [2560, 850]) for (const zoom of [false, true]) {
    test(`${name} holds its box at ${width}, zoom ${zoom ? 125 : 100}`, async ({ page }) => {
      await start(page, false, zoom);
      await heading(page, name).click();
      await page.setViewportSize({ width, height: width === 850 ? 600 : 1440 });
      await settled(page);
      const panel = page.locator(shell);
      const before = await panel.boundingBox();
      // Simulate a slot collapsing to zero in the closing commit. A late
      // offsetWidth read must not determine the width of the departing frame.
      if (width === 850) await panel.evaluate((el) => {
        const get = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth")!.get!;
        Object.defineProperty(el, "offsetWidth", { get: () => el.hasAttribute("inert") ? 0 : get.call(el) });
      });
      await panel.locator("header button").first().click();
      await expect(panel).toHaveAttribute("data-first", /./, { timeout: 3000 });
      const first: number[] = JSON.parse((await panel.getAttribute("data-first"))!);
      await expect(panel).toHaveClass(/out-of-flow/);
      await expect(panel).toHaveAttribute("inert", "");
      await expect(panel).toHaveAttribute("aria-hidden", "true");
      await expect(panel).toHaveCSS("pointer-events", "none");
      expect(await panel.evaluate((el) => {
        const runs = el.getAnimations();
        const effect = runs[0].effect as KeyframeEffect;
        const last = effect.getKeyframes().at(-1)!;
        runs[0].play();
        return [runs.length, effect.getTiming().duration, Number(last.opacity), last.transform];
      })).toEqual([1, 120, 0, expect.stringMatching(/translateX\(16px\)/)]);
      await expect(panel).toHaveCount(0);
      const after = await page.locator(".writer-scroll").boundingBox();
      const expected = [before!, after!].flatMap((r) => [r.x, r.y, r.width, r.height]);
      expected.forEach((value, i) => expect(Math.abs(first[i] - value), JSON.stringify({ first, expected })).toBeLessThanOrEqual(1));
    });
  }
}

for (const name of ["Research", "Fragments", "Card"]) {
  test(`${name} reverses twice with one shell and a fresh body`, async ({ page }) => {
    const card = name === "Card";
    await start(page, card);
    const row = heading(page, card ? "Research" : name);
    await row.click();
    const panel = page.locator(shell);
    const body = panel.locator(":scope > :first-child");
    for (let i = 0; i < 2; ++i) {
      await settled(page);
      if (name !== "Fragments") await panel.getByRole("button", { name: "Enter manually" }).click();
      const old = await body.elementHandle();
      await panel.getByRole("button", { name: /^Close (citation card|research|fragment library)$/i }).click();
      await expect(panel).toHaveAttribute("inert", "");
      expect(await old.evaluate((el) => el.isConnected)).toBe(false);
      if (card) await expect(row).toBeFocused();
      const animation = await panel.evaluateHandle(async (el) => {
        const a = el.getAnimations()[0];
        a.currentTime = 60;
        a.playbackRate = 0.01;
        a.play();
        await a.ready;
        return a;
      });
      await row.click();
      await expect(panel).toHaveCount(1);
      await expect(panel).not.toHaveAttribute("inert", "");
      await expect(panel).not.toHaveClass(/out-of-flow/);
      await expect(panel.locator(card ? ".citation-card" : ":scope > header")).toHaveCount(1);
      await expect(panel.locator(".source-item")).toHaveCount(0);
      if (card) await expect(page.locator("#citation-card-lookup")).toBeFocused();
      expect(await animation.evaluate(async (a) => {
        await a.ready;
        const target = (a.effect as KeyframeEffect).target!;
        const reversed = target.isConnected && target.getAnimations().includes(a)
          && a.playbackRate < 0 && Number(a.currentTime) > 0;
        const opacity = Number(getComputedStyle(target).opacity);
        a.finish();
        return { reversed, intermediate: opacity > 0 && opacity < 1, opacity, rate: a.playbackRate };
      })).toMatchObject({ reversed: true, intermediate: true });
    }
    await settled(page);
    await expect(panel).toHaveCSS("opacity", "1");
  });
}

test("key, pointer palette choice, swap and Reduce Motion leave immediately", async ({ page }) => {
  await start(page, false, false, "Chicago"); // a Chicago project has a Bibliography to go to
  const research = heading(page, "Research");
  const panel = page.locator(shell);
  await research.click();
  await settled(page);
  await page.getByRole("button", { name: "Close research" }).press("Enter");
  await expect(panel).toHaveCount(0);
  await research.click();
  await settled(page);
  await page.keyboard.press("Meta+Shift+p");
  await page.getByRole("combobox", { name: "Search commands" }).fill("go to bibliography");
  await page.getByRole("option", { name: /Go to Bibliography/ }).click();
  await expect(panel).toHaveCount(0);
  await research.click();
  await settled(page);
  await heading(page, "Fragments").click();
  await expect(panel).toHaveCount(1);
  await expect(panel).toHaveClass(/fragment-aside/);
  await settled(page);
  await research.click();
  await expect(panel).toHaveCount(1);
  await expect(panel).toHaveClass(/is-fixed-head/);
  await settled(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Close research" }).click();
  await expect(panel).toHaveCount(0);
});

/** Holds the first read of the file called `name` until `releaseRead` is called. */
const holdRead = (page: Page, name: string) => page.evaluate((name) => {
  const read = File.prototype.arrayBuffer;
  File.prototype.arrayBuffer = async function () {
    if (this.name === name) {
      File.prototype.arrayBuffer = read;
      await new Promise<void>((resolve) => { (window as any).releaseRead = resolve; });
    }
    return read.call(this);
  };
}, name);
const held = (page: Page) => page.waitForFunction(() => !!(window as any).releaseRead);
const release = (page: Page) => page.evaluate(() => (window as any).releaseRead());
const research = (page: Page) => page.evaluate(() => {
  const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
  return JSON.parse(localStorage.getItem(key)!).research;
});

/** Lets the frozen leave of `start` run to its end. */
async function leave(page: Page) {
  await page.locator(shell).evaluate((el) => el.getAnimations().forEach((a) => a.play()));
  await expect(page.locator(shell)).toHaveCount(0);
}

test("a PDF dropped on a source is attached after the close; typing in the leaving frame is not", async ({ page }) => {
  await start(page);
  await heading(page, "Research").click();
  await page.getByRole("button", { name: "Enter manually" }).click();
  const title = page.getByLabel("Title", { exact: true });
  await title.fill("Half typed");
  await page.locator("details.source-more").evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  const dropped = await page.evaluateHandle((bytes) => {
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array(bytes)], "slow.pdf", { type: "application/pdf" }));
    return data;
  }, Array.from(await textPdf([["Pending"]])));
  await holdRead(page, "slow.pdf");
  const slot = page.locator(".source-pdf-field .drop-target");
  await slot.dispatchEvent("dragenter", { dataTransfer: dropped });
  await slot.dispatchEvent("drop", { dataTransfer: dropped });
  await held(page);
  await expect.poll(async () => (await research(page))?.sources).toEqual([expect.objectContaining({ title: "Half typed" })]);
  await page.getByRole("button", { name: "Close research" }).click();
  await expect(page.locator(shell)).toHaveAttribute("inert", "");
  expect(await title.evaluate((el) => {
    el.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, "Late change");
    el.dispatchEvent(new Event("input", { bubbles: true }));
    return document.activeElement === el;
  })).toBe(false);
  await leave(page);
  await release(page);
  await expect.poll(async () => (await research(page)).sources[0].pdf?.name).toBe("slow.pdf");
  expect((await research(page)).sources[0].title).toBe("Half typed");
});

test("a PDF from Upload PDF is stored when its read ends after the close", async ({ page }) => {
  await start(page);
  await heading(page, "Research").click();
  await holdRead(page, "held.pdf");
  await page.locator('input[type="file"][aria-label="PDF file"]').setInputFiles({ name: "held.pdf", mimeType: "application/pdf", buffer: Buffer.from(await textPdf([["Held"]])) });
  await held(page);
  await page.getByRole("button", { name: "Close research" }).click();
  await leave(page);
  await release(page);
  await expect.poll(async () => (await research(page))?.pdfs?.map((p: { name: string }) => p.name)).toEqual(["held.pdf"]);
});

test("Import file still asks when its read ends after the close", async ({ page }) => {
  await start(page);
  await heading(page, "Research").click();
  await holdRead(page, "zotero-sample.json");
  await page.locator('input[aria-label^="Zotero"]').setInputFiles("tests/fixtures/zotero-sample.json");
  await held(page);
  await page.getByRole("button", { name: "Close research" }).click();
  await leave(page);
  await release(page);
  await expect(page.getByText("3 sources to add")).toBeVisible();
});

for (const [name, target] of [["Research", ".research-tabs button"], ["Fragments", 'input[aria-label="Search fragments"]']]) {
  test(`the leaving ${name} panel stays above the formatting bar`, async ({ page }) => {
    await start(page);
    await heading(page, name).click();
    await settled(page);
    const panel = page.locator(shell);
    const box = (await panel.locator(target).first().boundingBox())!;
    await panel.locator("header button").first().click();
    await expect(panel).toHaveAttribute("inert", "");
    // Hit testing passes through an inert or click-through box, so both are lifted for the one question.
    expect(await panel.evaluate((el: HTMLElement, at) => {
      el.inert = false;
      el.style.pointerEvents = "auto";
      const hit = document.elementFromPoint(at.x, at.y);
      el.inert = true;
      el.style.pointerEvents = "";
      return el.contains(hit) ? "panel" : hit?.outerHTML.slice(0, 80);
    }, { x: box.x + box.width / 2, y: box.y + box.height / 2 })).toBe("panel");
  });
}

test("a scrolled Fragments panel leaves from where it was scrolled", async ({ page }) => {
  await start(page);
  for (let i = 0; i < 6; ++i) {
    await page.getByRole("button", { name: "New fragment", exact: true }).click();
    await page.getByLabel("Title", { exact: true }).fill(`Idea ${i}`);
    await page.getByRole("button", { name: "Save", exact: true }).click();
  }
  await heading(page, "Fragments").click();
  await page.setViewportSize({ width: 2560, height: 300 });
  await settled(page);
  const panel = page.locator(shell);
  const top = await panel.evaluate((el) => { el.scrollTop = el.scrollHeight; return el.scrollTop; });
  expect(top).toBeGreaterThan(50);
  // A close that does not scroll the panel to its X first.
  await page.getByRole("button", { name: "Close fragment library" }).dispatchEvent("click");
  await expect(panel).toHaveAttribute("data-first", /./, { timeout: 3000 });
  await expect.poll(() => panel.evaluate((el) => el.scrollTop)).toBe(top);
  // Opened again in mid-leave the body is fresh, at its top, as after any close.
  await heading(page, "Fragments").dispatchEvent("click");
  await expect(panel).not.toHaveAttribute("inert", "");
  await expect.poll(() => panel.evaluate((el) => el.scrollTop)).toBe(0);
});

test("a leave cut short by another panel does not come back as an empty one", async ({ page }) => {
  await start(page);
  await heading(page, "Research").click();
  await settled(page);
  const panel = page.locator(".research-aside");
  await page.getByRole("button", { name: "Close research" }).click();
  await expect(panel).toHaveAttribute("inert", "");
  await heading(page, "Fragments").click();
  await expect(page.locator(".fragment-aside:not([inert])")).toHaveCount(1);
  await settled(page);
  await page.getByRole("button", { name: "Close fragment library" }).click();
  await expect(page.locator(".fragment-aside")).toHaveAttribute("inert", "");
  await expect(panel).toHaveCount(1);
  await expect(panel).toHaveClass(/fragment-aside/);
});

import { expect, test, type Page } from "@playwright/test";
import { labelledPdf } from "../src/research/pdf/testPdfs";
import { drawnCanvases, projectWithPdf, region, toolbar } from "./helpers/pdf";
import { tabKey } from "./helpers/tab";

// PV-4: the PDF pane is the new viewer (page boxes and canvases, not an <iframe>).
// Test PDFs are made here with pdf-lib; no file in the repository and none of the owner's PDFs.

const ZOOM_STEPS = [50, 75, 100, 125, 150, 200, 300];

const pageBox = (page: Page) => toolbar(page).getByRole("textbox", { name: "Page", exact: true });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
});

test("(a) the pane shows page boxes and a canvas, not an iframe, and the reader runs in a worker", async ({ page }) => {
  const open = await projectWithPdf(page, "Viewer basics", "labelled.pdf", await labelledPdf([{ style: "r", pages: 4 }, { style: "D", start: 201, pages: 3 }]));
  await open.click();
  await expect(region(page, "labelled.pdf")).toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(0);
  await expect(page.locator(".pdf-page")).toHaveCount(7);
  await expect.poll(() => drawnCanvases(page)).toBeGreaterThan(0);
  await expect(page.locator(".pdf-viewer")).toHaveAttribute("data-pdf-worker-mode", "worker");
  await expect(page.locator(".textLayer span").first()).toBeAttached();
});

test("(b) the page box shows printed labels and takes one", async ({ page }) => {
  const open = await projectWithPdf(page, "Viewer labels", "labelled.pdf", await labelledPdf([{ style: "r", pages: 4 }, { style: "D", start: 201, pages: 3 }]));
  await open.click();
  await expect(pageBox(page)).toHaveValue("i");
  await pageBox(page).fill("201");
  await pageBox(page).press("Enter");
  await expect(pageBox(page)).toHaveValue("201 (PDF page 5)");
  await expect(toolbar(page)).toContainText("of 7");
  // An unknown entry puts the current value back.
  await pageBox(page).fill("zz");
  await pageBox(page).press("Enter");
  await expect(pageBox(page)).toHaveValue("201 (PDF page 5)");
  // A plain number with no such label means that PDF page.
  await pageBox(page).fill("2");
  await pageBox(page).press("Enter");
  await expect(pageBox(page)).toHaveValue("ii");
});

test("(c) Zoom in goes to the next step and Fit width returns", async ({ page }) => {
  const open = await projectWithPdf(page, "Viewer zoom", "labelled.pdf", await labelledPdf([{ style: "D", pages: 3 }]));
  await open.click();
  const percent = toolbar(page).locator(".pdf-zoom-percent");
  await expect(percent).toHaveText(/^\d+%$/);
  const fit = Number.parseInt((await percent.textContent()) ?? "0", 10);
  // Opening does not scroll: page 1 keeps the list's padding above it.
  await expect.poll(() => region(page, "labelled.pdf").evaluate((el) => el.scrollTop)).toBe(0);
  const up = ZOOM_STEPS.find((step) => step > fit) ?? 300;
  await toolbar(page).getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect(percent).toHaveText(`${up}%`);
  await toolbar(page).getByRole("button", { name: "Fit width", exact: true }).click();
  await expect(percent).toHaveText(`${fit}%`);
  await toolbar(page).getByRole("button", { name: "Zoom out", exact: true }).click();
  const down = [...ZOOM_STEPS].reverse().find((step) => step < fit) ?? 50;
  await expect(percent).toHaveText(`${down}%`);
  await toolbar(page).getByRole("button", { name: "Fit width", exact: true }).click();
  await expect(percent).toHaveText(`${fit}%`);
  expect(await region(page, "labelled.pdf").evaluate((el) => el.scrollTop)).toBe(0);
});

test("(e) Tab goes page box, Zoom out, Zoom in, Fit width, Brightness, the find box, then the scroll area, each with a focus cue", async ({ page }) => {
  const open = await projectWithPdf(page, "Viewer keys", "labelled.pdf", await labelledPdf([{ style: "D", pages: 3 }]));
  await open.click();
  await expect(pageBox(page)).toBeVisible();
  await pageBox(page).focus();
  const seen = async () =>
    page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      const style = getComputedStyle(el);
      // A text box shows focus through the shared input rule: its bottom edge turns the accent colour.
      if (el.tagName === "INPUT") {
        const probe = document.createElement("span");
        probe.style.color = "var(--accent)";
        el.parentElement!.append(probe);
        const accent = getComputedStyle(probe).color;
        probe.remove();
        return { name: el.getAttribute("aria-label") ?? "", ring: style.borderBottomColor === accent && style.borderTopColor !== accent };
      }
      return { name: el.getAttribute("aria-label") ?? el.textContent ?? "", ring: style.outlineStyle !== "none" || style.boxShadow !== "none" };
    });
  const names: string[] = [];
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press(tabKey(page));
    const now = await seen();
    names.push(now.name);
    expect(now.ring, `${now.name} shows a focus ring`).toBe(true);
  }
  expect(names).toEqual(["Zoom out", "Zoom in", "Fit width", "Brightness", "Find in this PDF", "PDF: labelled.pdf"]);
  // The scroll area scrolls from the keyboard.
  const before = await region(page, "labelled.pdf").evaluate((el) => el.scrollTop);
  await page.keyboard.press("PageDown");
  await expect.poll(() => region(page, "labelled.pdf").evaluate((el) => el.scrollTop)).toBeGreaterThan(before);
});

test("(f) a PDF that is not stored shows the existing message", async ({ page }) => {
  const open = await projectWithPdf(page, "Viewer missing", "gone.pdf", await labelledPdf([{ style: "D", pages: 1 }]));
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open("personal-word-browser-assets", 1);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const tx = request.result.transaction("assets", "readwrite");
          tx.objectStore("assets").clear();
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
  await open.click();
  await expect(page.getByRole("alert").filter({ hasText: "This PDF is not stored in this project." })).toBeVisible();
  await expect(page.locator(".pdf-viewer")).toHaveCount(0);
});

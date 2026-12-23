import { expect, test, type Locator, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SHOT_DIR = path.resolve("node_modules/.cache/personal-word-beta/v7/RD-12-shots");

async function createFromTemplate(page: Page, templateName: "Blank" | "Chicago" | "APA 7 student paper", title: string) {
  await page.goto("/");
  await page.evaluate(() => { const kept = localStorage.getItem("folio.workspace.settings"); localStorage.clear(); if (kept) localStorage.setItem("folio.workspace.settings", kept); });
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: templateName, exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

async function seedProjectSections(
  page: Page,
  updates: Record<string, string>,
  settings: Record<string, unknown> = {},
): Promise<Record<string, string>> {
  const ids = await page.evaluate(
    ({ updates, settings }) => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
      const project = JSON.parse(localStorage.getItem(key)!);
      const ids: Record<string, string> = {};
      for (const entry of project.entries) {
        if (entry.kind !== "section") continue;
        ids[entry.title] = entry.id;
        if (Object.prototype.hasOwnProperty.call(updates, entry.title)) {
          const val = updates[entry.title];
          entry.text = val;
          entry.content = {
            type: "doc",
            content: [{ type: "paragraph", ...(val ? { content: [{ type: "text", text: val }] } : {}) }],
          };
        }
      }
      project.documentSettings = { ...(project.documentSettings ?? {}), ...settings };
      localStorage.setItem(key, JSON.stringify(project));
      localStorage.setItem("folio.lastProject", project.id);
      localStorage.setItem("personal-word.restoreTabs", "true");
      localStorage.setItem("personal-word.prose-check", "false");
      return ids;
    },
    { updates, settings },
  );
  await page.reload();
  await expect(page.locator(".topbar")).toBeVisible();
  return ids;
}

async function openRead(page: Page, paged: boolean): Promise<Locator> {
  const readBtn = page.getByRole("button", { name: "Read manuscript", exact: true });
  if (!(await readBtn.isVisible())) {
    await page.getByRole("button", { name: "Toggle sidebar", exact: true }).click();
  }
  await readBtn.click();
  const read = page.locator(".manuscript-read");
  await expect(read).toBeVisible();
  const toggle = read.getByRole("checkbox", { name: "Page view" });
  await toggle.setChecked(paged);
  if (paged) {
    await expect(toggle).toBeChecked();
    await expect.poll(() => read.locator(".page-sheet").count()).toBeGreaterThan(0);
  } else {
    await expect(toggle).not.toBeChecked();
  }
  return read;
}

/** First visible block on the Read paper, ignoring .read-anchor and .page-spacer. */
async function firstPaperBlock(read: Locator, paged: boolean): Promise<{ tag: string; text: string }> {
  return read.evaluate((root, isPaged) => {
    if (isPaged) {
      const surface = root.querySelector(".writing-surface")!;
      for (const child of Array.from(surface.children)) {
        const el = child as HTMLElement;
        if (el.classList.contains("read-anchor") || el.classList.contains("page-spacer")) continue;
        const txt = el.innerText.trim();
        if (!txt) continue;
        return { tag: el.tagName.toLowerCase(), text: txt };
      }
      return { tag: "", text: "" };
    }
    for (const child of Array.from(root.children)) {
      const el = child as HTMLElement;
      if (el.classList.contains("reader-options") || el.classList.contains("note-peek-host")) continue;
      if (el.tagName === "H1") return { tag: "h1", text: el.innerText.trim() };
      if (el.tagName === "SECTION") {
        const first = el.querySelector<HTMLElement>("h2, p, h1, h3, ul, ol, blockquote, table");
        if (first && first.innerText.trim()) return { tag: first.tagName.toLowerCase(), text: first.innerText.trim() };
      }
    }
    return { tag: "", text: "" };
  }, paged);
}

async function settleAnimations(page: Page) {
  await page.evaluate(async () => {
    for (const anim of document.getAnimations()) {
      try {
        anim.finish();
      } catch {
        // ignore infinite animations
      }
    }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
}

test("Title-page projects (Chicago and APA) open with the authored title in Page and continuous view, while Blank keeps h1", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });

  // 1. Chicago project
  await createFromTemplate(page, "Chicago", "Chicago Project Name");
  const chiIds = await seedProjectSections(page, {
    "Title page": "A Study of Examples",
    Introduction: "Opening words of the introduction.",
  });

  for (const paged of [true, false]) {
    const read = await openRead(page, paged);
    await expect(read.locator(".eyebrow")).toHaveText(paged ? "MANUSCRIPT -- READ ONLY" : "CONTINUOUS MANUSCRIPT -- READ ONLY");

    const first = await firstPaperBlock(read, paged);
    expect(first.tag, `Chicago paged=${paged} first tag`).not.toBe("h1");
    expect(first.text, `Chicago paged=${paged} first block`).toContain("A Study of Examples");

    await expect(read.locator("h1").filter({ hasText: "Chicago Project Name" })).toHaveCount(0);
    await expect(read.locator("h2.read-title").filter({ hasText: "Title page" })).toHaveCount(0);
    await expect(read.locator(`#read-${chiIds["Title page"]}`)).toBeAttached();

    // Sidebar rail line for Title page brings its anchor into view.
    await page.locator('.sidebar-group[data-group="manuscript"] .spy-rail > button.spy-line[aria-label="Go to Title page"]').click();
    const anchorTop = await read.locator(`#read-${chiIds["Title page"]}`).evaluate((el) => el.getBoundingClientRect().top);
    expect(anchorTop).toBeGreaterThanOrEqual(-4);
    expect(anchorTop).toBeLessThan(840);
  }

  // Project name visible outside the paper at all four sizes.
  await openRead(page, true);
  for (const vp of [
    { width: 2560, height: 1415 },
    { width: 1240, height: 840 },
    { width: 862, height: 682 },
    { width: 850, height: 600 },
  ]) {
    await page.setViewportSize(vp);
    const visibleOutside = await page.evaluate((name) => {
      const inTabs = Array.from(document.querySelectorAll("nav.project-tabs *")).some(
        (el) => el.textContent?.includes(name) && (el as HTMLElement).getBoundingClientRect().width > 0,
      );
      const inSidebar = Array.from(document.querySelectorAll("aside.sidebar .project-switch, aside.sidebar .project-title")).some(
        (el) => el.textContent?.includes(name) && (el as HTMLElement).getBoundingClientRect().width > 0,
      );
      return inTabs || inSidebar;
    }, "Chicago Project Name");
    expect(visibleOutside, `project name visible outside paper at ${vp.width}x${vp.height}`).toBe(true);
  }

  // Toggle Section headings off and on (R6: there and back)
  await page.setViewportSize({ width: 1240, height: 840 });
  const readChi = page.locator(".manuscript-read");
  const headings = readChi.getByRole("checkbox", { name: "Section headings" });
  await expect(headings).toBeChecked();
  await expect(readChi.locator("h2.read-title").filter({ hasText: "Introduction" })).toBeVisible();
  await headings.uncheck();
  await expect(readChi.locator("h2.read-title").filter({ hasText: "Introduction" })).toHaveCount(0);
  expect((await firstPaperBlock(readChi, true)).text).toContain("A Study of Examples");
  await headings.check();
  await expect(readChi.locator("h2.read-title").filter({ hasText: "Introduction" })).toBeVisible();
  expect((await firstPaperBlock(readChi, true)).text).toContain("A Study of Examples");

  // 2. APA 7 student paper project
  await createFromTemplate(page, "APA 7 student paper", "APA Project Name");
  const apaIds = await seedProjectSections(page, {
    Introduction: "APA introduction paragraph.",
  });
  for (const paged of [true, false]) {
    const read = await openRead(page, paged);
    const first = await firstPaperBlock(read, paged);
    expect(first.tag, `APA paged=${paged} first tag`).not.toBe("h1");
    expect(first.text, `APA paged=${paged} first block`).toContain("Title of the paper");
    await expect(read.locator("h1").filter({ hasText: "APA Project Name" })).toHaveCount(0);
    await expect(read.locator("h2.read-title").filter({ hasText: "Title page" })).toHaveCount(0);
    await expect(read.locator(`#read-${apaIds["Title page"]}`)).toBeAttached();
  }

  // 3. Blank project keeps h1 with project name as first block
  await createFromTemplate(page, "Blank", "Blank Project Name");
  await seedProjectSections(page, { Opening: "First paragraph of blank." });
  for (const paged of [true, false]) {
    const read = await openRead(page, paged);
    const first = await firstPaperBlock(read, paged);
    expect(first.tag, `Blank paged=${paged} first tag`).toBe("h1");
    expect(first.text, `Blank paged=${paged} first text`).toBe("Blank Project Name");
  }
});

test("Identical authored title, empty title page anchor, and Table of contents order on title-page projects", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });

  // 1. Authored title identical to project name: appears once as authored paragraph, no extra h1
  await createFromTemplate(page, "Chicago", "A Study of Examples");
  await seedProjectSections(page, {
    "Title page": "A Study of Examples",
    Introduction: "Body prose.",
  });
  for (const paged of [true, false]) {
    const read = await openRead(page, paged);
    await expect(read.locator("h1")).toHaveCount(0);
    const first = await firstPaperBlock(read, paged);
    expect(first.text).toBe("A Study of Examples");
    const occurrences = await read.evaluate((root) => {
      const container = root.querySelector(".writing-surface") ?? root;
      return (container.textContent ?? "").split("A Study of Examples").length - 1;
    });
    expect(occurrences, `identical title count paged=${paged}`).toBe(1);
  }

  // 2. Empty title page still has reachable #read-<id> anchor and no "Title page" heading
  await createFromTemplate(page, "Chicago", "Empty Title Project");
  const emptyIds = await seedProjectSections(page, {
    "Title page": "",
    Introduction: "Body after empty title page.",
  });
  for (const paged of [true, false]) {
    const read = await openRead(page, paged);
    await expect(read.locator("h1")).toHaveCount(0);
    await expect(read.locator("h2.read-title").filter({ hasText: "Title page" })).toHaveCount(0);
    await expect(read.locator(`#read-${emptyIds["Title page"]}`)).toBeAttached();
    await page.locator('.sidebar-group[data-group="manuscript"] .spy-rail > button.spy-line[aria-label="Go to Title page"]').click();
    const top = await read.locator(`#read-${emptyIds["Title page"]}`).evaluate((el) => el.getBoundingClientRect().top);
    expect(top).toBeGreaterThanOrEqual(-4);
    expect(top).toBeLessThan(840);
  }

  // 3. Table of contents on: title page leads, Contents follows title page, no "Title page" entry in Contents
  await createFromTemplate(page, "Chicago", "TOC Title Project");
  await seedProjectSections(
    page,
    {
      "Title page": "A Study of Examples",
      Introduction: "Intro prose.",
    },
    { toc: true },
  );
  for (const paged of [true, false]) {
    const read = await openRead(page, paged);
    const first = await firstPaperBlock(read, paged);
    expect(first.text, `TOC paged=${paged} first block`).toContain("A Study of Examples");

    const tocCheck = await read.evaluate((root) => {
      const text = (root.querySelector(".writing-surface") ?? root).textContent ?? "";
      const titleIdx = text.indexOf("A Study of Examples");
      const contentsIdx = text.indexOf("Contents");
      const tocEl = root.querySelector(".read-contents, nav[aria-label='Contents'], .toc") as HTMLElement | null;
      const tocText = tocEl ? tocEl.innerText : text.slice(contentsIdx, text.indexOf("Intro prose."));
      return { titleIdx, contentsIdx, tocText };
    });
    expect(tocCheck.titleIdx, `TOC paged=${paged} title present`).toBeGreaterThanOrEqual(0);
    expect(tocCheck.contentsIdx, `TOC paged=${paged} Contents follows title`).toBeGreaterThan(tocCheck.titleIdx);
    expect(tocCheck.tocText, `TOC paged=${paged} lists Introduction`).toContain("Introduction");
    expect(tocCheck.tocText, `TOC paged=${paged} omits Title page`).not.toContain("Title page");
  }
});

test("RD-12 screenshots at 2560 x 1415, 1240 x 840, and 862 x 682, light and dark, Plain and Color", async ({ page }) => {
  test.setTimeout(180_000);
  fs.mkdirSync(SHOT_DIR, { recursive: true });

  const setLook = async (scheme: "light" | "dark", palette: "plain" | "color") => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.evaluate(
      ({ theme, palette }) => {
        localStorage.setItem("folio.workspace.appearance", JSON.stringify({ theme, palette, sections: true }));
      },
      { theme: scheme, palette },
    );
    await page.reload();
  };

  // Capture Chicago (headings on & off), APA (headings on & off), and Blank across sizes/themes/palettes
  const vps = [
    { name: "2560", width: 2560, height: 1415 },
    { name: "1240", width: 1240, height: 840 },
    { name: "862", width: 862, height: 682 },
  ];

  // Chicago project
  await createFromTemplate(page, "Chicago", "Chicago Study");
  await seedProjectSections(page, {
    "Title page": "A Study of Examples",
    Introduction: "Opening paragraph of the Chicago paper.",
  });
  for (const vp of vps) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    for (const scheme of ["light", "dark"] as const) {
      for (const palette of ["plain", "color"] as const) {
        await setLook(scheme, palette);
        const read = await openRead(page, true);
        const hbox = read.getByRole("checkbox", { name: "Section headings" });
        for (const hOn of [true, false]) {
          await hbox.setChecked(hOn);
          await settleAnimations(page);
          await page.screenshot({
            path: path.join(SHOT_DIR, `chicago-${vp.name}-${scheme}-${palette}-h${hOn ? "1" : "0"}.png`),
            animations: "disabled",
          });
        }
      }
    }
  }

  // APA project
  await createFromTemplate(page, "APA 7 student paper", "APA Paper");
  await seedProjectSections(page, {
    Introduction: "Opening paragraph of the APA paper.",
  });
  for (const vp of vps) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    for (const scheme of ["light", "dark"] as const) {
      for (const palette of ["plain", "color"] as const) {
        await setLook(scheme, palette);
        const read = await openRead(page, true);
        const hbox = read.getByRole("checkbox", { name: "Section headings" });
        for (const hOn of [true, false]) {
          await hbox.setChecked(hOn);
          await settleAnimations(page);
          await page.screenshot({
            path: path.join(SHOT_DIR, `apa-${vp.name}-${scheme}-${palette}-h${hOn ? "1" : "0"}.png`),
            animations: "disabled",
          });
        }
      }
    }
  }

  // Blank project
  await createFromTemplate(page, "Blank", "Blank Paper");
  await seedProjectSections(page, { Opening: "Opening paragraph of the blank paper." });
  for (const vp of vps) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    for (const scheme of ["light", "dark"] as const) {
      for (const palette of ["plain", "color"] as const) {
        await setLook(scheme, palette);
        await openRead(page, true);
        await settleAnimations(page);
        await page.screenshot({
          path: path.join(SHOT_DIR, `blank-${vp.name}-${scheme}-${palette}.png`),
          animations: "disabled",
        });
      }
    }
  }
});

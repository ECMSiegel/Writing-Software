import { test, expect, type Page } from "@playwright/test";
import { create, setPageView } from "./pages-helpers";
import { addSection } from "./helpers/sidebar";

// WS-20: when two open panes' titles start the same, each title keeps the word that tells it apart (the tail) and
// only the start (the head) is cut; the whole title shows in the tip and in the top bar.

const START =
  "The committee's report on the future of public housing in the northern districts of the city, with notes on funding, staffing and the long wait for a first reply: ";
const HOUSING = START + "housing";
const TRANSPORT = START + "transport";
const EDUCATION = START + "education";

const row = (page: Page, title: string) => page.locator(".sidebar .entry-main").filter({ hasText: title });
const beside = (page: Page, title: string) => row(page, title).click({ modifiers: ["ControlOrMeta"] });
const crumb = (page: Page) => page.getByRole("button", { name: "Rename section" });

async function panes(page: Page, project: string, titles: string[]) {
  await create(page, project);
  await setPageView(page, false);
  for (const title of titles) await addSection(page, title);
  await row(page, titles[0]).click();
  for (const title of titles.slice(1)) await beside(page, title);
  await expect(page.locator(".split-pane")).toHaveCount(titles.length);
}

const measure = (page: Page) =>
  page.locator(".split-pane").evaluateAll((all) =>
    all.map((pane) => {
      const header = (pane.querySelector(".split-pane-header") as HTMLElement).getBoundingClientRect();
      const close = (pane.querySelector(".split-close") as HTMLElement).getBoundingClientRect();
      return { height: header.height, closeX: close.x };
    }),
  );

const heads = (page: Page) => page.locator(".split-pane-title-head");
const tails = (page: Page) => page.locator(".split-pane-title-tail");

async function expectTailsWhole(page: Page, tailTexts: string[]) {
  await expect(tails(page)).toHaveText(tailTexts);
  const fits = await tails(page).evaluateAll((all) => all.map((el) => el.scrollWidth <= el.clientWidth));
  expect(fits).toEqual(tailTexts.map(() => true));
}

for (const size of [
  { width: 1240, height: 840 },
]) {
  test(`(a)(b)(c)(d)(f) two panes at ${size.width} x ${size.height}: the tail is whole, the head is cut, the tip and top bar show the whole title`, async ({ page }) => {
    await page.setViewportSize(size);
    await panes(page, "Pane titles two", [HOUSING, TRANSPORT]);
    const before = await measure(page);
    // (a) each pane shows its distinguishing word whole and the two visible texts differ.
    await expectTailsWhole(page, ["housing", "transport"]);
    // (b) the head is cut with a real ellipsis, and the title's text is the whole title.
    const cut = await heads(page).evaluateAll((all) =>
      all.map((el) => ({ cut: el.scrollWidth > el.clientWidth, overflow: getComputedStyle(el).textOverflow })),
    );
    expect(cut).toEqual([{ cut: true, overflow: "ellipsis" }, { cut: true, overflow: "ellipsis" }]);
    await expect(page.locator(".split-pane-title")).toHaveText([HOUSING, TRANSPORT]);
    // (c) resting the pointer on a cut title shows the whole title in a tooltip.
    await heads(page).first().hover();
    await expect(page.getByRole("tooltip")).toHaveText(HOUSING);
    await page.mouse.move(5, 5);
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    // (d) the keyboard path: a pane's editor focused, the top bar names that pane's whole title.
    await page.getByRole("textbox", { name: "Writing editor", exact: true }).click();
    await expect(crumb(page)).toHaveText(HOUSING);
    await page.getByRole("textbox", { name: "Writing editor, right pane" }).click();
    await expect(crumb(page)).toHaveText(TRANSPORT);
    await expect(page.locator('.split-pane[data-focused] .split-pane-title')).toHaveText(TRANSPORT);
    // (f) the header's height and the close button's x did not change.
    const after = await measure(page);
    for (let i = 0; i < before.length; i++) {
      expect(Math.abs(after[i].height - before[i].height)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(after[i].closeX - before[i].closeX)).toBeLessThanOrEqual(0.5);
    }
  });
}

test("(a) three panes at 1800 x 1000 each keep the word that tells them apart", async ({ page }) => {
  await page.setViewportSize({ width: 1800, height: 1000 });
  await panes(page, "Pane titles three", [HOUSING, TRANSPORT, EDUCATION]);
  await expectTailsWhole(page, ["housing", "transport", "education"]);
  await expect(page.locator(".split-pane-title")).toHaveText([HOUSING, TRANSPORT, EDUCATION]);
});

test("(e) titles that differ early are drawn as before, with no tail", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await panes(page, "Pane titles early", ["Introduction", "Conclusion"]);
  await expect(page.locator(".split-pane-title")).toHaveText(["Introduction", "Conclusion"]);
  await expect(tails(page)).toHaveCount(0);
  await expect(heads(page)).toHaveCount(0);
});

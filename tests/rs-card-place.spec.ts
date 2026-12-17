import { expect, test, type Page } from "@playwright/test";
import { create, setPageView } from "./pages-helpers";

// RS-9: after Cite here the floating citation card says where the citation went ("Inserted in <section title>.", in
// its visible status, RS-D16); lookup, form and confirmation stay anchored to one corner (scene "Citation card").
// The card's position is unchanged (the owner's choice, Unknowns 2: the default keeps "top at the measured top").

async function openCard(page: Page, title: string, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.addInitScript(() => {
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ floating: true }));
  });
  await page.goto("/");
  await create(page, title);
  await setPageView(page, true);
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await editor.pressSequentially("Evidence here.");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  const card = page.locator(".citation-card");
  await expect(card).toBeVisible();
  return card;
}

async function toPreview(page: Page) {
  const card = page.locator(".citation-card");
  await card.getByRole("button", { name: "Enter manually" }).click();
  await card.getByLabel("Authors", { exact: true }).fill("Ada Okafor");
  await card.getByLabel("Title", { exact: true }).fill("Coastal Methods");
  await card.getByLabel("Year", { exact: true }).fill("2019");
}

const corner = async (page: Page) => {
  // After the card's own entrance animation (it slides in when it first shows: 8 px down over about 200 ms). MAC-1: by
  // polling until no motion runs in it and its top is the same two frames running; awaiting the animations found at
  // once read the card at the start of its slide when the motion had not begun yet.
  await expect
    .poll(() =>
      page.locator(".citation-card").evaluate(
        (el) =>
          new Promise<boolean>((done) => {
            const top = el.getBoundingClientRect().top;
            requestAnimationFrame(() =>
              requestAnimationFrame(() =>
                done(el.getBoundingClientRect().top === top && el.getAnimations({ subtree: true }).every((a) => a.playState !== "running")),
              ),
            );
          }),
      ),
    )
    .toBe(true);
  const box = (await page.locator(".citation-card").boundingBox())!;
  return { left: box.x, top: box.y };
};

test("after Cite here the card says which section the citation went into", async ({ page }) => {
  const card = await openCard(page, "RS-9 inserted in", 2560, 1415);
  const section = (await page.getByRole("button", { name: "Rename section" }).innerText()).trim();
  await expect(card.getByRole("status")).toHaveText("");
  await toPreview(page);
  await expect(card.getByRole("status")).toHaveText("");
  await card.getByRole("button", { name: "Cite here", exact: true }).click();
  await expect(card).toHaveAttribute("data-stage", "cited");
  await expect(card.getByRole("status")).toHaveText(`Inserted in ${section}.`);
});

test("opening the card on an existing citation says nothing about inserting", async ({ page }) => {
  const card = await openCard(page, "RS-9 existing", 2560, 1415);
  const status = card.getByRole("status");
  const markers = page.getByRole("textbox", { name: "Writing editor", exact: true }).locator("[data-footnote-id]");
  // Two citations made by this card: A, then (after Add another) B.
  await toPreview(page);
  await card.getByRole("button", { name: "Cite here", exact: true }).click();
  await expect(status).toHaveText(/^Inserted in /);
  await card.getByRole("button", { name: "Add another", exact: true }).click();
  await expect(card).toHaveAttribute("data-stage", "new");
  await expect(status).toHaveText("");
  await card.getByRole("button", { name: "Enter manually" }).click();
  await card.getByLabel("Authors", { exact: true }).fill("Ben Hale");
  await card.getByLabel("Title", { exact: true }).fill("Tide Tables");
  await card.getByLabel("Year", { exact: true }).fill("2001");
  await card.getByRole("button", { name: "Cite here", exact: true }).click();
  await expect(status).toHaveText(/^Inserted in /);
  await expect(markers).toHaveCount(2);
  // While the card is open, a click on the other, existing marker switches the card to it: nothing was inserted.
  await markers.first().click();
  await expect(card).toHaveAttribute("data-stage", "cited");
  await expect(card.getByText("Coastal Methods", { exact: true }).first()).toBeVisible();
  await expect(status).toHaveText("");
  // Closed, then opened on an existing citation by its marker: nothing was inserted.
  await card.getByRole("button", { name: "Close citation card", exact: true }).click();
  await expect(card).toHaveCount(0);
  await markers.last().click();
  await expect(card).toHaveAttribute("data-stage", "cited");
  await expect(status).toHaveText("");
});

test("lookup, form and confirmation keep the card's top-left corner", async ({ page }, testInfo) => {
  const card = await openCard(page, "RS-9 one corner", 2560, 1415);
  const at = { new: await corner(page) } as Record<string, { left: number; top: number }>;
  await toPreview(page);
  at.preview = await corner(page);
  await card.getByRole("button", { name: "Cite here", exact: true }).click();
  await expect(card).toHaveAttribute("data-stage", "cited");
  at.cited = await corner(page);
  for (const stage of ["preview", "cited"]) {
    expect(Math.abs(at[stage].left - at.new.left), `${stage} left`).toBeLessThanOrEqual(1);
    expect(Math.abs(at[stage].top - at.new.top), `${stage} top`).toBeLessThanOrEqual(1);
  }
  // Recorded, not asserted (the position is the owner's choice): the card's top against the formatting bar's bottom.
  const bar = await page.locator(".format-bar").first().boundingBox();
  if (bar) testInfo.annotations.push({ type: "gap under the formatting bar", description: `${(at.cited.top - (bar.y + bar.height)).toFixed(1)} px` });
});

// SHOTS: 2560 x 1415 first, then 1440 x 900: the card in the cited stage; light and dark.
for (const scheme of ["light", "dark"] as const) {
  test(`pictures: the card after Cite here (${scheme})`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: scheme });
    const card = await openCard(page, `RS-9 shots ${scheme}`, 2560, 1415);
    await toPreview(page);
    await card.getByRole("button", { name: "Cite here", exact: true }).click();
    await expect(card.getByRole("status")).toHaveText(/^Inserted in /);
    for (const [w, h] of [[2560, 1415], [1440, 900]] as const) {
      await page.setViewportSize({ width: w, height: h });
      await expect(card).toBeVisible();
      await page.mouse.move(5, 5);
      await page.screenshot({ path: testInfo.outputPath(`card-cited-${w}x${h}-${scheme}.png`) });
    }
  });
}

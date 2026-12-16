import { expect, test, type Page } from "@playwright/test";
import { create, setPageView } from "./pages-helpers";

// RS-8: the floating citation card. Look up and Cite here take the shared filled `primary` look (RS-D14); the Source
// type value is the text colour, not a link's; in the card Year and ISBN are as wide as Title; the visible status line
// sits above the buttons and keeps to lookup progress and errors (RS-D16), the step-by-step texts going to a hidden live
// region; after Cite here the card is named "Edit citation" (RS-D15). Scene "Citation card": at a 600 px window the
// preview and Cite here can be read and reached together.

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
  await card.getByLabel("ISBN", { exact: true }).fill("9780000000002");
}

/** Colour and background of a card element, with the card's text and accent colours resolved by probes. */
const look = (page: Page, selector: string) =>
  page.evaluate((sel) => {
    const card = document.querySelector<HTMLElement>(".citation-card")!;
    const probe = (prop: "color" | "backgroundColor", value: string) => {
      const el = document.createElement("span");
      el.style[prop] = value;
      card.appendChild(el);
      const out = getComputedStyle(el)[prop];
      el.remove();
      return out;
    };
    const el = card.querySelector<HTMLElement>(sel);
    const cs = el ? getComputedStyle(el) : null;
    return { text: probe("color", "var(--text)"), accent: probe("backgroundColor", "var(--accent)"), color: cs?.color, background: cs?.backgroundColor };
  }, selector);

const button = (page: Page, name: string) => page.locator(".citation-card").getByRole("button", { name, exact: true });
const width = async (page: Page, label: string) => (await page.locator(".citation-card").getByLabel(label, { exact: true }).boundingBox())!.width;

test("the card's buttons, Source type colour, field widths, status place and heading", async ({ page }) => {
  await openCard(page, "RS-8 card look", 2560, 1415);
  // New stage: Look up is filled.
  await page.locator(".citation-card #citation-card-lookup").fill("10.1000/xyz");
  const lookUp = await page.locator(".citation-card").getByRole("button", { name: "Look up", exact: true }).evaluate((el) => getComputedStyle(el).backgroundColor);
  const tokens = await look(page, ".citation-card-head");
  expect.soft(lookUp, "Look up has a filled background").toBe(tokens.accent);

  // Preview stage.
  await toPreview(page);
  const type = await look(page, ".citation-card .dropdown-button");
  expect.soft(type.color, "Source type value is the text colour").toBe(type.text);
  const title = await width(page, "Title");
  expect.soft(Math.abs(await width(page, "Year") - title), "Year as wide as Title").toBeLessThanOrEqual(1);
  expect.soft(Math.abs(await width(page, "ISBN") - title), "ISBN as wide as Title").toBeLessThanOrEqual(1);
  const cite = await button(page, "Cite here").evaluate((el) => getComputedStyle(el).backgroundColor);
  expect.soft(cite, "Cite here has a filled background").toBe(type.accent);
  const status = (await page.locator(".citation-card-status").boundingBox())!;
  const actions = (await page.locator(".citation-card-actions").boundingBox())!;
  expect.soft(status.y + status.height, "the status line is above the action buttons").toBeLessThanOrEqual(actions.y + 0.5);
  await expect.soft(page.locator(".citation-card-status"), "no step-by-step text in the visible status").not.toContainText("Enter the details");

  // Cited stage.
  await button(page, "Cite here").click();
  const card = page.getByRole("dialog", { name: "Edit citation", exact: true });
  await expect(card).toBeVisible();
  await expect(card.getByRole("heading", { name: "Edit citation", exact: true })).toBeVisible();
  await expect(card.getByText("Enter the details, then choose Cite here")).toHaveCount(0);
  await expect(page.locator(".citation-card-status")).not.toContainText("Citation inserted");
  // The step-by-step text is still announced, in the hidden live region.
  await expect(page.locator(".citation-card .visually-hidden[aria-live]")).toHaveText("Citation inserted. Add a page number if needed.");
  // Add another: an add card again.
  await card.getByRole("button", { name: "Add another", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Add a citation", exact: true })).toBeVisible();
});

test("a disabled link button in the card is muted, not the accent (repair)", async ({ page }) => {
  await openCard(page, "RS-8 disabled link", 2560, 1415);
  // Enter manually is disabled while a lookup runs (disabled={lookup.busy}); the attribute stands in for that state.
  const colours = await page.locator(".citation-card").getByRole("button", { name: "Enter manually", exact: true }).evaluate((el) => {
    el.setAttribute("disabled", "");
    const probe = document.createElement("span");
    probe.style.color = "var(--muted)";
    el.closest(".citation-card")!.appendChild(probe);
    const muted = getComputedStyle(probe).color;
    probe.remove();
    return { muted, button: getComputedStyle(el).color };
  });
  expect(colours.button, "disabled Enter manually").toBe(colours.muted);
});

test("scene Citation card: at 1440 x 600 the preview and Cite here are read and reached together", async ({ page }) => {
  await openCard(page, "RS-8 short window", 1440, 600);
  await toPreview(page);
  await page.locator(".citation-card-body").evaluate((el) => { el.scrollTop = el.scrollHeight; });
  const m = await page.evaluate(() => {
    const r = (el: Element) => el.getBoundingClientRect();
    const card = r(document.querySelector(".citation-card")!);
    const body = r(document.querySelector(".citation-card-body")!);
    const previews = [...document.querySelectorAll(".citation-card .citation-preview")];
    const preview = r(previews[previews.length - 1]);
    const cite = r([...document.querySelectorAll(".citation-card button")].find((b) => b.textContent === "Cite here")!);
    return { card, body, preview, cite, height: innerHeight };
  });
  console.log(`RS-8 short window: card ${m.card.top.toFixed(0)}-${m.card.bottom.toFixed(0)}, body ${m.body.height.toFixed(0)} px tall, preview ${m.preview.top.toFixed(0)}-${m.preview.bottom.toFixed(0)}, Cite here ${m.cite.top.toFixed(0)}-${m.cite.bottom.toFixed(0)}`);
  const inside = (b: DOMRect, outer: { top: number; bottom: number }) => b.top >= outer.top - 0.5 && b.bottom <= outer.bottom + 0.5;
  expect.soft(inside(m.preview, m.body), "the last preview inside the card's body").toBe(true);
  expect.soft(inside(m.cite, m.card) && inside(m.cite, { top: 0, bottom: m.height }), "Cite here inside the card and the window").toBe(true);
  expect.soft(inside(m.card, { top: 0, bottom: m.height }), "the card inside the window").toBe(true);
  expect.soft(m.body.height, "the body is at least 120 px tall").toBeGreaterThanOrEqual(120);
});

// SHOTS: 2560 x 1415 first, then 1440 x 900 and 1440 x 600; new, preview and cited stages; light, dark and Color.
// Question: "Can I read the citation preview and reach the next action together?"
for (const [scheme, palette] of [["light", "Plain"], ["dark", "Plain"], ["light", "Color"]] as const) {
  for (const [w, h] of [[2560, 1415], [1440, 900], [1440, 600]] as const) {
    test(`pictures: ${w} x ${h}, ${scheme}, ${palette}`, async ({ page }, testInfo) => {
      await page.emulateMedia({ colorScheme: scheme });
      if (palette === "Color") await page.addInitScript(() => localStorage.setItem("folio.workspace.appearance", JSON.stringify({ theme: "system", palette: "color" })));
      await openCard(page, `RS-8 shots ${w} ${scheme} ${palette}`, w, h);
      if (palette === "Color") expect(await page.evaluate(() => document.documentElement.dataset.palette)).toBe("color");
      const shoot = async (stage: string) => {
        await page.mouse.move(5, 5);
        await page.screenshot({ path: testInfo.outputPath(`${stage}-${w}x${h}-${scheme}-${palette}.png`) });
      };
      await shoot("new");
      await toPreview(page);
      await page.locator(".citation-card-body").evaluate((el) => { el.scrollTop = el.scrollHeight; });
      await shoot("preview");
      await button(page, "Cite here").click();
      await expect(page.getByRole("dialog", { name: "Edit citation", exact: true })).toBeVisible();
      await shoot("cited");
    });
  }
}

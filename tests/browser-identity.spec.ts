import { expect, test } from "@playwright/test";

// Proof of which browser a run really used: PW_BROWSER=webkit must be WebKit, anything else Chromium.
test("browser identity matches PW_BROWSER", async ({ page, browserName, browser }) => {
  const wanted = process.env.PW_BROWSER === "webkit" ? "webkit" : "chromium";
  expect(browserName).toBe(wanted);
  expect(browser.browserType().name()).toBe(browserName);
  await page.goto("about:blank");
  const agent = await page.evaluate(() => navigator.userAgent);
  expect(agent.includes("Chrome/")).toBe(browserName === "chromium");
  console.log("browser: " + browserName);
});

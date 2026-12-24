import { expect, test } from "@playwright/test";

const UNSUPPORTED_TEXT =
  "This browser is too old for Writing Software. Use the latest Chrome, Edge or Safari.";

test.describe("web shell", () => {
  test("serves strict CSP and cache headers, manifest, icons, and no inline script or external requests", async ({
    page,
  }, testInfo) => {
    const baseUrl = testInfo.project.use.baseURL!;
    const externalRequests: string[] = [];
    let assetCacheHeader = "";

    page.on("request", (req) => {
      const url = req.url();
      if (!url.startsWith(baseUrl) && !url.startsWith("data:") && !url.startsWith("blob:")) {
        externalRequests.push(url);
      }
    });
    page.on("response", (res) => {
      const url = res.url();
      if (url.startsWith(`${baseUrl}/assets/`)) {
        assetCacheHeader = res.headers()["cache-control"] ?? "";
      }
    });

    const response = await page.goto("/");
    expect(response).not.toBeNull();
    const headers = response!.headers();
    const csp = headers["content-security-policy"] ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-src 'self' blob:");
    expect(csp).toContain(
      "connect-src 'self' https://api.crossref.org https://openlibrary.org https://eutils.ncbi.nlm.nih.gov",
    );
    expect(csp).toContain("base-uri 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("form-action 'none'");
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).not.toContain("ipc:");
    expect(csp).not.toContain("asset:");
    expect(csp).not.toContain("unsafe-eval");
    expect(headers["cache-control"]).toBe("no-cache");
    expect(assetCacheHeader).toContain("immutable");

    const html = await response!.text();
    expect(html).toContain("<noscript>");

    const scripts = await page.locator("script").evaluateAll((els) =>
      els.map((el) => ({
        src: el.getAttribute("src"),
        inline: (el.textContent ?? "").trim(),
      })),
    );
    expect(scripts.length).toBeGreaterThan(0);
    for (const s of scripts) {
      expect(s.src).toBeTruthy();
      expect(s.inline).toBe("");
    }
    expect(externalRequests).toEqual([]);

    const manifestRes = await page.request.get("/manifest.webmanifest");
    expect(manifestRes.status()).toBe(200);
    expect(manifestRes.headers()["cache-control"]).toBe("no-cache");
    const manifest = await manifestRes.json();
    expect(manifest.display).toBe("standalone");
    for (const icon of manifest.icons) {
      const iconRes = await page.request.get(icon.src);
      expect(iconRes.status()).toBe(200);
      expect(iconRes.headers()["content-type"]).toContain("image/png");
    }

    const versionRes = await page.request.get("/version.json");
    expect(versionRes.status()).toBe(200);
    const version = await versionRes.json();
    expect(typeof version.commit).toBe("string");
    expect(typeof version.builtAt).toBe("string");
  });

  for (const [scheme, expectedPaper, expectedText] of [
    ["light", "rgb(255, 255, 255)", "rgb(36, 36, 40)"],
    ["dark", "rgb(32, 32, 35)", "rgb(237, 237, 240)"],
  ] as const) {
    test(`unsupported message renders in --ui-font at 13px and --text on --paper when navigator.locks is missing (${scheme})`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "locks", { value: undefined, configurable: true });
      });
      await page.goto("/");

      await expect(page.locator("#root")).toHaveText(UNSUPPORTED_TEXT);
      const unsupported = await page.evaluate(() => (window as { __WS_UNSUPPORTED__?: boolean }).__WS_UNSUPPORTED__);
      expect(unsupported).toBe(true);

      const style = await page.evaluate(() => {
        const cs = getComputedStyle(document.body);
        const rootCs = getComputedStyle(document.documentElement);
        const probe = document.createElement("span");
        probe.style.fontFamily = rootCs.getPropertyValue("--ui-font");
        document.body.appendChild(probe);
        const expectedFontFamily = getComputedStyle(probe).fontFamily;
        probe.remove();
        return {
          fontSize: cs.fontSize,
          color: cs.color,
          backgroundColor: cs.backgroundColor,
          fontFamily: cs.fontFamily,
          uiFont: rootCs.getPropertyValue("--ui-font").trim(),
          expectedFontFamily,
        };
      });
      expect(style.fontSize).toBe("13px");
      expect(style.color).toBe(expectedText);
      expect(style.backgroundColor).toBe(expectedPaper);
      expect(style.uiFont).toBeTruthy();
      expect(style.fontFamily).toBe(style.expectedFontFamily);
    });
  }

  test("boot.css styles the unsupported message cleanly even when /assets/* are not loaded", async ({ page }) => {
    await page.route("**/assets/**", (route) => route.abort());
    await page.emulateMedia({ colorScheme: "light" });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "locks", { value: undefined, configurable: true });
    });
    await page.goto("/");

    await expect(page.locator("#root")).toHaveText(UNSUPPORTED_TEXT);
    const style = await page.evaluate(() => {
      const cs = getComputedStyle(document.body);
      return {
        fontSize: cs.fontSize,
        color: cs.color,
        backgroundColor: cs.backgroundColor,
        fontFamily: cs.fontFamily,
      };
    });
    expect(style.fontSize).toBe("13px");
    expect(style.color).toBe("rgb(36, 36, 40)");
    expect(style.backgroundColor).toBe("rgb(255, 255, 255)");
    expect(style.fontFamily).toContain("-apple-system");
  });

  test("body text follows Interface text size, the same as html", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("folio.workspace.settings", '{"text.scale":1.2}'));
    await page.goto("/");
    const size = (tag: "html" | "body") => page.evaluate((t) => parseFloat(getComputedStyle(document.querySelector(t)!).fontSize), tag);
    await expect.poll(() => size("html")).toBeGreaterThan(13);
    expect(await size("body")).toBe(await size("html"));
  });

  for (const [missing, remove] of [
    [
      "regex lookbehind",
      () => {
        const check = (args: unknown[]) => {
          if (String(args[0]).includes("(?<=")) throw new SyntaxError("Invalid group");
        };
        window.RegExp = new Proxy(RegExp, {
          construct: (target, args) => (check(args), Reflect.construct(target, args)),
          apply: (target, self, args) => (check(args), Reflect.apply(target, self, args)),
        });
      },
    ],
    ["Intl.Segmenter", () => Object.defineProperty(Intl, "Segmenter", { value: undefined, configurable: true })],
  ] as const) {
    test(`unsupported message renders when ${missing} is missing`, async ({ page }) => {
      await page.addInitScript(remove);
      await page.goto("/");
      await expect(page.locator("#root")).toHaveText(UNSUPPORTED_TEXT);
      expect(await page.evaluate(() => (window as { __WS_UNSUPPORTED__?: boolean }).__WS_UNSUPPORTED__)).toBe(true);
    });
  }
});

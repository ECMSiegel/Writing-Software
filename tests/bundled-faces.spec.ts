import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

// G4: the three faces the page names are declared by the app, each with the computer's own face first and the Classic
// PDF's face of the same widths as a file. `document.fonts.check` is true when nothing is declared, so this loads the
// face and looks for it in the set.

for (const name of ["Times New Roman", "Arial", "Courier New"]) {
  test(`${name} is declared and loads in every weight and style`, async ({ page }) => {
    await page.goto("/");
    const loaded = await page.evaluate(async (family) => {
      const looks = ["", "bold ", "italic ", "italic bold "];
      for (const look of looks) await document.fonts.load(`${look}12px "${family}"`);
      return [...document.fonts]
        .filter((face) => face.family.replace(/["']/g, "") === family && face.status === "loaded")
        .map((face) => `${face.weight} ${face.style}`);
    }, name);
    expect([...new Set(loaded)].sort()).toEqual(["400 italic", "400 normal", "700 italic", "700 normal"]);
  });
}

// A computer without those three faces. The built style sheet is served with every local() name made one nobody has, so
// the files are what draws. Plain words come first: WebKit once left the unused second block in error, and then never
// said the fonts were ready (the footnote layout waits for that).
test("without the computer's own faces, the files draw the same widths and the fonts report ready", async ({ page }) => {
  const measure = (text: string) =>
    page.evaluate(async (words) => {
      const spans = ["Times New Roman", "Arial", "Courier New"].map((family) => {
        const span = document.body.appendChild(document.createElement("span"));
        span.style.cssText = `font: 40px "${family}"; font-kerning: none; font-variant-ligatures: none; white-space: nowrap`;
        span.textContent = words;
        span.getBoundingClientRect();
        return span;
      });
      const late = new Promise<string>((done) => setTimeout(() => done("not ready after 10 s"), 10000));
      const ready = await Promise.race([document.fonts.ready.then(() => "ready"), late]);
      return { ready, widths: spans.map((span) => span.getBoundingClientRect().width) };
    }, text);

  const plain = "Evidence 1234";
  const extended = "āčēīšū Łódź";
  await page.goto("/");
  await measure(plain);
  const own = await measure(extended);

  await page.route(/\.css(\?.*)?$/, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replace(/local\([^)]*\)/g, "local(NoSuchFace)") });
  });
  const fetched: string[] = [];
  page.on("request", (request) => {
    if (request.resourceType() === "font") fetched.push(new URL(request.url()).origin);
  });
  await page.reload();
  expect((await measure(plain)).ready).toBe("ready");
  const files = await measure(extended);
  expect(files.ready).toBe("ready");
  // An accent stands over its letter, not beside it (the widths above are the same either way).
  const beside = await page.evaluate(() =>
    ["Times New Roman", "Arial", "Courier New"].map((family) => {
      const pen = document.createElement("canvas").getContext("2d")!;
      pen.font = `100px "${family}"`;
      return Math.round(pen.measureText("ō").actualBoundingBoxRight - pen.measureText("o").actualBoundingBoxRight);
    }),
  );
  expect(Math.max(...beside), String(beside)).toBeLessThan(10);
  // Loose accents over a letter with no composed form.
  expect((await measure("q\u0304 x\u0302 m\u0303")).ready).toBe("ready");
  // Letters neither block's file holds are another font's, and must not leave a block in error either.
  expect((await measure("Ωμέγα Все")).ready).toBe("ready");
  files.widths.forEach((width, index) => expect(Math.abs(width - own.widths[index])).toBeLessThanOrEqual(1));
  expect(fetched.length).toBeGreaterThanOrEqual(6);
  expect([...new Set(fetched)]).toEqual([new URL(page.url()).origin]);
});

// Cousine (every letter one width) stored under the name Arial, so W and i measure the same only when it is what draws.
test("a font the writer added under one of the three names is the one the page shows", async ({ page }) => {
  const data = [...readFileSync("node_modules/@fontsource/cousine/files/cousine-latin-400-normal.woff2")];
  await page.goto("/");
  await page.evaluate(
    (bytes) =>
      new Promise<void>((done, fail) => {
        const open = indexedDB.open("personal-word.fonts", 1);
        open.onupgradeneeded = () => open.result.createObjectStore("fonts", { keyPath: "meta.id" });
        open.onerror = () => fail(open.error);
        open.onsuccess = () => {
          const write = open.result.transaction("fonts", "readwrite");
          const meta = { id: "arial-regular", family: "Arial", style: "regular", fileName: "a.ttf", format: "ttf" };
          write.objectStore("fonts").put({ meta, bytes: new Uint8Array(bytes) });
          write.oncomplete = () => (open.result.close(), done());
          write.onerror = () => fail(write.error);
        };
      }),
    data,
  );
  await page.reload();
  const difference = () =>
    page.evaluate(() => {
      const [wide, narrow] = ["WWWW", "iiii"].map((text) => {
        const span = document.body.appendChild(document.createElement("span"));
        span.style.cssText = 'font: 40px "Arial"; white-space: nowrap';
        span.textContent = text;
        const { width } = span.getBoundingClientRect();
        span.remove();
        return width;
      });
      return Math.round(wide - narrow);
    });
  await expect.poll(difference).toBe(0);
});

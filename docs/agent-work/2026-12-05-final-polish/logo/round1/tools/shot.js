// usage: node shot.js <html> <png> <width> <height>
const { chromium } = require(process.cwd() + "/node_modules/playwright");
(async () => {
  const [html, png, w, h] = process.argv.slice(2);
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
  await p.goto("file://" + html);
  await p.evaluate(() => document.fonts.ready);
  const fam = await p.evaluate(() => getComputedStyle(document.querySelector("text")).fontFamily);
  const ok = await p.evaluate(() => document.fonts.check('700 100px Futura'));
  console.log("font:", fam, "available:", ok);
  await p.screenshot({ path: png, fullPage: true });
  await b.close();
})();

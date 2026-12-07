// compares two SVGs rendered at 1024: prints how many pixels differ by more than a small amount
const fs = require("fs");
const { chromium } = require(process.cwd() + "/node_modules/playwright");
(async () => {
  const [a, b] = process.argv.slice(2).map((f) => fs.readFileSync(f, "utf8"));
  const br = await chromium.launch();
  const p = await br.newPage({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1 });
  await p.setContent(`<body style="margin:0"><canvas id=c width=1024 height=1024></canvas></body>`);
  const res = await p.evaluate(async ([a, b]) => {
    await document.fonts.load('700 100px Futura');
    const draw = async (svg) => {
      const img = new Image();
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
      await img.decode();
      const c = document.createElement("canvas"); c.width = c.height = 1024;
      const x = c.getContext("2d"); x.drawImage(img, 0, 0, 1024, 1024);
      return x.getImageData(0, 0, 1024, 1024).data;
    };
    const A = await draw(a), B = await draw(b);
    let diff = 0, big = 0, white = 0;
    for (let i = 0; i < A.length; i += 4) {
      const d = Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]);
      if (d > 0) diff++; if (d > 120) big++;
      if (B[i] > 200 && B[i + 1] > 200 && B[i + 2] > 200) white++;
    }
    return { differing: diff, clearlyDifferent: big, whitePixelsInSecond: white, total: A.length / 4 };
  }, [a, b]);
  console.log(JSON.stringify(res));
  await br.close();
})();

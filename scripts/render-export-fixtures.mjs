import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createServer } from "vite";

const output = resolve("test-results/export-fixtures");
await mkdir(output, { recursive: true });
const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false },
  appType: "custom",
});
try {
  const [{ createExportFixture }, { exportDocx }, { exportPdf }, { wordFixtures }, { imageAssets }] =
    await Promise.all([
      server.ssrLoadModule("/src/export/export-fixtures.ts"),
      server.ssrLoadModule("/src/export/docx/index.ts"),
      server.ssrLoadModule("/src/export/pdf/index.ts"),
      server.ssrLoadModule("/src/export/wordFixtures.ts"),
      server.ssrLoadModule("/src/export/media-fixtures.ts"),
    ]);
  const project = createExportFixture();
  const [docx, pdf] = await Promise.all([
    exportDocx(project),
    exportPdf(project),
  ]);
  await Promise.all([
    writeFile(
      resolve(output, "export-fixture.docx"),
      new Uint8Array(await docx.arrayBuffer()),
    ),
    writeFile(
      resolve(output, "export-fixture.pdf"),
      new Uint8Array(await pdf.arrayBuffer()),
    ),
  ]);
  const wordOutput = resolve(output, "word");
  await mkdir(wordOutput, { recursive: true });
  for (const [name, build] of Object.entries(wordFixtures)) {
    const blob = await exportDocx(build(), imageAssets());
    await writeFile(resolve(wordOutput, `${name}.docx`), new Uint8Array(await blob.arrayBuffer()));
  }
  process.stdout.write(`Wrote synthetic DOCX and PDF fixtures to ${output}\n`);
} finally {
  await server.close();
}

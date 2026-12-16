import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { inspectImage } from "../../assets/assets";
import type { PendingAsset } from "../../assets/types";
import { withApaFormatting } from "../apaExport";
import { documentBlocks, type ExportProject } from "../document";
import { typstData } from "./data";
import { planFonts } from "./fonts";

const folder = process.env.FX3_PROJECT;

it.skipIf(!folder)("exports the throwaway project for the native Typst check", async () => {
  const source: ExportProject = JSON.parse(readFileSync(join(folder!, "project.json"), "utf8"));
  const assets = new Map<string, PendingAsset>();
  const attachments = join(folder!, "attachments");
  for (const name of readdirSync(attachments)) {
    const match = /^([a-f0-9]{64})\.(jpg|jpeg|png)$/.exec(name);
    if (!match) continue;
    const bytes = new Uint8Array(readFileSync(join(attachments, name)));
    assets.set(match[1], { id: match[1], bytes, meta: inspectImage(bytes) });
  }
  const project = await withApaFormatting(source);
  const model = documentBlocks(project, assets);
  const { plan } = await planFonts(project, model.blocks, { resolve: async () => null });
  const { data, images } = typstData(project, assets, plan, { model });
  expect(data.blocks.length).toBeGreaterThan(0);
  const out = "node_modules/.cache/personal-word-beta/v7/FX-3";
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "doc.json"), JSON.stringify(data));
  writeFileSync(join(out, "image-count"), String(images.length));
  images.forEach((bytes, index) => writeFileSync(join(out, `img-${index}`), bytes));
  console.log(`Typst input: ${data.blocks.length} blocks, ${images.length} pictures`);
});

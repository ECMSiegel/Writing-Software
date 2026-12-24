import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect } from "@playwright/test";
import type { LookSurface } from "../../tests/look-surfaces/types";
import { dialog, openRestore, pick, tidesWithBackup } from "../restore-pages";

const DIALOG = "[role=dialog]:has(> p.dialog-body)";
const PARTS = [`${DIALOG} > h2`, `${DIALOG} > p.dialog-body`, `${DIALOG} > .dialog-result`];

const surfaces: LookSurface[] = [
  {
    name: "restore-picker",
    // With a refusal, so that the sentence is on screen too.
    async open(page) {
      const backup = await tidesWithBackup(page, path.join(tmpdir(), `o16-look-${process.pid}`));
      rmSync(path.join(backup.folder, "attachments", `${backup.picture}.png`));
      await openRestore(page);
      await pick(page, backup.folder);
      await expect(dialog(page).getByRole("status")).toContainText("Nothing was created.");
    },
    checks: [
      { kind: "edge", side: "left", of: "box", items: PARTS },
      { kind: "edge", side: "right", of: "box", items: [`${DIALOG} > p.dialog-body`, `${DIALOG} .dialog-actions > button`] },
      { kind: "apart", items: [...PARTS, `${DIALOG} .dialog-actions > button`, `${DIALOG} > .dialog-close`] },
      { kind: "inside", items: [...PARTS, `${DIALOG} .dialog-actions > button`, `${DIALOG} > .dialog-close`] },
    ],
  },
];

export default surfaces;

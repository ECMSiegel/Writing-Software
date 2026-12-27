import { defineAction } from "../core";
import { pasteWithoutFormatting } from "../../editor/pastePlain";

// In the page the key is ProseMirror's own (it takes Shift for plain), in the Mac app it is the menu's: so it is fixed.
defineAction({ id: "pasteWithoutFormatting", label: "Paste without formatting", group: "Edit", where: "editor", order: 25,
  changesWriting: true,
  fixedChord: true, defaultChord: { key: "v", meta: true, shift: true }, yieldsToSaved: true,
  enabled: (ctx) => !!ctx.editor,
  run: (ctx, _target, origin) => pasteWithoutFormatting(ctx, origin) });

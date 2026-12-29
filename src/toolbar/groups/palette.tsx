import { Command } from "lucide-react";
import { getAction, runAction } from "../../actions/registry";
import { coarsePointer, defineToolbarGroup } from "../core";

// Only where a finger is the pointer: without keys nothing else opens the palette, and Find, Paste without formatting,
// alt text and more are found only there.
if (coarsePointer()) {
  defineToolbarGroup({
    id: "palette",
    order: 170,
    overflowRank: "always",
    fixed: true,
    end: true,
    render: ({ ctx, icon }) =>
      icon({ id: "palette", label: getAction("commandPalette")!.label, icon: Command, run: () => runAction("commandPalette", ctx) }),
  });
}

// Format > Edit page header and Edit page footer: the keyboard's way to the field a double-click opens (F8).
import { requestPageEdgeEdit } from "../../editor/PageEdges";
import { defineAction } from "../core";

(["header", "footer"] as const).forEach((side, i) =>
  defineAction({
    id: side === "header" ? "page.editHeader" : "page.editFooter",
    label: `Edit page ${side}`,
    group: "Format",
    where: "editor",
    order: 240 + i * 10, // after alignment (200), before the colours (300)
    words: [side],
    enabled: (ctx) => !!ctx.project && !!ctx.writer?.isPageView(),
    run: (ctx) => requestPageEdgeEdit(side, ctx.editor),
  }),
);

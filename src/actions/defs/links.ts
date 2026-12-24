import { makeLink } from "../../native/links";
import { capabilities } from "../../web/capabilities";
import type { AppContext } from "../context";
import { defineAction } from "../core";

async function copy(ctx: AppContext, url: string, what: string) {
  try {
    await navigator.clipboard.writeText(url);
    ctx.notify(`${what} link copied.`);
  } catch {
    ctx.notify(
      "Could not copy the link. Check clipboard permission and try again.",
    );
  }
}

defineAction({
  id: "project.copyLink",
  label: "Copy project link",
  menuLabel: "Copy link",
  group: "File",
  where: "projects",
  target: "project",
  enabled: (_ctx, target) => capabilities.copyLinks() && !!target?.id,
  run: (ctx, target) => {
    if (target?.id) return copy(ctx, makeLink(target.id), "Project");
  },
});

defineAction({
  id: "section.copyLink",
  label: "Copy section link",
  menuLabel: "Copy link",
  group: "File",
  where: "editor",
  target: "section",
  enabled: (ctx, target) =>
    capabilities.copyLinks() &&
    !!ctx.project &&
    !!target?.id &&
    ctx.project.entries.some(
      (entry) => entry.id === target.id && entry.kind === "section",
    ),
  run: (ctx, target) => {
    if (!ctx.project || !target?.id) return;
    if (
      !ctx.project.entries.some(
        (entry) => entry.id === target.id && entry.kind === "section",
      )
    )
      return;
    return copy(ctx, makeLink(ctx.project.id, target.id), "Section");
  },
});

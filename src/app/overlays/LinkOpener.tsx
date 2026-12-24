import { useEffect, useRef } from "react";
import type { AppContext } from "../../actions/context";
import { clickPreviewMenu } from "../../native/menu";
import { onOpenLink, parseLink, previewOpenLink } from "../../native/links";
import { desktop } from "../../storage";
import { capabilities } from "../../web/capabilities";
import { defineOverlay } from "../overlays";

function LinkOpener({ ctx }: { ctx: AppContext }) {
  const context = useRef(ctx);
  context.current = ctx;
  const canOpenLinks = Boolean(ctx.app.openProjectLink);

  useEffect(() => {
    if (!canOpenLinks) return;
    const subscription = new AbortController();
    const { signal } = subscription;
    let stop: (() => void) | undefined;
    let pending = Promise.resolve();

    const handleLinks = (urls: string[]) => {
      for (const url of urls) {
        const link = parseLink(url);
        if (!link) continue;
        pending = pending.then(async () => {
          if (signal.aborted) return;
          try {
            await context.current.app.openProjectLink?.(
              link.projectId,
              link.sectionId,
            );
          } catch {
            if (!signal.aborted)
              context.current.notify("Could not open the Writing Software link.");
          }
        });
      }
    };
    void onOpenLink(handleLinks, signal).then(
      (unlisten) => {
        if (signal.aborted) unlisten();
        else stop = unlisten;
      },
      () => {
        if (!signal.aborted)
          context.current.notify("Could not listen for Writing Software links.");
      },
    );

    return () => {
      subscription.abort();
      stop?.();
    };
  }, [canOpenLinks]);

  // Browser preview only: the page stands in for the Mac's "open link" event (tests use this).
  useEffect(() => {
    if (desktop) return;
    const onPreviewLink = (event: Event) => {
      const urls = (event as CustomEvent<string[]>).detail;
      if (Array.isArray(urls)) previewOpenLink(urls);
    };
    // Same idea for the menu bar (Cmd+comma is a menu key): detail is the menu item id.
    const onPreviewMenu = (event: Event) => clickPreviewMenu(String((event as CustomEvent<string>).detail));
    window.addEventListener("personal-word:preview-open-link", onPreviewLink);
    window.addEventListener("personal-word:preview-menu-click", onPreviewMenu);
    return () => {
      window.removeEventListener("personal-word:preview-open-link", onPreviewLink);
      window.removeEventListener("personal-word:preview-menu-click", onPreviewMenu);
    };
  }, []);

  return null;
}

defineOverlay({ id: "linkOpener", render: (ctx) => (capabilities.copyLinks() ? <LinkOpener ctx={ctx} /> : null) });

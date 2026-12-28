import { useEffect, useRef } from "react";
import type { AppContext } from "../../actions/context";
import { withdrawNotice } from "../../components/noticeQueue";
import { applyUpdate, registerServiceWorker } from "../../web/registerSw";
import { defineOverlay } from "../overlays";

/** The browser version only: registers its worker once, and offers a new version in the ordinary notice. */
function WebUpdate({ ctx }: { ctx: AppContext }) {
  const notify = useRef(ctx.notify);
  notify.current = ctx.notify;
  useEffect(() => {
    // Several parts of the app can be lost at once: one offer waits, not one for each.
    const offer = (text: string) => {
      withdrawNotice(text);
      notify.current(text, { label: "Update now", run: () => void update() });
    };
    const update = async () => {
      notify.current("");
      const done = await applyUpdate();
      if (!done.applied) offer(`The update waits: ${done.message}`);
    };
    void registerServiceWorker(offer, (text) => notify.current(text));
  }, []);
  return null;
}

// The compile-time test that picks the web home (storeHomes/home.ts), so no other build holds any of this.
if (import.meta.env.VITE_FOLIO_HOME === "web" && import.meta.env.PROD)
  defineOverlay({ id: "webUpdate", render: (ctx) => <WebUpdate ctx={ctx} /> });

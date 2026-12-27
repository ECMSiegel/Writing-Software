import { useEffect, useRef, useState } from "react";
import type { AppContext } from "../../actions/context";
import { Trash } from "../../library/Trash";
import { sweepTrash } from "../../native/trash";
import { wordsWithoutPath } from "../../save-queue";
import { trashDays } from "../../settings/defs/trash";
import { useSetting } from "../../settings/store";
import { defineOverlay } from "../overlays";

function TrashSweep({ ctx }: { ctx: AppContext }) {
  const [days] = useSetting(trashDays);
  const [open, setOpen] = useState(false);
  const swept = useRef(false);
  const current = useRef(ctx);
  current.current = ctx;

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener("personal-word:open-trash", show);
    return () => window.removeEventListener("personal-word:open-trash", show);
  }, []);
  useEffect(() => {
    if (swept.current) return;
    swept.current = true;
    void sweepTrash(days).catch((error) => {
      current.current.notify("Recently deleted could not be cleaned up: " + wordsWithoutPath(error));
    }).then(() => {
      // After a refusal too: the others may have gone.
      window.dispatchEvent(new Event("personal-word:trash-changed"));
    });
  }, [days]);

  return open ? <Trash onClose={() => setOpen(false)} /> : null;
}

defineOverlay({ id: "trashSweep", render: (ctx) => <TrashSweep ctx={ctx} /> });

import { useEffect, useState } from "react";
import type { Source } from "./types";
import { readablePage } from "./pageCopy";
import { storage } from "../storage";
import { formatDate } from "../dates";

export function PageCopyView({ projectId, source }: { projectId: string; source: Source }) {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState("");
  const snapshot = source.snapshot;

  useEffect(() => {
    let active = true;
    setText(null);
    setError("");
    if (!snapshot) {
      setError("This source has no saved page copy.");
      return () => { active = false; };
    }
    storage.readPageCopy(projectId, source.id, snapshot.assetId)
      .then((asset) => {
        if (active) setText(readablePage(new TextDecoder("utf-8", { fatal: true }).decode(asset.bytes)));
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : String(cause));
      });
    return () => { active = false; };
  }, [projectId, snapshot?.assetId]);

  return (
    <section className="stack panel" aria-labelledby="saved-page-copy-title">
      <h2 id="saved-page-copy-title">Saved page copy</h2>
      {source.url && <p>Address: {source.url}</p>}
      {snapshot && <p>Saved: {formatDate(new Date(snapshot.fetchedAt), true)}</p>}
      {error ? <p role="alert">{error}</p> : text === null ? <p role="status">Loading saved page…</p> : <pre>{text}</pre>}
    </section>
  );
}

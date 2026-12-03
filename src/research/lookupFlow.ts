export type PageCopy = { assetId: string; fetchedAt: string };

export interface LookupFlowSteps {
  /** False once the panel has closed or another project is open: from then on nothing is written. */
  alive(): boolean;
  /** Puts the looked-up source into the project data (no page copy yet). */
  addSource(): void;
  /** Waits until the project data is saved. */
  flush(): Promise<void>;
  /** Stores the page bytes for the source. Storage refuses a source that is not saved yet. */
  keep(): Promise<PageCopy>;
  /** True while the source is still in the project (it may be deleted during the waits). */
  stillThere(): boolean;
  /** Writes the snapshot reference onto the source. */
  patch(copy: PageCopy): void;
}

/** True while the panel that started a lookup is still mounted and still shows the project it started in. */
export const sameRun = (mounted: { current: boolean }, project: { current: string | undefined }, startedIn: string | undefined) =>
  () => mounted.current && project.current === startedIn;

/**
 * The source goes in and is saved BEFORE its page copy is stored: storage refuses a copy for a source it has not
 * saved, and a snapshot reference must never be written before its bytes are stored.
 */
export async function runLookupFlow(steps: LookupFlowSteps, wantsCopy: boolean): Promise<"kept" | "failed" | "none" | "removed" | "stopped"> {
  if (!steps.alive()) return "stopped";
  steps.addSource();
  if (!wantsCopy) return "none";
  let copy: PageCopy;
  try {
    await steps.flush();
    if (!steps.alive()) return "stopped";
    copy = await steps.keep();
  } catch {
    return "failed";
  }
  if (!steps.alive()) return "stopped";
  if (!steps.stillThere()) return "removed";
  steps.patch(copy);
  // The reference is in the project and the bytes are stored: a failed save here is retried by the next save.
  await steps.flush().catch(() => undefined);
  return "kept";
}

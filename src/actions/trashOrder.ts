/** The steps of moving a project to the Trash, in the only safe order. Nothing is set aside unless the save worked. */
export type TrashSteps = {
  /** Writes every pending edit to disk. If it fails, nothing is trashed. */
  flush: () => Promise<void>;
  snapshot: (id: string, name: string) => Promise<unknown>;
  /** Sets the folder aside with its date; false means it moved but the date was not saved. */
  setAside: (id: string) => Promise<boolean>;
  /** Runs only after the folder was set aside: journal, last project, tabs. */
  afterSetAside: () => void;
};

export async function trashInOrder(id: string, steps: TrashSteps): Promise<boolean> {
  await steps.flush();
  await steps.snapshot(id, "Before moving to Recently deleted");
  const dateRecorded = await steps.setAside(id);
  steps.afterSetAside();
  return dateRecorded;
}

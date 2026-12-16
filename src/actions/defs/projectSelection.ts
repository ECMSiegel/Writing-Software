/**
 * Wording for the Projects-page selection menu (MY58). The menu itself lives in ProjectLibrary,
 * which holds the selection; these labels are kept here so no label is typed in the component.
 */
export const projectSelectionLabels = {
  select: "Select",
  deselect: "Deselect",
  /** MN-23: the selection's first row names how many it moves; a single row's own menu keeps "Move to folder…". */
  moveToFolder: (count: number) => `Move ${count} items to folder…`,
  selected: (count: number) => `${count} selected`,
  moveTitle: (count: number) => `Move ${count} items to`,
  moved: (count: number, place: string) => `Moved ${count} items to ${place}`,
  topLevel: "Top level",
  trash: (count: number) => `Move ${count} to Recently deleted`,
  trashed: (count: number) => `Moved ${count} ${count === 1 ? "project" : "projects"} to Recently deleted`,
  trashedUndated: (count: number) =>
    count === 1
      ? "Moved 1 project to Recently deleted, but the deletion date could not be saved."
      : `Moved ${count} projects to Recently deleted, but the deletion dates could not be saved.`,
  notRestored: (count: number) =>
    count === 1
      ? "Could not restore 1 project; it is still in Recently deleted."
      : `Could not restore ${count} projects; they are still in Recently deleted.`,
};

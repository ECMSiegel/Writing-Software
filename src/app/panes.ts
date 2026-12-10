/** What each pane is called (its data-side and its labels), left to right. */
export type PaneName = "left" | "middle" | "right";
export const paneNames = (count: number): PaneName[] => (count >= 3 ? ["left", "middle", "right"] : ["left", "right"]);

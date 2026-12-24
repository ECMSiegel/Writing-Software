import { capabilities } from "../../web/capabilities";
import { defineSetting } from "../store";

const days = [0, 7, 30, 90] as const;
type TrashDays = (typeof days)[number];

export const trashDays = defineSetting<TrashDays>({
  id: "trash.days",
  help: "How long a deleted project waits in Recently deleted before it goes to the Mac's Trash. \"Never\" keeps it there until you remove it.",
  reach: "app",
  default: 30,
  parse: (raw) => {
    const value = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : NaN;
    return days.find((day) => value === day);
  },
  label: "Keep in Recently deleted for",
  tab: "storage",
  group: "Recently deleted",
  available: () => capabilities.macTrash(),
  keywords: ["Recently deleted", "delete", "days", "never", "Mac", "Move Recently deleted to the Mac's Trash after", "Move to the Mac's Trash", "after"],
  control: {
    kind: "choice",
    options: [
      { value: "0", label: "Never" },
      { value: "7", label: "7 days" },
      { value: "30", label: "30 days" },
      { value: "90", label: "90 days" },
    ],
  },
});

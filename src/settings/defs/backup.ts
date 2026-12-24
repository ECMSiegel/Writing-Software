import { createElement } from "react";
import { BackupBlock } from "../BackupBlock";
import { defineSetting } from "../store";

export const backupFolder = defineSetting<string>({
  id: "backup.folder",
  help: "Where dated copies of your projects go; at first, Documents > Writing Software Backups. An open project is copied once a day if it changed, when its tab closes, and on quit.",
  reach: "app",
  default: "",
  parse: (raw) => (typeof raw === "string" ? raw : undefined),
  label: "Automatic backups",
  tab: "storage",
  group: "Backups",
  order: 10,
  keywords: ["backup", "copy", "folder", "automatic"],
  control: {
    kind: "custom",
    render: ({ value, set }) => createElement(BackupBlock, {
      folder: String(value ?? ""),
      setFolder: (next: string) => set(next),
    }),
  },
});

const keepCounts = [5, 10, 30] as const;
export type BackupKeep = (typeof keepCounts)[number];

export const backupKeep = defineSetting<BackupKeep>({
  id: "backup.keep",
  help: "How many backups to keep for each project. When a new one is made, the oldest beyond this number is removed.",
  reach: "app",
  default: 10,
  parse: (raw) => {
    const count = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : NaN;
    return keepCounts.find((value) => value === count);
  },
  label: "Keep backups",
  tab: "storage",
  group: "Backups",
  order: 20,
  keywords: ["backup", "keep", "retention", "oldest"],
  control: {
    kind: "choice",
    options: keepCounts.map((count) => ({ value: String(count), label: String(count) })),
  },
});

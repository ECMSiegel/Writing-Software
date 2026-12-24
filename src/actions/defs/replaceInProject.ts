import { defineAction } from "../core";
import { REPLACE_IN_PROJECT_EVENT } from "../../organization/replaceAll";

// Find and replace across the project. The dialog (src/app/overlays/replaceInProject.tsx) opens.
defineAction({ id: "edit.replaceInProject", label: "Replace in project...", group: "Edit", where: "app", order: 64,
  changesWriting: true,
  enabled: (ctx) => !!ctx.project,
  run: () => { window.dispatchEvent(new CustomEvent(REPLACE_IN_PROJECT_EVENT, { detail: { query: "" } })); } });

// Document setup: one action that opens and closes it (the File menu and the top bar's icon), and five
// command palette rows that open it at a section, with that section's first row ready.
import { isDocumentSetupOpen, requestDocumentSetup, toggleDocumentSetup } from "../../app/useDocumentSetup";
import type { SetupSection } from "../../setup/DocumentSetupPanel";
import { defineAction } from "../core";
import type { AppContext } from "../context";

const enabled = (ctx: AppContext) => !!ctx.project;

defineAction({
  id: "documentSetup",
  label: "Document setup",
  menuLabel: "Document setup...",
  group: "File",
  where: "app",
  order: 35,
  words: ["page setup", "margin", "margins", "paper", "page size", "letter", "a4", "header", "footer", "page number", "line spacing", "double space", "single space", "indent", "font", "font size", "typeface", "ruler"],
  enabled,
  checked: isDocumentSetupOpen,
  run: toggleDocumentSetup,
});

const SECTIONS: [SetupSection, string, string, string[]][] = [
  ["paper", "Paper and margins", "paper", ["margin", "margins", "page setup", "page size", "letter", "a4"]],
  ["text", "Text", "font", ["line spacing", "double space", "single space", "indent", "font", "font size", "typeface"]],
  ["header-footer", "Header and footer", "pageHeaderText", ["header", "footer"]],
  ["page-numbers", "Page numbers", "pageNumbers", ["page number"]],
  ["writing-view", "Writing view", "pageView", ["ruler"]],
];

for (const [section, title, field, words] of SECTIONS)
  defineAction({
    id: `documentSetup.${section}`,
    label: `Document setup: ${title}`,
    group: "File",
    where: "app",
    order: 35,
    words,
    hideFromShortcuts: true,
    menuBar: false,
    enabled,
    run: () => requestDocumentSetup(section, field),
  });

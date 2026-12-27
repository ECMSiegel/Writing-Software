import type { Page } from "@playwright/test";
import type { Quotation } from "./pdf";

// What the two quotation check specs share: the quotations and pages of a test PDF, and Research's "PDFs" tab.

export const SENTENCE = "The archive is open to all scholars who ask.";
export const PAGES = [["Opening page of the book."], [SENTENCE, "A second line of the second page."], ["Closing page of the book."]];

export const pdfsTab = (page: Page) => page.getByRole("navigation", { name: "Research sections" }).getByRole("button", { name: "PDFs", exact: true });
export const checkButton = (page: Page) => page.getByRole("button", { name: "Check quotations", exact: true });
export const quoteRows = (page: Page) => page.locator("[data-quote-row]");

export const FIVE: Quotation[] = [
  { quote: SENTENCE, locator: "2" },
  { quote: "The archive is open to some scholars who ask.", locator: "2" },
  { quote: SENTENCE, locator: "12" },
  { quote: "A sentence that appears nowhere in the book at all.", locator: "2" },
  { plain: "The archive was open to everyone.", locator: "2" },
];

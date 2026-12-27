import type { Page } from "@playwright/test";

const work = {
  type: "journal-article",
  DOI: "10.1234/example",
  title: ["Narrative Structure in Practice"],
  "container-title": ["Journal of Examples"],
  author: [
    { given: "Jane", family: "Smith" },
    { given: "Omar", family: "Reyes" },
  ],
  volume: "12",
  issue: "3",
  page: "45-67",
  issued: { "date-parts": [[2024, 5, 2]] },
};

/** Answers every Crossref works request with one journal article. */
export const mockCrossref = (page: Page) =>
  page.route("https://api.crossref.org/works/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ status: "ok", message: work }),
    }),
  );

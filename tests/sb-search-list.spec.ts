import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// SB-2 (0.7.0, ledger SB-d, review V5, defaults S1 and S7): with a search typed in "Search project", the Manuscript
// heading shows inside the group list, a result's name is in the normal text colour while its snippet stays muted,
// and in each snippet the matched text (the search's own rule: case ignored, partial words included) is a
// `span.search-hit`, semibold in the normal text colour with no fill. Nothing else in the snippet is marked.

type Section = { id?: string; title: string; paras: { text: string; note?: string }[] };

const LONG_TITLE = "A section with a very long name that runs well past the width of the sidebar";

const SECTIONS: Section[] = [
  { title: "Introduction", paras: [{ text: "İİİ The committee met. The report followed on Monday." }] },
  {
    title: "Main text",
    paras: [
      {
        text:
          "Opening words that run on for a good long while before anything happens at all, then the Committee met again in a long passage that keeps going well past the reach of the snippet on this side too.",
        note: "fn-1",
      },
    ],
  },
  { title: "Conclusion", paras: [{ text: "Nothing to see here." }] },
];

const FOOTNOTE = "Minutes kept for many long years by the clerk of the town before the committee met to read them aloud at last, slowly and with care.";

/** Writes the sections (the first keeps the open section's id), a fragment, two sources and a footnote, then reloads. */
async function seed(page: Page, sections: Section[]) {
  await page.evaluate(
    ([list, footnote]) => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
      const project = JSON.parse(localStorage.getItem(key)!);
      const base = project.entries.find((e: { kind: string }) => e.kind === "section");
      const entry = (id: string, kind: string, title: string, paras: { text: string; note?: string }[]) => ({
        ...base,
        id,
        kind,
        title,
        origin: null,
        content: {
          type: "doc",
          content: paras.map((p) => ({
            type: "paragraph",
            content: [{ type: "text", text: p.text }, ...(p.note ? [{ type: "footnoteReference", attrs: { id: p.note } }] : [])],
          })),
        },
        text: paras.map((p) => p.text).join("\n"),
      });
      // Entry ids must be UUIDs (validateProject).
      const sections = list.map((s, i) => entry(i === 0 ? base.id : crypto.randomUUID(), "section", s.title, s.paras));
      project.entries = [...sections, entry(crypto.randomUUID(), "fragment", "Loose note", [{ text: "A loose fragment with no match." }])];
      project.order = sections.map((s: { id: string }) => s.id);
      project.research = {
        ...(project.research ?? {}),
        sources: [
          { id: "src-okafor", kind: "book", title: "Coastal Methods", authors: ["Tunde Okafor"], publisher: "Harbor Press", year: "2019" },
          { id: "src-adler", kind: "book", title: "Kelp Forests", authors: ["Ada Adler"], publisher: "Reef Books", year: "2021" },
        ],
        notes: project.research?.notes ?? [],
        footnotes: [{ id: "fn-1", text: footnote }],
      };
      localStorage.setItem(key, JSON.stringify(project));
      localStorage.setItem("personal-word.restoreTabs", "true");
      localStorage.setItem("folio.lastProject", project.id);
      localStorage.setItem("personal-word.prose-check", "false");
    },
    [sections, FOOTNOTE] as const,
  );
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();
}

const searchBox = (page: Page) => page.getByRole("textbox", { name: "Search project" });

/** Everything measured in the results and the group list, in the page. */
function measure(page: Page) {
  return page.evaluate(() => {
    const sidebar = document.querySelector(".sidebar")!;
    const probe = (value: string) => {
      const span = document.createElement("span");
      span.style.color = `var(${value})`;
      sidebar.appendChild(span);
      const colour = getComputedStyle(span).color;
      span.remove();
      return colour;
    };
    const groups = document.querySelector<HTMLElement>(".sidebar-groups")!;
    const headings = document.querySelectorAll('.sidebar-group[data-group="manuscript"] .group-heading');
    const g = groups.getBoundingClientRect();
    const h = headings[0]?.getBoundingClientRect();
    const name = document.querySelector(".find-hit[aria-label] .row-label:not(.find-hit-snippet)");
    const snippets = [...document.querySelectorAll<HTMLElement>(".find-hit-snippet")].map((snippet) => {
      const style = getComputedStyle(snippet);
      return {
        text: snippet.textContent ?? "",
        weight: style.fontWeight,
        colour: style.color,
        hits: [...snippet.querySelectorAll<HTMLElement>(".search-hit")].map((hit) => {
          const s = getComputedStyle(hit);
          return { text: hit.textContent ?? "", weight: s.fontWeight, colour: s.color, background: s.backgroundColor };
        }),
        // The snippet's text outside the marks, in order.
        rest: [...snippet.childNodes].filter((n) => !(n instanceof HTMLElement && n.classList.contains("search-hit"))).map((n) => n.textContent ?? "").join("|"),
        // Weight and colour of any other element child (there should be none).
        others: [...snippet.children].filter((c) => !c.classList.contains("search-hit")).length,
      };
    });
    return {
      text: probe("--text"),
      muted: probe("--muted"),
      headingCount: headings.length,
      headingInside: !!h && h.height > 0 && h.top >= g.top - 0.5 && h.bottom <= g.bottom + 0.5,
      scrollTop: groups.scrollTop,
      scrollTopMark: groups.hasAttribute("data-scroll-top"),
      nameColour: name ? getComputedStyle(name).color : null,
      snippets,
    };
  });
}

/** Each snippet keeps its text; every mark is exactly the typed text (case ignored) in the mark's look; nothing typed is left unmarked. */
async function expectMarks(page: Page, query: string, snippetCount: number) {
  await searchBox(page).fill(query);
  await expect(page.locator(".find-hit-snippet")).toHaveCount(snippetCount);
  const m = await measure(page);
  const q = query.toLowerCase();
  for (const snippet of m.snippets) {
    expect(snippet.hits.length, `"${query}": a mark in "${snippet.text}"`).toBeGreaterThan(0);
    for (const hit of snippet.hits) {
      expect(hit.text.toLowerCase(), `"${query}": the mark is the typed text`).toBe(q);
      expect(hit.weight).toBe("600");
      expect(hit.colour).toBe(m.text);
      expect(hit.background).toBe("rgba(0, 0, 0, 0)");
    }
    expect(snippet.rest.toLowerCase(), `"${query}": nothing typed is left unmarked`).not.toContain(q);
    expect(snippet.weight).toBe("400");
    expect(snippet.colour).toBe(m.muted);
    expect(snippet.others).toBe(0);
  }
  return m;
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("a search keeps the Manuscript heading in view; a result's name is darker than its snippet", async ({ page }) => {
  await create(page, "Search list");
  await seed(page, SECTIONS);
  await searchBox(page).fill("committee");
  await expect(page.locator(".find-hit-snippet")).toHaveCount(3);
  const m = await measure(page);
  console.log(`SB-2 heading: count ${m.headingCount}, inside ${m.headingInside}, scrollTop ${m.scrollTop}, data-scroll-top ${m.scrollTopMark}`);
  expect(m.headingCount, "(a) one Manuscript heading").toBe(1);
  expect(m.headingInside, "(b) the heading lies inside the group list").toBe(true);
  expect(m.nameColour, "(d) the result's name is in the text colour").toBe(m.text);
  for (const snippet of m.snippets) expect(snippet.colour, "(d) the snippet stays muted").toBe(m.muted);
  // The "Replace in project" row has no aria-label and stays muted.
  const replace = page.locator(".find-hit:not([aria-label]) .row-label");
  await expect(replace).toHaveCSS("color", m.muted);
});

test("the typed text is marked in every snippet, sections and footnotes, and nothing else is", async ({ page }) => {
  await create(page, "Search marks");
  await seed(page, SECTIONS);
  // Unicode before the match (İ lower-cases to two characters) does not move the mark.
  const m = await expectMarks(page, "committee", 3);
  expect(m.snippets.map((s) => s.hits.map((h) => h.text))).toEqual([["committee"], ["Committee"], ["committee"]]);
  // A word that was not typed ("the") is in no mark.
  expect(m.snippets.flatMap((s) => s.hits).some((h) => /\bthe\b/i.test(h.text))).toBe(false);
  // The long passages are clipped with an ellipsis on both sides, and the mark is still the real match.
  expect(m.snippets[1].text.startsWith("…") && m.snippets[1].text.endsWith("…")).toBe(true);
  expect(m.snippets[2].text.startsWith("…") && m.snippets[2].text.endsWith("…")).toBe(true);
  // Phrase: both words in one mark, nothing between them; partial word; mixed case; punctuation.
  await expectMarks(page, "committee met", 3);
  await expectMarks(page, "commit", 3);
  const mixed = await expectMarks(page, "COMMITTEE", 3);
  expect(mixed.snippets[1].hits[0].text).toBe("Committee");
  await expectMarks(page, "met.", 1);
  // The result buttons' accessible names are unchanged by the marks.
  await searchBox(page).fill("committee");
  await expect(page.getByRole("button", { name: "Introduction -- 1 match", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Main text footnote -- 1 match", exact: true })).toBeVisible();
});

test("typing the same query again keeps the picked rows, the open section and the marks; a long name is cut on its own line", async ({ page }) => {
  await create(page, "Search picks");
  await seed(page, [...SECTIONS, { title: LONG_TITLE, paras: [{ text: "The committee read it twice." }] }]);
  const row = (title: string) => page.locator('.sidebar [data-group="manuscript"] .entry-row').filter({ hasText: title }).locator(".entry-main");
  await row("Conclusion").click();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toContainText("Nothing to see here.");
  await searchBox(page).fill("committee");
  await expect(page.locator(".find-hit-snippet")).toHaveCount(4);
  await row("Introduction").click({ modifiers: ["Shift", "ControlOrMeta"] });
  await row("Main text").click({ modifiers: ["Shift", "ControlOrMeta"] });
  const picked = () =>
    page.locator('.sidebar [data-group="manuscript"] [aria-selected="true"]').evaluateAll((rows) => rows.map((r) => r.textContent?.trim()));
  const marks = () => page.locator(".find-hits").evaluate((el) => [...el.querySelectorAll(".find-hit-snippet")].map((s) => s.innerHTML));
  const pickedBefore = await picked();
  expect(pickedBefore.length).toBe(2);
  const marksBefore = await marks();
  // Typed again: the last letter out and back in.
  await searchBox(page).press("End");
  await searchBox(page).press("Backspace");
  await searchBox(page).press("e");
  await expect(searchBox(page)).toHaveValue("committee");
  expect(await picked()).toEqual(pickedBefore);
  expect(await marks()).toEqual(marksBefore);
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toContainText("Nothing to see here.");
  // The long name stays on one line, its own end cut; the snippet below it is its own line.
  const long = page.locator(".find-hit[aria-label] .row-label:not(.find-hit-snippet)").filter({ hasText: LONG_TITLE });
  const shape = await long.evaluate((el) => {
    const s = getComputedStyle(el);
    const short = document.querySelector(".find-hit[aria-label] .row-label:not(.find-hit-snippet)")!;
    return {
      cut: el.scrollWidth > el.clientWidth,
      overflow: s.textOverflow,
      wrap: s.whiteSpace,
      height: el.getBoundingClientRect().height,
      shortHeight: short.getBoundingClientRect().height,
    };
  });
  expect(shape.cut, "the long name is cut").toBe(true);
  expect(shape.overflow).toBe("ellipsis");
  expect(shape.wrap).toBe("nowrap");
  expect(shape.height).toBe(shape.shortHeight);
});

// SHOTS: "committee" typed. Question: can you see at once which words matched, and is each result's name darker
// than its snippet? 2560 x 1415 first, then 1440 x 900, 862 x 682 and 850 x 600; light and dark; Plain and Color.
test("pictures: the search results at four sizes, light and dark, Plain and Color", async ({ page }, testInfo) => {
  await create(page, "Search pictures");
  await seed(page, SECTIONS);
  for (const palette of ["plain", "color"] as const) {
    await page.evaluate((p) => {
      localStorage.setItem(
        "folio.workspace.appearance",
        JSON.stringify({ theme: "system", palette: p, sections: { manuscript: "blue", fragments: "green", research: "orange" } }),
      );
    }, palette);
    // Reloaded at a docked width: at 850 x 600 the sidebar starts hidden.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.reload();
    await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();
    await searchBox(page).fill("committee");
    for (const [width, height] of [[2560, 1415], [1440, 900], [862, 682], [850, 600]]) {
      await page.setViewportSize({ width, height });
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.mouse.move(0, 0);
        await expect(page.locator(".find-hit-snippet .search-hit").first()).toBeVisible();
        await page.screenshot({ path: testInfo.outputPath(`sb2-search-${palette}-${scheme}-${width}x${height}.png`) });
      }
    }
  }
});

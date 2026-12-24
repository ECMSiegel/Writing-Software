//! Block layout tests (card TY-7): headings, lists, quotes, code, page breaks, hyphenation, widow
//! and orphan control, keep-with-next and right-to-left text. Measured from the PDF with poppler.
use serde_json::{json, Value};

use super::tests_support::*;
use super::{compile_pdf, TEMPLATE};

const BLOCKS: &str = include_str!("fixtures/blocks.json");
const RTL: &str = include_str!("fixtures/rtl.json");

fn close(a: f64, b: f64, tolerance: f64, what: &str) {
    assert!((a - b).abs() <= tolerance, "{what}: {a:.2} is not within {tolerance} of {b:.2}");
}

/// About `n` words of plain text (no word starts with "L" and a digit).
fn words(n: usize) -> String {
    let pool = ["quick", "brown", "fox", "jumps", "over", "the", "lazy", "dog", "while", "wizards", "box"];
    (0..n).map(|i| pool[i % pool.len()]).collect::<Vec<_>>().join(" ")
}

/// `n` single-line paragraphs "L001", "L002", ...
fn singles(n: usize) -> Vec<Value> {
    (1..=n).map(|i| text_paragraph(&format!("L{i:03}"))).collect()
}

fn heading(text: &str) -> Value {
    with(text_paragraph(text), json!({ "kind": "heading", "level": 1, "outlined": true }))
}

fn is_single(word: &str) -> bool {
    word.len() == 4 && word.starts_with('L') && word[1..].chars().all(|c| c.is_ascii_digit())
}

/// How many single-line paragraphs fill the first page (a probe compile).
fn page_fill() -> usize {
    let pdf = compile_ok(&document(singles(120)));
    let on_first = pdf_words(&pdf).iter().filter(|w| w.page == 1 && is_single(&w.text)).count();
    assert!((40..=70).contains(&on_first), "a letter page held {on_first} lines");
    on_first
}

fn compile_with(template: &str, doc: &Value) -> Vec<u8> {
    compile_pdf(template, &doc.to_string(), vec![], vec![]).unwrap_or_else(|e| panic!("{}", e.to_wire()))
}

/// The sweep of the trial: `n` lines, a marked block, then a 3-line paragraph. Returns the
/// problem found, or None.
fn heading_problem(template: &str, n: usize) -> Option<String> {
    let mut blocks = singles(n);
    blocks.push(heading("HEADMARK"));
    blocks.push(text_paragraph(&words(40)));
    let all = pdf_words(&compile_with(template, &document(blocks)));
    let head = all.iter().find(|w| w.text == "HEADMARK").expect("HEADMARK");
    let follows = all.iter().any(|w| w.page == head.page && w.y_min > head.y_min + 1.0);
    if follows {
        None
    } else {
        Some(format!("with {n} lines before it the heading is the last line of page {}", head.page))
    }
}

/// A sweep over the page ends (page one and page two): the first problem found.
fn sweep_headings(template: &str, fill: usize) -> Option<String> {
    for base in [fill, 2 * fill] {
        for n in base.saturating_sub(6)..=base + 6 {
            if let Some(problem) = heading_problem(template, n) {
                return Some(problem);
            }
        }
    }
    None
}

/// The same sweep with a "keep with next" paragraph and a follower.
fn keep_problem(template: &str, n: usize) -> Option<String> {
    let mut blocks = singles(n);
    blocks.push(with(text_paragraph("KEEPME"), json!({ "keepNext": true })));
    blocks.push(text_paragraph(&format!("FOLLOWER {}", words(40))));
    let all = pdf_words(&compile_with(template, &document(blocks)));
    let keep = all.iter().find(|w| w.text == "KEEPME").expect("KEEPME");
    let follower = all.iter().find(|w| w.text == "FOLLOWER").expect("FOLLOWER");
    if keep.page == follower.page {
        None
    } else {
        Some(format!("with {n} lines before it KEEPME is on page {} and its follower on page {}", keep.page, follower.page))
    }
}

fn sweep_keep(template: &str, fill: usize) -> Option<String> {
    for base in [fill, 2 * fill] {
        for n in base.saturating_sub(6)..=base + 6 {
            if let Some(problem) = keep_problem(template, n) {
                return Some(problem);
            }
        }
    }
    None
}

#[test]
fn only_the_line_that_holds_big_letters_is_taller() {
    // Double spacing. The page: 24 pt from line to line whatever small letters stand in it; a line with 28 pt letters
    // is 56 pt tall, and the lines around it keep their own step.
    let double = |runs: Value| with(paragraph(runs), json!({ "lineSpacing": 2 }));
    let steps = |runs: Value| -> Vec<f64> {
        let mut at: Vec<f64> = pdf_words(&compile_ok(&document(vec![double(runs)]))).iter().filter(|w| w.text != "BIG").map(|w| w.y_min).collect();
        at.dedup_by(|a, b| (*a - *b).abs() < 1.0);
        at.windows(2).map(|w| w[1] - w[0]).collect()
    };
    let small = steps(json!([{ "text": words(90), "size": 9 }]));
    assert!(small.len() >= 3 && small.iter().all(|s| (s - 24.0).abs() < 0.2), "9 pt letters: {small:?}");
    let mixed = steps(json!([{ "text": format!("{} ", words(40)) }, { "text": "BIG", "size": 28 }, { "text": format!(" {}", words(60)) }]));
    let tall: Vec<&f64> = mixed.iter().filter(|s| (*s - 24.0).abs() > 0.2).collect();
    assert!(mixed.len() >= 5 && tall.len() == 2 && (tall[0] + tall[1] - 80.0).abs() < 0.5, "28 pt letters in one line: {mixed:?}");
}

#[test]
fn headings_are_bold_at_body_size() {
    // The weight is the run's own (the data stamps it); the template adds none and keeps the run's size.
    let bold = with(heading("HEADWORD"), json!({ "runs": [{ "text": "HEADWORD", "bold": true }] }));
    let doc = document(vec![bold, text_paragraph("Bodyword here")]);
    let pdf = compile_ok(&doc);
    let all = pdf_words(&pdf);
    let head = all.iter().find(|w| w.text == "HEADWORD").expect("HEADWORD");
    let body = all.iter().find(|w| w.text == "Bodyword").expect("Bodyword");
    close(head.y_max - head.y_min, body.y_max - body.y_min, 0.2, "heading height against body height");
    let fonts = pdf_fonts(&pdf);
    assert!(fonts.contains("Bold"), "no bold face for the heading:\n{fonts}");
    assert!(fonts.contains("TimesNewRomanPSMT"), "no regular face for the body:\n{fonts}");
}

#[test]
fn heading_never_ends_a_page() {
    let fill = page_fill();
    if let Some(problem) = sweep_headings(TEMPLATE, fill) {
        panic!("{problem}");
    }
    // The sweep reaches a page end: with `fill` lines before it the heading cannot fit on page one.
    let mut blocks = singles(fill - 1);
    blocks.push(heading("HEADMARK"));
    blocks.push(text_paragraph(&words(40)));
    let all = pdf_words(&compile_ok(&document(blocks)));
    let head = all.iter().find(|w| w.text == "HEADMARK").unwrap();
    assert_eq!(head.page, 2, "the heading moved with its paragraph to page 2");
}

#[test]
fn the_heading_sweep_notices_a_heading_that_is_not_sticky() {
    // On a copy of the template with `sticky` off, the same sweep must find a stranded heading.
    let loose = TEMPLATE.replace("sticky: keep,", "sticky: false,");
    assert_ne!(loose, TEMPLATE, "the template has no `sticky: keep,` to switch off");
    let problem = sweep_headings(&loose, page_fill());
    println!("sweep on a non-sticky copy: {problem:?}");
    assert!(problem.is_some(), "no stranded heading found even without sticky");
    assert!(keep_problem_found_without_sticky(&loose), "keep-with-next sweep did not notice a loose copy");
}

fn keep_problem_found_without_sticky(loose: &str) -> bool {
    sweep_keep(loose, page_fill()).is_some()
}

#[test]
fn widow_and_orphan() {
    let fill = page_fill();
    // How many lines the long paragraph takes on its own.
    let alone = lines(&pdf_words(&compile_ok(&document(vec![text_paragraph(&words(100))])))).len();
    assert!(alone >= 5, "the long paragraph is only {alone} lines");
    let mut splits = 0;
    for n in fill.saturating_sub(alone)..=fill + 1 {
        let mut blocks = singles(n);
        blocks.push(text_paragraph(&words(100)));
        let all: Vec<Word> = pdf_words(&compile_ok(&document(blocks)))
            .into_iter()
            .filter(|w| !is_single(&w.text))
            .collect();
        let mut per_page: Vec<usize> = Vec::new();
        for line in lines(&all) {
            let page = line[0].page;
            if per_page.len() < page {
                per_page.resize(page, 0);
            }
            per_page[page - 1] += 1;
        }
        let used: Vec<usize> = per_page.into_iter().filter(|&c| c > 0).collect();
        if used.len() > 1 {
            splits += 1;
            assert!(used.iter().all(|&c| c != 1), "with {n} lines before it the paragraph splits {used:?}");
        }
    }
    assert!(splits >= 1, "the sweep never split the paragraph over a page end");
}

#[test]
fn lists() {
    let item = |marker: &str, left: u32, text: &str| {
        with(text_paragraph(text), json!({ "marker": marker, "indentLeft": left }))
    };
    let doc = document(vec![
        item("• ", 18, "Bullet"),
        item("• ", 36, "Nested"),
        item("3. ", 18, "Third"),
        item("• ", 18, &format!("Wrapped {}", words(60))),
    ]);
    let all = pdf_words(&compile_ok(&doc));
    let at = |text: &str| all.iter().find(|w| w.text == text).unwrap_or_else(|| panic!("no word {text}")).clone();
    // The marker sits at the item's indent, the text right after it, on the same line.
    let bullets: Vec<&Word> = all.iter().filter(|w| w.text == "•").collect();
    assert_eq!(bullets.len(), 3, "bullets: {bullets:?}");
    close(bullets[0].x_min, 72.0 + 18.0, 0.5, "level 0 marker");
    close(bullets[1].x_min, 72.0 + 36.0, 0.5, "level 1 marker is 18 pt further right");
    let bullet = at("Bullet");
    assert!(bullet.x_min > bullets[0].x_max && (bullet.y_min - bullets[0].y_min).abs() < 1.0, "text follows the marker");
    let three = at("3.");
    close(three.x_min, 72.0 + 18.0, 0.5, "numbered marker");
    let third = at("Third");
    assert!(third.x_min > three.x_max && (third.y_min - three.y_min).abs() < 1.0, "text follows the number");
    // Wrapped lines start at the item's own left indent: no hanging indent.
    let wrapped: Vec<Vec<Word>> = lines(&all).into_iter().filter(|l| l[0].y_min > third.y_min + 5.0).collect();
    assert!(wrapped.len() >= 3, "the wrapped item is only {} lines", wrapped.len());
    for line in &wrapped[1..] {
        close(line[0].x_min, 72.0 + 18.0, 0.5, "wrapped line start");
    }
}

#[test]
fn block_quote() {
    let quote = |t: &str| with(text_paragraph(t), json!({ "indentLeft": 36, "lineSpacing": 1 }));
    let mut doc = document(vec![quote(&words(60)), quote(&words(60))]);
    doc["settings"]["lineSpacing"] = json!(2);
    let all = lines(&pdf_words(&compile_ok(&doc)));
    assert!(all.len() >= 6, "{} lines", all.len());
    for line in &all {
        close(line[0].x_min, 72.0 + 36.0, 0.5, "quote line start");
    }
    for pair in all.windows(2) {
        close(pair[1][0].y_min - pair[0][0].y_min, 12.0, 0.5, "single-spaced quote");
    }
}

#[test]
fn code_block_keeps_tabs_blank_lines_and_indents() {
    let code = with(
        text_paragraph(""),
        json!({ "kind": "code", "runs": [], "text": "plain\n\tTabbed\n\n\n        eight\nlast" }),
    );
    let pdf = compile_ok(&document(vec![code]));
    let all = pdf_words(&pdf);
    let at = |text: &str| all.iter().find(|w| w.text == text).unwrap_or_else(|| panic!("no word {text} in {all:?}")).clone();
    let (plain, tabbed, eight, last) = (at("plain"), at("Tabbed"), at("eight"), at("last"));
    println!("code: plain {:.2}, tabbed {:.2}/{:.2}, eight {:.2}/{:.2}, last {:.2}", plain.y_min, tabbed.x_min, tabbed.y_min, eight.x_min, eight.y_min, last.y_min);
    assert!(tabbed.x_min - plain.x_min >= 20.0, "the tab is only {} pt wide", tabbed.x_min - plain.x_min);
    close(tabbed.y_min - plain.y_min, 12.0, 0.5, "adjacent code lines");
    close(eight.y_min - tabbed.y_min, 36.0, 0.5, "two blank lines add two line pitches");
    assert!(eight.x_min - plain.x_min >= 8.0, "the eight-space indent is only {} pt", eight.x_min - plain.x_min);
    close(last.y_min - eight.y_min, 12.0, 0.5, "last line");
    let fonts = pdf_fonts(&pdf);
    assert!(fonts.contains("Courier"), "the code is not in Courier New:\n{fonts}");
}

#[test]
fn page_break_starts_a_new_page() {
    let doc = document(vec![text_paragraph("BEFORE"), json!({ "kind": "pageBreak" }), text_paragraph("AFTER")]);
    let all = pdf_words(&compile_ok(&doc));
    assert_eq!(all.iter().find(|w| w.text == "BEFORE").unwrap().page, 1);
    assert_eq!(all.iter().find(|w| w.text == "AFTER").unwrap().page, 2);
}

#[test]
fn hyphenation() {
    let long = "internationalization extraordinarily incomprehensibilities uncharacteristically \
                counterrevolutionary overenthusiastically disproportionately electroencephalograph ";
    let run = |on: bool| {
        let mut doc = document(vec![with(text_paragraph(&long.repeat(4)), json!({ "align": "justify" }))]);
        doc["settings"]["hyphenate"] = json!(on);
        pdf_words(&compile_ok(&doc))
    };
    let hyphenated = |words: &[Word]| {
        words.iter().filter(|w| w.text.ends_with('-') || w.text.ends_with('\u{ad}') || w.text.ends_with('\u{2010}')).count()
    };
    let with_hyphens = hyphenated(&run(true));
    let without = hyphenated(&run(false));
    println!("hyphenated line ends: {with_hyphens} with hyphenate on, {without} off");
    assert!(with_hyphens >= 1, "no line ends in a hyphen with hyphenation on");
    assert_eq!(without, 0, "a line ends in a hyphen with hyphenation off");
}

#[test]
fn right_to_left() {
    let pdf = compile_pdf(TEMPLATE, RTL, vec![], vec![]).unwrap_or_else(|e| panic!("{}", e.to_wire()));
    let text = pdf_text(&pdf);
    let squeezed: String = text.chars().filter(|c| !c.is_whitespace()).collect();
    println!("rtl text: {text}");
    for needle in ["عليكم", "שלום עולם", "Καλημέρα κόσμε", "Привет, мир"] {
        let squeezed_needle: String = needle.chars().filter(|c| !c.is_whitespace()).collect();
        assert!(squeezed.contains(&squeezed_needle), "{needle:?} was not found in the PDF text");
    }
    // An Arabic paragraph is flush right: its lines end at the right margin.
    let doc = document(vec![with(
        text_paragraph(&"السلام عليكم مرحبا بالعالم العربي ".repeat(8)),
        json!({ "lang": "ar", "dir": "rtl" }),
    )]);
    let all = lines(&pdf_words(&compile_ok(&doc)));
    assert!(all.len() >= 2, "the Arabic paragraph is only {} lines", all.len());
    for line in &all {
        let right = line.iter().map(|w| w.x_max).fold(0.0, f64::max);
        close(right, 540.0, 1.0, "Arabic line end");
    }
}

#[test]
fn keep_next() {
    if let Some(problem) = sweep_keep(TEMPLATE, page_fill()) {
        panic!("{problem}");
    }
}

#[test]
fn the_blocks_fixture_compiles_and_is_kept_for_a_person() {
    let pdf = compile_pdf(TEMPLATE, BLOCKS, vec![], vec![]).unwrap_or_else(|e| panic!("{}", e.to_wire()));
    let text = pdf_text(&pdf);
    assert!(text.contains("A first-level heading"), "{text:?}");
    assert!(text.contains("This paragraph starts the second page."), "{text:?}");
    let path = keep_for_a_person(&pdf, "typst-blocks-fixture.pdf");
    println!("blocks.json as a PDF, to open in Preview: {}", path.display());
    let rtl = compile_pdf(TEMPLATE, RTL, vec![], vec![]).unwrap();
    println!("rtl.json as a PDF, to open in Preview: {}", keep_for_a_person(&rtl, "typst-rtl-fixture.pdf").display());
}

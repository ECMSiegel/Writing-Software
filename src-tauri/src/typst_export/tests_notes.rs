//! Footnote, endnote and bibliography tests (card TY-9): the note's number and text, the numbers
//! the model gave, a repeated reference, a note that stays on the page of its reference, a very
//! long note, a note of two paragraphs, a bibliography with a hanging indent. Measured from the PDF
//! with poppler.
use serde_json::{json, Value};

use super::tests_support::*;
use super::{compile_pdf, TEMPLATE};

const NOTES: &str = include_str!("fixtures/notes.json");

fn close(a: f64, b: f64, tolerance: f64, what: &str) {
    assert!((a - b).abs() <= tolerance, "{what}: {a:.2} is not within {tolerance} of {b:.2}");
}

/// About `n` words of plain text.
fn words(n: usize) -> String {
    let pool = ["quick", "brown", "fox", "jumps", "over", "the", "lazy", "dog", "while", "wizards", "box"];
    (0..n).map(|i| pool[i % pool.len()]).collect::<Vec<_>>().join(" ")
}

fn singles(n: usize) -> Vec<Value> {
    (1..=n).map(|i| text_paragraph(&format!("L{i:03}"))).collect()
}

fn is_single(word: &str) -> bool {
    word.len() == 4 && word.starts_with('L') && word[1..].chars().all(|c| c.is_ascii_digit())
}

fn compile_with(template: &str, doc: &Value) -> Vec<u8> {
    compile_pdf(template, &doc.to_string(), vec![], vec![]).unwrap_or_else(|e| panic!("{}", e.to_wire()))
}

fn page_fill() -> usize {
    let pdf = compile_ok(&document(singles(120)));
    let on_first = pdf_words(&pdf).iter().filter(|w| w.page == 1 && is_single(&w.text)).count();
    assert!((40..=70).contains(&on_first), "a letter page held {on_first} lines");
    on_first
}

/// A note of plain paragraphs: `[["words", ...], ...]`.
fn note(number: u32, paragraphs: &[&str]) -> Value {
    json!({ "number": number, "paragraphs": paragraphs.iter().map(|p| json!([{ "text": p }])).collect::<Vec<_>>() })
}

/// A document with `blocks` and `notes`.
fn with_notes(blocks: Vec<Value>, notes: Vec<Value>) -> Value {
    let mut doc = document(blocks);
    doc["notes"] = json!(notes);
    doc
}

/// A paragraph that starts "REFWORD", carries the reference to note `k`, and goes on.
fn citing(k: u32, tail: &str) -> Value {
    paragraph(json!([{ "text": "REFWORD" }, { "note": k }, { "text": format!(" {tail}") }]))
}

/// The words of the PDF whose text begins with `start`.
fn starting<'a>(all: &'a [Word], start: &str) -> Vec<&'a Word> {
    all.iter().filter(|w| w.text.starts_with(start)).collect()
}

#[test]
fn footnote_text_and_number() {
    let doc = with_notes(
        vec![text_paragraph("Body text before."), citing(1, "and the body goes on."), text_paragraph("Last line.")],
        vec![note(7, &["NOTEWORD one two three"])],
    );
    let pdf = compile_ok(&doc);
    let all = pdf_words(&pdf);
    println!("words: {:?}", all.iter().map(|w| w.text.as_str()).collect::<Vec<_>>());
    let body = all.iter().find(|w| w.text == "Body").expect("Body");
    let body_height = body.y_max - body.y_min;
    // The reference: a raised, smaller 7 in the text (poppler may glue it to the word before it).
    let reference = all.iter().find(|w| w.text == "7").or_else(|| all.iter().find(|w| w.text == "REFWORD7"));
    assert!(reference.is_some(), "no raised 7 in the text");
    let separate = all.iter().find(|w| w.text == "7");
    if let Some(mark) = separate {
        assert!(mark.y_max - mark.y_min < body_height, "the raised 7 is not smaller than the body text");
    }
    // The entry: "7." and the words, at the page foot, 10 pt (smaller than the body).
    let entry_number = all.iter().find(|w| w.text == "7.").expect("the entry's 7.");
    let entry_word = all.iter().find(|w| w.text == "NOTEWORD").expect("NOTEWORD");
    assert!(entry_number.y_min > 600.0, "the entry is not at the page foot: y {}", entry_number.y_min);
    assert!((entry_word.y_min - entry_number.y_min).abs() < 1.0 && entry_word.x_min > entry_number.x_max, "the text follows the number");
    let entry_height = entry_word.y_max - entry_word.y_min;
    assert!(entry_height < body_height - 1.0, "the entry is {entry_height:.2} tall, the body {body_height:.2}");
    close(entry_height / body_height, 10.0 / 12.0, 0.03, "entry size over body size");
    // Every word of the note is there once.
    for w in ["one", "two", "three"] {
        assert_eq!(all.iter().filter(|x| x.text == w && x.y_min > 600.0).count(), 1, "{w}");
    }
    assert_eq!(all.iter().filter(|w| w.page == 1).count(), all.len(), "all on one page");
}

#[test]
fn a_note_does_not_change_the_line_pitch() {
    // Three one-line paragraphs, the middle one carries a note: the lines stay 12 pt apart.
    let doc = with_notes(
        vec![text_paragraph("Aaa"), paragraph(json!([{ "text": "Bbb" }, { "note": 1 }])), text_paragraph("Ccc")],
        vec![note(1, &["N"])],
    );
    let all = pdf_words(&compile_ok(&doc));
    let y = |t: &str| all.iter().find(|w| w.text.starts_with(t)).expect(t).y_min;
    println!("pitch: Aaa {:.2}, Bbb {:.2}, Ccc {:.2}", y("Aaa"), y("Bbb"), y("Ccc"));
    close(y("Bbb") - y("Aaa"), 12.0, 0.5, "line with a reference");
    close(y("Ccc") - y("Bbb"), 12.0, 0.5, "line after a reference");
}

#[test]
fn numbers_are_the_models() {
    let doc = with_notes(
        vec![
            paragraph(json!([{ "text": "One" }, { "note": 1 }, { "text": " two" }, { "note": 2 }])),
        ],
        vec![note(4, &["FOURTH"]), note(5, &["FIFTH"])],
    );
    let all = pdf_words(&compile_ok(&doc));
    assert!(all.iter().any(|w| w.text == "4."), "entry 4. missing");
    assert!(all.iter().any(|w| w.text == "5."), "entry 5. missing");
    assert!(!all.iter().any(|w| w.text == "1." || w.text == "2."), "the entries were renumbered from 1");
    let four = all.iter().find(|w| w.text == "4.").unwrap();
    let five = all.iter().find(|w| w.text == "5.").unwrap();
    assert!(four.y_min < five.y_min, "4 comes before 5 at the foot");
    // Per-section restart: numbers 1, 2 and then 1 again are shown as given.
    let doc = with_notes(
        vec![
            paragraph(json!([{ "text": "AA" }, { "note": 1 }, { "text": " BB" }, { "note": 2 }])),
            json!({ "kind": "pageBreak" }),
            paragraph(json!([{ "text": "CC" }, { "note": 3 }])),
        ],
        vec![note(1, &["first"]), note(2, &["second"]), note(1, &["third"])],
    );
    let all = pdf_words(&compile_ok(&doc));
    let entries = |text: &str, page: usize| all.iter().filter(|w| w.text == text && w.page == page).count();
    assert_eq!((entries("1.", 1), entries("2.", 1), entries("1.", 2)), (1, 1, 1), "entries as given");
    assert_eq!(entries("2.", 2) + entries("3.", 1) + entries("3.", 2), 0, "no other numbers");
}

#[test]
fn repeated_reference() {
    // A second reference is a plain raised run with the number as text: it adds no second entry.
    let doc = with_notes(
        vec![
            paragraph(json!([{ "text": "First" }, { "note": 1 }])),
            paragraph(json!([{ "text": "Again" }, { "text": "1", "sup": true }])),
        ],
        vec![note(1, &["ONLYONCE"])],
    );
    let all = pdf_words(&compile_ok(&doc));
    assert_eq!(all.iter().filter(|w| w.text == "1.").count(), 1, "one entry");
    assert_eq!(all.iter().filter(|w| w.text == "ONLYONCE").count(), 1);
}

/// `n` lines, then a long paragraph that starts with the reference. Returns the problem, if any.
fn note_problem(template: &str, n: usize, list_item: bool) -> Option<String> {
    let mut blocks = singles(n);
    let cited = citing(1, &words(100));
    // A list item (a left indent and a marker) goes through the same paragraph path.
    blocks.push(if list_item { with(cited, json!({ "marker": "• ", "indentLeft": 18 })) } else { cited });
    let doc = with_notes(blocks, vec![note(1, &["NOTEWORD a short note of one line"])]);
    let all = pdf_words(&compile_with(template, &doc));
    let reference = starting(&all, "REFWORD").first().map(|w| w.page).expect("REFWORD");
    let entry = all.iter().find(|w| w.text == "NOTEWORD").expect("NOTEWORD").page;
    if reference == entry {
        None
    } else {
        Some(format!("with {n} lines before it the reference is on page {reference} and its note on page {entry}"))
    }
}

fn sweep_notes(template: &str, fill: usize, list_item: bool) -> Option<String> {
    for base in [fill, 2 * fill] {
        for n in base.saturating_sub(8)..=base + 2 {
            if let Some(problem) = note_problem(template, n, list_item) {
                return Some(problem);
            }
        }
    }
    None
}

#[test]
fn note_stays_with_its_paragraph() {
    let fill = page_fill();
    for list_item in [false, true] {
        if let Some(problem) = sweep_notes(TEMPLATE, fill, list_item) {
            panic!("list item {list_item}: {problem}");
        }
    }
}

#[test]
fn the_note_sweep_notices_orphan_control_and_a_block() {
    // The trial's finding, reproduced on copies of the template. (1) Orphan control on for a
    // paragraph with a note: the note is left on the page before its reference. (2) The paragraph in
    // a block, orphan control off: the reference stays and the note moves to the next page.
    let fill = page_fill();
    let strict = TEMPLATE.replace("orphan: if has-note { 0% } else { 100% }", "orphan: 100%");
    assert_ne!(strict, TEMPLATE, "the template has no orphan switch");
    let one = sweep_notes(&strict, fill, false);
    println!("orphan control on: {one:?}");
    assert!(one.is_some(), "no stranded note found with orphan control on");
    let in_block = TEMPLATE.replace("let direct = has-note and", "let direct = false and");
    assert_ne!(in_block, TEMPLATE, "the template has no `direct` switch");
    let two = sweep_notes(&in_block, fill, false);
    println!("in a block, orphan control off: {two:?}");
    assert!(two.is_some(), "no stranded note found in a block");
}

#[test]
fn long_note_continues() {
    let long: Vec<String> = (1..=1500).map(|i| format!("W{i:04}")).collect();
    let text = long.join(" ");
    let doc = with_notes(
        vec![paragraph(json!([{ "text": "Start" }, { "note": 1 }, { "text": " of the paragraph." }]))],
        vec![note(1, &[&text])],
    );
    let all = pdf_words(&compile_ok(&doc));
    let mut pages = std::collections::BTreeSet::new();
    for i in 1..=1500 {
        let key = format!("W{i:04}");
        let hits: Vec<&Word> = all.iter().filter(|w| w.text == key).collect();
        assert_eq!(hits.len(), 1, "{key} appears {} times", hits.len());
        pages.insert(hits[0].page);
        assert!(hits[0].y_max <= 720.5, "{key} ends at {:.2}, below the bottom margin", hits[0].y_max);
    }
    println!("a 1,500-word note runs over pages {pages:?}");
    assert!(pages.len() >= 2, "the note stayed on {} page(s)", pages.len());
    assert!(pages.contains(&1), "the note starts on the reference's page");
}

#[test]
fn multi_paragraph_note() {
    let doc = with_notes(
        vec![paragraph(json!([{ "text": "Body" }, { "note": 1 }]))],
        vec![note(1, &["FIRSTPARA has some words.", "SECONDPARA has more words."])],
    );
    let all = pdf_words(&compile_ok(&doc));
    let first = all.iter().find(|w| w.text == "FIRSTPARA").expect("FIRSTPARA");
    let second = all.iter().find(|w| w.text == "SECONDPARA").expect("SECONDPARA");
    assert!(first.y_min < second.y_min, "the paragraphs keep their order");
    close(second.y_min - first.y_min, 12.0, 0.5, "a note's paragraphs are one line pitch apart");
    close(second.x_min, 72.0 + 12.0, 0.5, "the second paragraph starts 12 pt in");
}

#[test]
fn note_text_is_literal() {
    let text = "*not bold* #read(\"/etc/hosts\") $x^2$ `code` <label> @ref";
    let doc = with_notes(vec![paragraph(json!([{ "text": "Body" }, { "note": 1 }]))], vec![note(1, &[text])]);
    let squeezed: String = pdf_text(&compile_ok(&doc)).chars().filter(|c| !c.is_whitespace()).collect();
    let wanted: String = text.chars().filter(|c| !c.is_whitespace()).collect();
    assert!(squeezed.contains(&wanted), "the note text was changed: {squeezed}");
}

#[test]
fn endnote_mode() {
    // As `createEndnoteBlocks` makes them: a Notes heading, then one numbered paragraph per note.
    let heading = with(text_paragraph("Notes"), json!({ "kind": "heading", "level": 1, "outlined": true }));
    let doc = document(vec![
        text_paragraph("Body without footnotes."),
        json!({ "kind": "pageBreak" }),
        heading,
        text_paragraph("1. ENDONE first"),
        text_paragraph("2. ENDTWO second"),
    ]);
    let all = pdf_words(&compile_ok(&doc));
    let at = |t: &str| all.iter().find(|w| w.text == t).unwrap_or_else(|| panic!("no {t}")).clone();
    assert_eq!(at("Notes").page, 2);
    assert!(at("Notes").y_min < at("ENDONE").y_min && at("ENDONE").y_min < at("ENDTWO").y_min, "order as given");
}

fn bibliography(entries: Vec<Value>) -> Value {
    json!({ "title": "Works Cited", "entries": entries })
}

fn entry(heading: bool, runs: Value) -> Value {
    json!({ "heading": heading, "runs": runs })
}

#[test]
fn bibliography_hanging_indent() {
    let mut doc = document(vec![text_paragraph("BODYONLY")]);
    doc["bibliography"] = bibliography(vec![
        entry(true, json!([{ "text": "SUBHEAD" }])),
        entry(false, json!([{ "text": "LONGENTRY " }, { "text": "ItalicTitle", "italic": true }, { "text": format!(" {}", words(60)) }])),
        entry(false, json!([{ "text": "SHORTONE" }])),
        entry(false, json!([{ "text": "SHORTTWO" }])),
    ]);
    let pdf = compile_ok(&doc);
    let all = pdf_words(&pdf);
    let at = |t: &str| all.iter().find(|w| w.text == t).unwrap_or_else(|| panic!("no {t}")).clone();
    // New page, with the title.
    assert_eq!(at("BODYONLY").page, 1);
    assert_eq!(at("Works").page, 2, "the bibliography starts on a new page");
    assert_eq!(at("Cited").page, 2);
    // Hanging indent: the first line starts at the margin, every later line 36 pt in.
    let entry_lines: Vec<Vec<Word>> = lines(&all)
        .into_iter()
        .filter(|l| l[0].page == 2 && l[0].y_min > at("SUBHEAD").y_min + 5.0 && l[0].y_min < at("SHORTONE").y_min - 5.0)
        .collect();
    assert!(entry_lines.len() >= 3, "the long entry is only {} lines", entry_lines.len());
    close(entry_lines[0][0].x_min, 72.0, 0.5, "first line of an entry");
    for line in &entry_lines[1..] {
        close(line[0].x_min, 72.0 + 36.0, 0.5, "continuation line");
    }
    // 10 pt after each entry: two one-line entries are 12 + 10 apart.
    close(at("SHORTTWO").y_min - at("SHORTONE").y_min, 22.0, 0.5, "space after an entry");
    // Bold sub-heading, bold title, italic part.
    let fonts = pdf_fonts(&pdf);
    assert!(fonts.contains("Bold"), "no bold face:\n{fonts}");
    assert!(fonts.contains("Italic"), "no italic face:\n{fonts}");
    // The title is above the entries.
    assert!(at("Works").y_min < at("SUBHEAD").y_min, "the title comes first");
}

#[test]
fn no_bibliography_when_null() {
    let doc = document(vec![text_paragraph("BODYONLY")]);
    let pdf = compile_ok(&doc);
    let text = pdf_text(&pdf);
    assert!(!text.contains("Bibliography") && !text.contains("Works Cited"), "{text:?}");
    assert_eq!(text.matches('\u{c}').count(), 1, "one page only");
}

#[test]
fn the_notes_fixture_compiles_and_is_kept_for_a_person() {
    let pdf = compile_pdf(TEMPLATE, NOTES, vec![], vec![]).unwrap_or_else(|e| panic!("{}", e.to_wire()));
    let text = pdf_text(&pdf);
    for needle in ["A paragraph with two notes", "Smith, A Book", "Bibliography"] {
        assert!(text.contains(needle), "{needle:?} is missing from {text:?}");
    }
    println!("notes.json as a PDF, to open in Preview: {}", keep_for_a_person(&pdf, "typst-notes-fixture.pdf").display());
}

/// An APA sample (AP-21): `layout.id` "apa", the page number on page 1, a centred level-1 heading,
/// a bold-italic level-3 heading, and a "References" list at double spacing with a 0.5 in hanging indent.
fn check_apa_layout(template: &str) -> Vec<u8> {
    let mut doc = document(vec![
        with(text_paragraph("TOPHEAD"), json!({ "kind": "heading", "level": 1, "outlined": true, "lineSpacing": 2 })),
        with(text_paragraph("DEEPHEAD"), json!({ "kind": "heading", "level": 3, "outlined": true, "lineSpacing": 2 })),
        with(text_paragraph("Nurseries are safe (Okafor, 2019)."), json!({ "lineSpacing": 2 })),
    ]);
    doc["layout"] = json!({ "id": "apa", "titlePageFirst": false, "bibliographyTitle": "References" });
    doc["settings"]["lineSpacing"] = json!(2);
    doc["settings"]["numbers"]["show"] = json!(true);
    doc["bibliography"] = json!({ "title": "References", "entries": [
        entry(false, json!([{ "text": "LONGREF " }, { "text": "ItalicTitle", "italic": true }, { "text": format!(" {}", words(60)) }])),
        entry(false, json!([{ "text": "SHORTONE" }])),
        entry(false, json!([{ "text": "SHORTTWO" }])),
    ] });
    let pdf = compile_pdf(template, &doc.to_string(), vec![], vec![]).unwrap_or_else(|e| panic!("{}", e.to_wire()));
    assert!(pdf_text(&pdf).contains("References"), "References is missing");
    let all = pdf_words(&pdf);
    let at = |t: &str| all.iter().find(|w| w.text == t).unwrap_or_else(|| panic!("no {t}")).clone();
    // Level 1 is centred (the page is 612 wide), level 3 is at the left margin.
    let top = at("TOPHEAD");
    close((top.x_min + top.x_max) / 2.0, 306.0, 1.0, "level 1 heading centre");
    close(at("DEEPHEAD").x_min, 72.0, 0.5, "level 3 heading at the margin");
    // The page number shows on page 1 (an APA first page is numbered).
    assert!(all.iter().any(|w| w.page == 1 && w.text == "1" && w.y_min > 700.0), "no number at the foot of page 1");
    // References: new page, centred bold title, hanging indent, double spacing, no extra space.
    assert_eq!(at("References").page, 2, "the list starts on a new page");
    let title = at("References");
    close((title.x_min + title.x_max) / 2.0, 306.0, 1.0, "References title centre");
    let entry_lines: Vec<Vec<Word>> = lines(&all)
        .into_iter()
        .filter(|l| l[0].page == 2 && l[0].y_min > title.y_min + 5.0 && l[0].y_min < at("SHORTONE").y_min - 5.0)
        .collect();
    assert!(entry_lines.len() >= 3, "the long entry is only {} lines", entry_lines.len());
    close(entry_lines[0][0].x_min, 72.0, 0.5, "first line of an entry");
    close(entry_lines[1][0].x_min, 72.0 + 36.0, 0.5, "continuation line");
    close(entry_lines[1][0].y_min - entry_lines[0][0].y_min, 24.0, 0.5, "double spacing inside an entry");
    close(at("SHORTTWO").y_min - at("SHORTONE").y_min, 24.0, 0.5, "no space after an entry beyond the line spacing");
    let fonts = pdf_fonts(&pdf);
    assert!(fonts.contains("Bold") && fonts.contains("Italic"), "no bold or italic face:\n{fonts}");
    pdf
}

#[test]
fn the_apa_layout_has_references_numbers_and_heading_looks() {
    let pdf = check_apa_layout(TEMPLATE);
    println!("the APA sample as a PDF, to open in Preview: {}", keep_for_a_person(&pdf, "typst-apa-sample.pdf").display());
}

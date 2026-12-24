//! Contents page tests (card TY-11): the `contents` marker draws "Contents" centred and bold, then
//! one single-spaced entry per outlined heading of level 1 and 2 with dot leaders and the number
//! the heading's page shows in its own label; long titles hang; the text after the contents starts
//! on a new page. Each test compiles a small document with the real template and reads it back with
//! poppler. The rules are those of `src/export/pdf/toc.ts`.
use serde_json::{json, Value};

use super::tests_support::*;
use super::{compile_pdf, TEMPLATE};

const CONTENTS: &str = include_str!("fixtures/contents.json");

fn close(a: f64, b: f64, tolerance: f64, what: &str) {
    assert!((a - b).abs() <= tolerance, "{what}: {a:.2} is not within {tolerance} of {b:.2}");
}

/// A heading block as the data module writes it (`outlined` is true for levels 1 and 2).
fn head(text: &str, level: u32) -> Value {
    with(
        paragraph(json!([{ "text": text }])),
        json!({ "kind": "heading", "level": level, "outlined": level <= 2, "plain": text }),
    )
}

fn marker() -> Value {
    json!({ "kind": "contents" })
}

fn break_() -> Value {
    json!({ "kind": "pageBreak" })
}

/// Compiles `doc` with `template` and returns the words.
fn words_with(template: &str, doc: &Value) -> Vec<Word> {
    let pdf = compile_pdf(template, &doc.to_string(), vec![], vec![]).unwrap_or_else(|e| panic!("{}", e.to_wire()));
    pdf_words(&pdf)
}

fn words_of(doc: &Value) -> Vec<Word> {
    words_with(TEMPLATE, doc)
}

/// The lines of the contents page (page 1): each line's words, top to bottom.
fn page_one_lines(all: &[Word]) -> Vec<Vec<Word>> {
    let first: Vec<Word> = all.iter().filter(|w| w.page == 1 && w.y_max < 719.0).cloned().collect();
    lines(&first)
}

fn line_text(line: &[Word]) -> String {
    line.iter().map(|w| w.text.as_str()).collect::<Vec<_>>().join(" ")
}

/// The first word of a line that is not a run of dots and not the number at its end.
fn title_words(line: &[Word]) -> Vec<&Word> {
    line.iter().filter(|w| !w.text.chars().all(|c| c == '.')).collect()
}

/// The standard document of tests (a) and (b): the contents, then headings of three levels. The level 3
/// heading is marked `outlined: true` on purpose, so only the depth of the contents keeps it out.
fn simple_doc() -> Value {
    document(vec![
        marker(),
        head("Alpha", 1),
        text_paragraph("Body of alpha."),
        head("Beta", 2),
        text_paragraph("Body of beta."),
        with(head("Gamma", 3), json!({ "outlined": true })),
        text_paragraph("Body of gamma."),
        head("Delta", 1),
        text_paragraph("Body of delta."),
    ])
}

/// What is wrong with the simple document's contents page, or None.
fn simple_problem(template: &str) -> Option<String> {
    let all = words_with(template, &simple_doc());
    let rows = page_one_lines(&all);
    let texts: Vec<String> = rows.iter().map(|r| line_text(r)).collect();
    if texts.len() != 4 {
        return Some(format!("the contents page has {} lines, wanted 4 (Contents and three entries): {texts:?}", texts.len()));
    }
    if !texts[0].contains("Contents") {
        return Some(format!("first line is {:?}", texts[0]));
    }
    let want = ["Alpha", "Beta", "Delta"];
    for (i, w) in want.iter().enumerate() {
        if !texts[i + 1].starts_with(w) {
            return Some(format!("entry {} is {:?}, wanted {w}", i + 1, texts[i + 1]));
        }
    }
    None
}

#[test]
fn contents_lists_headings() {
    let all = words_of(&simple_doc());
    let rows = page_one_lines(&all);
    let texts: Vec<String> = rows.iter().map(|r| line_text(r)).collect();
    println!("contents page lines: {texts:?}");
    assert_eq!(simple_problem(TEMPLATE), None);

    // "Contents" is centred on the line and bold: it is wider than the same word in the regular face.
    let title = &rows[0][0];
    close((title.x_min + title.x_max) / 2.0, 306.0, 1.0, "centre of the title");
    let regular = words_of(&document(vec![text_paragraph("Contents")]));
    let bold = words_of(&document(vec![paragraph(json!([{ "text": "Contents", "bold": true }]))]));
    let (rw, bw) = (regular[0].x_max - regular[0].x_min, bold[0].x_max - bold[0].x_min);
    println!("Contents: regular {rw:.2} pt wide, bold {bw:.2} pt wide, on the contents page {:.2} pt", title.x_max - title.x_min);
    assert!(bw > rw + 0.5, "the bold word should be wider than the regular one: {bw} vs {rw}");
    close(title.x_max - title.x_min, bw, 0.3, "the title's width against the bold word");

    // Entries are single-spaced with 6 pt after each; level 2 is 36 pt in.
    close(rows[1][0].x_min, 72.0, 0.6, "level 1 starts at the margin");
    close(rows[2][0].x_min, 108.0, 0.6, "level 2 is indented 36 pt");
    close(rows[2][0].y_min - rows[1][0].y_min, 18.0, 0.6, "pitch between two entries (12 + 6)");
    close(rows[3][0].y_min - rows[2][0].y_min, 18.0, 0.6, "pitch between two entries (12 + 6)");
    // 12 pt line, then 24 pt blank (twice the size), as in the classic exporter.
    close(rows[1][0].y_min - rows[0][0].y_min, 12.0 + 24.0, 0.6, "gap between the title and the first entry");
    // The entry words are the regular face (an entry is not a heading).
    let beta_on_page_one = rows[2][0].x_max - rows[2][0].x_min;
    let beta_body = words_of(&document(vec![text_paragraph("Beta")]));
    close(beta_on_page_one, beta_body[0].x_max - beta_body[0].x_min, 0.3, "an entry is drawn in the regular face");
}

#[test]
fn outlined_false_is_left_out() {
    // Level 3 and a heading with outlined: false are not listed; they stay in the body.
    let doc = document(vec![
        marker(),
        head("Alpha", 1),
        with(head("Hidden", 1), json!({ "outlined": false })),
        head("Gamma", 3),
        head("Delta", 2),
    ]);
    let all = words_of(&doc);
    let texts: Vec<String> = page_one_lines(&all).iter().map(|r| line_text(r)).collect();
    println!("{texts:?}");
    assert_eq!(texts.len(), 3, "Contents, Alpha, Delta: {texts:?}");
    assert!(texts[1].starts_with("Alpha") && texts[2].starts_with("Delta"), "{texts:?}");
    for w in ["Hidden", "Gamma"] {
        assert!(!all.iter().any(|x| x.page == 1 && x.text == w), "{w} is on the contents page");
        assert!(all.iter().any(|x| x.page > 1 && x.text == w), "{w} is still in the body");
    }
}

#[test]
fn the_contents_check_notices_a_third_level() {
    // Negative control: a copy of the template that lists three levels fails the same check.
    let loose = TEMPLATE.replace("depth: 2", "depth: 3");
    assert_ne!(loose, TEMPLATE, "the template has no `depth: 2` to loosen");
    let found = simple_problem(&loose);
    println!("a copy that lists level 3: {found:?}");
    assert!(found.is_some(), "the check should notice a level 3 entry");
}

#[test]
fn a_heading_with_no_words_is_left_out() {
    let doc = document(vec![
        marker(),
        head("Alpha", 1),
        with(paragraph(json!([{ "text": "  " }])), json!({ "kind": "heading", "level": 1, "outlined": true })),
        head("Delta", 1),
    ]);
    let texts: Vec<String> = page_one_lines(&words_of(&doc)).iter().map(|r| line_text(r)).collect();
    assert_eq!(texts.len(), 3, "{texts:?}");
}

/// The label a page shows in its bottom margin.
fn margin(all: &[Word], page: usize) -> String {
    let mut found: Vec<&Word> = all.iter().filter(|w| w.page == page && w.y_min >= 719.5).collect();
    found.sort_by(|a, b| a.x_min.partial_cmp(&b.x_min).unwrap());
    found.iter().map(|w| w.text.as_str()).collect::<Vec<_>>().join(" ")
}

#[test]
fn page_numbers_are_the_labels() {
    // The contents (page i), a preface (page ii), then the body from page 1.
    let mut doc = document(vec![
        marker(),
        head("Preface", 1),
        text_paragraph("Preface text."),
        json!({ "kind": "bodyStart" }),
        head("Chapter One", 1),
        text_paragraph("One."),
        break_(),
        head("Section One Point One", 2),
        text_paragraph("Sub."),
        break_(),
        head("Chapter Two", 1),
        text_paragraph("Two."),
    ]);
    doc["settings"]["numbers"] = json!({ "show": true, "position": "bottom-center", "headerText": "", "footerText": "", "style": "n", "firstDifferent": false });
    let all = words_of(&doc);
    let rows = page_one_lines(&all);
    let texts: Vec<String> = rows.iter().map(|r| line_text(r)).collect();
    println!("contents lines: {texts:?}");
    assert_eq!(rows.len(), 5, "Contents and four entries: {texts:?}");
    assert_eq!(margin(&all, 1), "i", "the contents page itself is page i");
    // Each heading's own page, its own label, and the number the contents print for it.
    let headings = [("Preface", 1usize), ("Chapter", 2), ("Section", 3), ("Chapter", 4)];
    let mut seen = Vec::new();
    for (i, (first, row)) in headings.iter().enumerate() {
        let entry = &rows[*row];
        assert!(entry[0].text == *first, "row {row} starts with {first}: {texts:?}");
        let printed = entry.last().unwrap().text.clone();
        // The heading's page: the nth heading word found after the contents page.
        let heading_pages: Vec<usize> = {
            let mut pages: Vec<usize> = all.iter().filter(|w| w.page > 1 && w.text == *first && w.y_max < 130.0).map(|w| w.page).collect();
            pages.sort();
            pages
        };
        let page = if *first == "Chapter" { heading_pages[if i == 1 { 0 } else { 1 }] } else { heading_pages[0] };
        let label = margin(&all, page);
        println!("{first}: page {page} shows {label:?}; the contents print {printed:?}");
        assert_eq!(printed, label, "the number printed for {first}");
        seen.push(label);
    }
    assert_eq!(seen, vec!["ii", "1", "2", "3"], "roman front pages, the body restarts at 1");
}

#[test]
fn a_title_page_layout_does_not_count_page_one() {
    // Chicago: page 1 carries no number and the page after it reads 1; the contents follow the
    // title page, so the contents page itself is the page that reads 1.
    let mut doc = document(vec![
        text_paragraph("Title page"),
        break_(),
        marker(),
        head("Alpha", 1),
        text_paragraph("Text."),
    ]);
    doc["layout"]["titlePageFirst"] = json!(true);
    doc["settings"]["numbers"] = json!({ "show": true, "position": "bottom-center", "headerText": "", "footerText": "", "style": "n", "firstDifferent": false });
    let all = words_of(&doc);
    let on_page_two: Vec<Word> = all.iter().filter(|w| w.page == 2 && w.y_max < 719.0).cloned().collect();
    let rows = lines(&on_page_two);
    let alpha = rows.iter().find(|r| r[0].text == "Alpha").expect("an Alpha entry on page 2");
    let alpha_page = all.iter().find(|w| w.page > 2 && w.text == "Alpha").unwrap().page;
    println!("Alpha: contents print {:?}; its page shows {:?}", alpha.last().unwrap().text, margin(&all, alpha_page));
    assert_eq!(alpha.last().unwrap().text, margin(&all, alpha_page));
    assert_eq!(margin(&all, alpha_page), "2");
}

#[test]
fn dot_leaders() {
    let all = words_of(&simple_doc());
    let rows = page_one_lines(&all);
    for row in &rows[1..] {
        let dots: Vec<&Word> = row.iter().filter(|w| w.text.len() >= 5 && w.text.chars().all(|c| c == '.')).collect();
        assert_eq!(dots.len(), 1, "one run of leader dots in {:?}", line_text(row));
        let title_end = title_words(row)[0].x_max;
        let number = row.last().unwrap();
        assert!(number.text.chars().all(|c| c.is_ascii_digit()), "the row ends with a number: {:?}", line_text(row));
        assert!(dots[0].x_min > title_end && dots[0].x_max < number.x_min, "the dots sit between title and number");
        close(number.x_max, 540.0, 0.8, "the number ends at the right margin");
    }
}

#[test]
fn long_titles_hang() {
    let long = "A very long chapter title that keeps going and going so that it cannot possibly fit on one line of the contents page and must wrap";
    let doc = document(vec![marker(), head(long, 1), head("Short", 1), head(long, 2)]);
    let rows = page_one_lines(&words_of(&doc));
    let texts: Vec<String> = rows.iter().map(|r| line_text(r)).collect();
    println!("{texts:?}");
    // First entry: two lines or more; the continuation starts 36 pt in. The number is on the last line.
    let first = rows.iter().position(|r| r[0].text == "A").expect("first entry");
    let short = rows.iter().position(|r| r[0].text == "Short").expect("short entry");
    assert!(short - first >= 2, "the long title wraps: {texts:?}");
    close(rows[first][0].x_min, 72.0, 0.6, "first line of a level 1 title");
    for r in &rows[first + 1..short] {
        close(r[0].x_min, 108.0, 0.6, "a continuation line hangs 36 pt in");
    }
    let last = &rows[short - 1];
    assert!(last.last().unwrap().text.chars().all(|c| c.is_ascii_digit()), "the number sits on the last line: {texts:?}");
    // A level 2 entry hangs 36 pt further.
    let second = rows.iter().rposition(|r| r[0].text == "A").expect("level 2 entry");
    close(rows[second][0].x_min, 108.0, 0.6, "level 2 first line");
    close(rows[second + 1][0].x_min, 144.0, 0.6, "level 2 continuation");
}

#[test]
fn contents_then_new_page() {
    let doc = document(vec![marker(), head("Alpha", 1), text_paragraph("AFTERTEXT")]);
    let all = words_of(&doc);
    let after = all.iter().find(|w| w.text == "AFTERTEXT").unwrap();
    assert!(after.page >= 2, "the text after the contents starts on a new page: page {}", after.page);
    // A contents page at the very end leaves no empty page behind it.
    let tail = document(vec![text_paragraph("Body"), head("Alpha", 1), break_(), marker()]);
    let pdf = compile_ok(&tail);
    let pages = pdf_text(&pdf).matches('\u{c}').count();
    println!("pages with the contents at the end: {pages}");
    assert_eq!(pages, 2, "body page and contents page, nothing after");
}

#[test]
fn no_marker_no_contents() {
    let doc = document(vec![head("Alpha", 1), text_paragraph("Text."), head("Delta", 2)]);
    let all = words_of(&doc);
    assert!(!all.iter().any(|w| w.text == "Contents"), "no Contents title without the marker");
    assert_eq!(all.iter().filter(|w| w.text == "Alpha").count(), 1, "Alpha is drawn once");
}

#[test]
fn an_entry_is_the_plain_words_at_body_size() {
    // A 20 pt bold heading: the entry shows its plain words, regular, at the body's size.
    let big = with(
        paragraph(json!([{ "text": "Alpha", "size": 20, "bold": true }])),
        json!({ "kind": "heading", "level": 1, "outlined": true, "plain": "Alpha" }),
    );
    let all = words_of(&document(vec![marker(), big]));
    let body = words_of(&document(vec![text_paragraph("Alpha")]));
    let entry = all.iter().find(|w| w.page == 1 && w.text == "Alpha").expect("an entry");
    close(entry.x_max - entry.x_min, body[0].x_max - body[0].x_min, 0.3, "the entry's width");
}

#[test]
fn hostile_titles_are_literal() {
    let doc = document(vec![marker(), head("*bold* #read(\"/etc/hosts\") $x$", 1)]);
    let all = words_of(&doc);
    let text = line_text(&page_one_lines(&all)[1]);
    println!("{text}");
    assert!(text.contains("*bold*") && text.contains("#read(\"/etc/hosts\")") && text.contains("$x$"), "{text}");
}

#[test]
fn the_contents_fixture_compiles_and_is_kept_for_a_person() {
    let pdf = compile_pdf(TEMPLATE, CONTENTS, vec![], vec![]).unwrap_or_else(|e| panic!("{}", e.to_wire()));
    let all = pdf_words(&pdf);
    // The fixture has a title page first, so the contents are on page 2.
    let on_page_two: Vec<Word> = all.iter().filter(|w| w.page == 2 && w.y_max < 719.0).cloned().collect();
    let rows = lines(&on_page_two);
    let texts: Vec<String> = rows.iter().map(|r| line_text(r)).collect();
    println!("contents.json, contents page: {texts:?}");
    assert!(texts[0].contains("Contents") && texts.len() >= 5, "{texts:?}");
    println!("contents.json as a PDF, to open in Preview: {}", keep_for_a_person(&pdf, "typst-contents-fixture.pdf").display());
}

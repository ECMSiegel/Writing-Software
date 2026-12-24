//! Page label tests (card TY-10): page number in six places, header text joined to the number,
//! "page X of Y", roman front matter, footer text, first page different, a title page that carries
//! no number, and hostile text in the header, footer and title. Each test builds a multi-page
//! document and reads the margins back with poppler. The rules are the ones of `src/export/pageLabel.ts`
//! and `src/export/pdf/labels.ts`.
use serde_json::{json, Value};

use super::tests_support::*;
use super::{compile_pdf, TEMPLATE};

const PAGES: &str = include_str!("fixtures/pages.json");

/// The 22 strings of `src/export/typst/hostileStrings.ts`.
const HOSTILE: [&str; 22] = [
    "#read(\"/etc/passwd\")",
    "#import \"@preview/cetz:0.3.0\": *",
    "$x^2$",
    "*not bold*",
    "_not italic_",
    "back\\slash \\ and \\n",
    "`backticks`",
    "```raw```",
    "<label>",
    "@ref",
    "= not a heading",
    "- not a list",
    "+ not enum",
    "// not a comment",
    "/* not a comment */",
    "#{ panic(\"boom\") }",
    "#eval(\"1+1\")",
    "#image(\"/etc/hosts\")",
    "\\#escaped",
    "[brackets] ~ tilde -- dash --- em",
    "#set page(fill: red)",
    "\"quotes\" 'single'",
];

fn close(a: f64, b: f64, tolerance: f64, what: &str) {
    assert!((a - b).abs() <= tolerance, "{what}: {a:.2} is not within {tolerance} of {b:.2}");
}

/// `n` pages, each one line "BODY<k>" and a page break between them.
fn pages(n: usize) -> Vec<Value> {
    let mut blocks = Vec::new();
    for k in 1..=n {
        blocks.push(text_paragraph(&format!("BODY{k}")));
        if k < n {
            blocks.push(json!({ "kind": "pageBreak" }));
        }
    }
    blocks
}

/// A document of `blocks` with page numbers on, bottom right, and the changes of `tweak`.
fn numbered(blocks: Vec<Value>, tweak: impl FnOnce(&mut Value)) -> Value {
    let mut doc = document(blocks);
    doc["settings"]["numbers"] = json!({
        "show": true, "position": "bottom-right", "headerText": "", "footerText": "", "style": "n", "firstDifferent": false
    });
    tweak(&mut doc);
    doc
}

fn words_of(doc: &Value) -> Vec<Word> {
    pdf_words(&compile_ok(doc))
}

/// The words in the top or bottom margin of `page` (a letter page with 1 inch margins).
fn margin_words(all: &[Word], page: usize) -> Vec<Word> {
    all.iter().filter(|w| w.page == page && (w.y_max <= 72.5 || w.y_min >= 719.5)).cloned().collect()
}

/// What the margins of `page` say, top to bottom and left to right, joined with spaces.
fn margin_text(all: &[Word], page: usize) -> String {
    let mut words = margin_words(all, page);
    words.sort_by(|a, b| a.y_min.partial_cmp(&b.y_min).unwrap().then(a.x_min.partial_cmp(&b.x_min).unwrap()));
    words.iter().map(|w| w.text.as_str()).collect::<Vec<_>>().join(" ")
}

fn labels(all: &[Word], n: usize) -> Vec<String> {
    (1..=n).map(|p| margin_text(all, p)).collect()
}

#[test]
fn plain_project() {
    let all = words_of(&numbered(pages(3), |_| {}));
    assert_eq!(labels(&all, 3), vec!["1", "2", "3"]);
    let label = margin_words(&all, 2)[0].clone();
    println!("default label box: x {:.2}..{:.2}, y {:.2}..{:.2}", label.x_min, label.x_max, label.y_min, label.y_max);
    assert!(label.y_min >= 719.5, "the label is not in the bottom margin: y_min {}", label.y_min);
    close(label.x_max, 540.0, 10.0, "the label's right edge against the right margin");
    // Today's exporter draws the baseline half way down the bottom margin (756 pt from the top).
    close(label.y_max, 756.0 + 2.0, 6.0, "the label's lower edge against today's baseline");
}

#[test]
fn six_positions() {
    for position in ["top-left", "top-center", "top-right", "bottom-left", "bottom-center", "bottom-right"] {
        let all = words_of(&numbered(pages(2), |d| d["settings"]["numbers"]["position"] = json!(position)));
        let found = margin_words(&all, 1);
        assert_eq!(found.len(), 1, "{position}: {found:?}");
        let label = &found[0];
        if position.starts_with("top") {
            assert!(label.y_max <= 72.5, "{position}: y_max {}", label.y_max);
        } else {
            assert!(label.y_min >= 719.5, "{position}: y_min {}", label.y_min);
        }
        match position.split('-').nth(1).unwrap() {
            "left" => close(label.x_min, 72.0, 1.0, position),
            "right" => close(label.x_max, 540.0, 1.0, position),
            _ => close((label.x_min + label.x_max) / 2.0, 306.0, 1.0, position),
        }
        println!("{position}: x {:.2}..{:.2} y {:.2}..{:.2}", label.x_min, label.x_max, label.y_min, label.y_max);
    }
}

#[test]
fn header_text_joins_number() {
    let all = words_of(&numbered(pages(2), |d| {
        d["settings"]["numbers"]["headerText"] = json!("Smith");
        d["settings"]["numbers"]["position"] = json!("top-right");
    }));
    assert_eq!(labels(&all, 2), vec!["Smith 1", "Smith 2"]);
    let smith = all.iter().find(|w| w.page == 2 && w.text == "Smith").unwrap();
    let two = all.iter().find(|w| w.page == 2 && w.text == "2").unwrap();
    assert!((smith.y_min - two.y_min).abs() < 1.0 && smith.x_max < two.x_min, "one line, text then number");
}

#[test]
fn header_text_alone_at_top() {
    // The number at the foot keeps its own place; the words stand at the top, on the band's side.
    for (side, x) in [("left", 72.0), ("right", 540.0)] {
        let all = words_of(&numbered(pages(2), |d| {
            d["settings"]["numbers"]["headerText"] = json!("Smith");
            d["settings"]["numbers"]["band"] = json!({ "alone": true, "side": side });
        }));
        let found = margin_words(&all, 2);
        let smith = found.iter().find(|w| w.text == "Smith").unwrap();
        let two = found.iter().find(|w| w.text == "2").unwrap();
        assert!(found.len() == 2 && smith.y_max <= 72.5 && two.y_min >= 719.5, "{side}: {found:?}");
        close(if side == "left" { smith.x_min } else { smith.x_max }, x, 1.0, side);
        close(two.x_max, 540.0, 1.0, "the number stays at the bottom right");
    }
}

#[test]
fn title_page_first() {
    let all = words_of(&numbered(pages(3), |d| d["layout"]["titlePageFirst"] = json!(true)));
    assert_eq!(labels(&all, 3), vec!["", "1", "2"], "page 1 has no label and page 2 reads 1");
}

#[test]
fn first_different() {
    let all = words_of(&numbered(pages(3), |d| d["settings"]["numbers"]["firstDifferent"] = json!(true)));
    assert_eq!(labels(&all, 3), vec!["", "2", "3"], "page 1 has no label and page 2 reads 2");
    // The header text goes with the number.
    let all = words_of(&numbered(pages(2), |d| {
        d["settings"]["numbers"]["firstDifferent"] = json!(true);
        d["settings"]["numbers"]["headerText"] = json!("Smith");
    }));
    assert_eq!(labels(&all, 2), vec!["", "Smith 2"]);
}

#[test]
fn n_of_total() {
    let all = words_of(&numbered(pages(3), |d| d["settings"]["numbers"]["style"] = json!("n-of-total")));
    assert_eq!(labels(&all, 3), vec!["page 1 of 3", "page 2 of 3", "page 3 of 3"]);
    // With a title page the last page shows 3, so Y is 3.
    let all = words_of(&numbered(pages(4), |d| {
        d["settings"]["numbers"]["style"] = json!("n-of-total");
        d["layout"]["titlePageFirst"] = json!(true);
    }));
    assert_eq!(labels(&all, 4), vec!["", "page 1 of 3", "page 2 of 3", "page 3 of 3"]);
}

/// Two front-matter pages, then the body (three pages); the body starts where the marker is. The
/// first form has a page break before the marker, the second does not: the marker breaks the page.
fn front_matter_blocks(break_before_marker: bool) -> Vec<Value> {
    let mut blocks = vec![text_paragraph("BODY1"), json!({ "kind": "pageBreak" }), text_paragraph("BODY2")];
    if break_before_marker {
        blocks.push(json!({ "kind": "pageBreak" }));
    }
    blocks.push(json!({ "kind": "bodyStart" }));
    for k in 3..=5 {
        blocks.push(text_paragraph(&format!("BODY{k}")));
        if k < 5 {
            blocks.push(json!({ "kind": "pageBreak" }));
        }
    }
    blocks
}

#[test]
fn front_matter() {
    for break_before_marker in [true, false] {
        let all = words_of(&numbered(front_matter_blocks(break_before_marker), |_| {}));
        assert_eq!(labels(&all, 5), vec!["i", "ii", "1", "2", "3"], "break before marker {break_before_marker}");
        // Page X of Y: front pages show plain roman numbers, body pages "page 1 of 4" (Y is the last number).
        let all = words_of(&numbered(front_matter_blocks(break_before_marker), |d| {
            d["settings"]["numbers"]["style"] = json!("n-of-total")
        }));
        assert_eq!(
            labels(&all, 5),
            vec!["i", "ii", "page 1 of 3", "page 2 of 3", "page 3 of 3"],
            "n-of-total, break before marker {break_before_marker}"
        );
    }
}

#[test]
fn front_matter_and_title_page() {
    let all = words_of(&numbered(front_matter_blocks(true), |d| d["layout"]["titlePageFirst"] = json!(true)));
    assert_eq!(labels(&all, 5), vec!["", "ii", "1", "2", "3"], "page 1 is blank and page 2 reads ii");
    let all = words_of(&numbered(front_matter_blocks(true), |d| {
        d["layout"]["titlePageFirst"] = json!(true);
        d["settings"]["numbers"]["style"] = json!("n-of-total");
    }));
    assert_eq!(labels(&all, 5), vec!["", "ii", "page 1 of 3", "page 2 of 3", "page 3 of 3"]);
}

#[test]
fn footer_text() {
    // At the left, bottom margin.
    let all = words_of(&numbered(pages(3), |d| d["settings"]["numbers"]["footerText"] = json!("Draft")));
    let draft = all.iter().find(|w| w.page == 2 && w.text == "Draft").expect("Draft on page 2");
    assert!(draft.y_min >= 719.5, "the footer text is not in the bottom margin: {}", draft.y_min);
    close(draft.x_min, 72.0, 1.0, "footer text at the left");
    assert_eq!(margin_text(&all, 2), "Draft 2");
    // At the right when the number is at the bottom left.
    let all = words_of(&numbered(pages(2), |d| {
        d["settings"]["numbers"]["footerText"] = json!("Draft");
        d["settings"]["numbers"]["position"] = json!("bottom-left");
    }));
    let draft = all.iter().find(|w| w.page == 2 && w.text == "Draft").unwrap();
    close(draft.x_max, 540.0, 1.0, "footer text at the right");
    let two = all.iter().find(|w| w.page == 2 && w.text == "2").unwrap();
    close(two.x_min, 72.0, 1.0, "number at the left");
    // Hidden on page 1 when page 1 is unlabelled (first page different, or a title page).
    let all = words_of(&numbered(pages(2), |d| {
        d["settings"]["numbers"]["footerText"] = json!("Draft");
        d["settings"]["numbers"]["firstDifferent"] = json!(true);
    }));
    assert_eq!(labels(&all, 2), vec!["", "Draft 2"]);
    let all = words_of(&numbered(pages(2), |d| {
        d["settings"]["numbers"]["footerText"] = json!("Draft");
        d["layout"]["titlePageFirst"] = json!(true);
    }));
    assert_eq!(labels(&all, 2), vec!["", "Draft 1"]);
    // Footer text with the number off still shows (today's exporter draws it alone).
    let all = words_of(&numbered(pages(1), |d| {
        d["settings"]["numbers"]["footerText"] = json!("Only");
        d["settings"]["numbers"]["show"] = json!(false);
    }));
    assert_eq!(labels(&all, 1), vec!["Only"]);
    // A footer longer than 40% of the line, with the number below, wraps (today's "..." cut is not kept).
    // (The setting keeps at most 60 characters, so nine short words is as long as a footer gets.)
    let long = (1..=9).map(|i| format!("word{i}")).collect::<Vec<_>>().join(" ");
    let all = words_of(&numbered(pages(1), |d| d["settings"]["numbers"]["footerText"] = json!(long)));
    let foot: Vec<Word> = margin_words(&all, 1).into_iter().filter(|w| w.text.starts_with("word")).collect();
    assert_eq!(foot.len(), 9, "every word of the footer is there: {foot:?}");
    assert!(foot.iter().all(|w| w.x_max <= 72.0 + 0.4 * 468.0 + 1.0), "the footer runs past 40% of the line");
    let mut rows: Vec<i64> = foot.iter().map(|w| w.y_min.round() as i64).collect();
    rows.dedup();
    assert!(rows.len() >= 2, "the long footer did not wrap");
}

#[test]
fn numbers_off() {
    let all = words_of(&numbered(pages(2), |d| d["settings"]["numbers"]["show"] = json!(false)));
    assert_eq!(labels(&all, 2), vec!["", ""], "nothing is drawn");
    let all = words_of(&numbered(pages(2), |d| {
        d["settings"]["numbers"]["show"] = json!(false);
        d["settings"]["numbers"]["headerText"] = json!("Only text");
    }));
    assert_eq!(labels(&all, 2), vec!["Only text", "Only text"], "the header text alone, no number");
    // At the top, though the number's place is at the bottom.
    assert!(margin_words(&all, 1).iter().all(|w| w.y_max <= 72.5), "not at the top: {:?}", margin_words(&all, 1));
}

fn squeezed(text: &str) -> String {
    // (poppler writes an apostrophe as an entity that the shared reader does not know.)
    text.replace("&apos;", "'").chars().filter(|c| !c.is_whitespace()).collect()
}

/// The header text `hostile` as the margin of a one-page document says it, compiled with `template`.
fn header_margin(template: &str, hostile: &str) -> String {
    let doc = numbered(pages(1), |d| {
        d["settings"]["numbers"]["show"] = json!(false);
        d["settings"]["numbers"]["headerText"] = json!(hostile);
    });
    let pdf = compile_pdf(template, &doc.to_string(), vec![], vec![]).unwrap_or_else(|e| panic!("{}", e.to_wire()));
    squeezed(&pdf_words(&pdf).iter().filter(|w| w.y_max <= 72.5 || w.y_min >= 719.5).map(|w| w.text.clone()).collect::<Vec<_>>().join(" "))
}

#[test]
fn the_hostile_check_notices_a_header_that_is_run_as_markup() {
    // On a copy of the template that turns the header text into markup, the same check must fail.
    let doctored = TEMPLATE.replace(
        "text(size: 10pt, parts.join(\" \"))",
        "text(size: 10pt, eval(parts.join(\" \"), mode: \"markup\"))",
    );
    assert_ne!(doctored, TEMPLATE, "the template's label line was not found");
    let shown = header_margin(&doctored, "*not bold*");
    println!("a doctored header shows {shown:?} for \"*not bold*\"");
    assert_ne!(shown, squeezed("*not bold*"), "the check would not notice a header run as markup");
}

#[test]
fn hostile_header_footer_and_title() {
    for hostile in HOSTILE {
        let want = squeezed(hostile);
        // The header text (the number is off, so the text stands alone).
        let pdf = compile_ok(&numbered(pages(1), |d| {
            d["settings"]["numbers"]["show"] = json!(false);
            d["settings"]["numbers"]["headerText"] = json!(hostile);
        }));
        let margin = squeezed(&pdf_words(&pdf).iter().filter(|w| w.y_max <= 72.5 || w.y_min >= 719.5).map(|w| w.text.clone()).collect::<Vec<_>>().join(" "));
        assert_eq!(margin, want, "header text {hostile:?}");
        // The footer text.
        let pdf = compile_ok(&numbered(pages(1), |d| {
            d["settings"]["numbers"]["show"] = json!(false);
            d["settings"]["numbers"]["footerText"] = json!(hostile);
        }));
        let margin = squeezed(&pdf_words(&pdf).iter().filter(|w| w.y_max <= 72.5 || w.y_min >= 719.5).map(|w| w.text.clone()).collect::<Vec<_>>().join(" "));
        assert_eq!(margin, want, "footer text {hostile:?}");
        // The title: in the file's Title, and nowhere on the page.
        let mut doc = numbered(pages(1), |_| {});
        doc["meta"]["title"] = json!(hostile);
        let pdf = compile_ok(&doc);
        let info = squeezed(&run_tool("pdfinfo", &[], &pdf, false));
        assert!(info.contains(&format!("Title:{want}")), "title {hostile:?} in {info}");
    }
}

#[test]
fn the_pages_fixture_compiles_and_is_kept_for_a_person() {
    let pdf = compile_pdf(TEMPLATE, PAGES, vec![], vec![]).unwrap_or_else(|e| panic!("{}", e.to_wire()));
    let all = pdf_words(&pdf);
    let found = labels(&all, 5);
    println!("labels of pages.json: {found:?}");
    assert!(found[0].is_empty() && found[1].contains("ii") && found[2].contains("page 1 of 4"), "{found:?}");
    println!("pages.json as a PDF, to open in Preview: {}", keep_for_a_person(&pdf, "typst-pages-fixture.pdf").display());
}

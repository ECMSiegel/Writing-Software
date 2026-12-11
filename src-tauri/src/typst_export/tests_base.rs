//! Ordinary-text layout tests (card TY-6): page, fonts, marks, tabs, spacing, indents. Every
//! measurement is read back from the PDF with poppler (`tests_support`).
use serde_json::{json, Value};

use super::tests_support::*;
use super::{compile_pdf, EngineError};

const BASE: &str = include_str!("fixtures/base.json");
const HOSTILE: &str = include_str!("fixtures/hostile.json");

/// About `n` words of plain text that wrap over several 6.5 inch lines.
fn words(n: usize) -> String {
    let pool = ["quick", "brown", "fox", "jumps", "over", "the", "lazy", "dog", "while", "wizards", "box"];
    (0..n).map(|i| pool[i % pool.len()]).collect::<Vec<_>>().join(" ")
}

fn close(a: f64, b: f64, tolerance: f64, what: &str) {
    assert!((a - b).abs() <= tolerance, "{what}: {a:.2} is not within {tolerance} of {b:.2}");
}

fn first_line_y(pdf: &[u8], word: &str) -> f64 {
    let all = pdf_words(pdf);
    all.iter().find(|w| w.text == word).unwrap_or_else(|| panic!("no word {word:?} in {all:?}")).y_min
}

#[test]
fn text_comes_out_in_order() {
    let doc = document(vec![text_paragraph("Alpha one"), text_paragraph("Bravo two"), text_paragraph("Charlie three")]);
    let text = pdf_text(&compile_ok(&doc));
    let at = |needle: &str| text.find(needle).unwrap_or_else(|| panic!("{needle:?} is not in {text:?}"));
    assert!(at("Alpha one") < at("Bravo two") && at("Bravo two") < at("Charlie three"), "{text:?}");
}

#[test]
fn line_pitch_is_font_size_times_spacing() {
    for (spacing, pitch) in [(2.0, 24.0), (1.5, 18.0), (1.0, 12.0)] {
        let doc = document(vec![with(text_paragraph(&words(120)), json!({ "lineSpacing": spacing }))]);
        let all = lines(&pdf_words(&compile_ok(&doc)));
        assert!(all.len() >= 4, "only {} lines", all.len());
        for pair in all.windows(2) {
            close(pair[1][0].y_min - pair[0][0].y_min, pitch, 0.5, &format!("pitch at spacing {spacing}"));
        }
    }
}

#[test]
fn first_line_indent_and_side_indents() {
    // First-line indent: the first line starts 36 pt right of the second.
    let doc = document(vec![with(text_paragraph(&words(120)), json!({ "firstLine": 36 }))]);
    let all = lines(&pdf_words(&compile_ok(&doc)));
    close(all[0][0].x_min - all[1][0].x_min, 36.0, 0.5, "first-line indent");
    close(all[1][0].x_min, 72.0, 0.5, "second line starts at the margin");
    // Left indent: every line starts 36 pt right of the margin.
    let doc = document(vec![with(text_paragraph(&words(120)), json!({ "indentLeft": 36 }))]);
    for line in lines(&pdf_words(&compile_ok(&doc))) {
        close(line[0].x_min, 108.0, 0.5, "left indent");
    }
    // Right indent: lines break sooner, so no line passes page width - right margin - 72.
    let doc = document(vec![with(text_paragraph(&words(120)), json!({ "indentRight": 72 }))]);
    let all = lines(&pdf_words(&compile_ok(&doc)));
    let longest = all.iter().map(|l| l.last().unwrap().x_max).fold(0.0, f64::max);
    assert!(longest <= 612.0 - 72.0 - 72.0 + 0.5, "longest line reaches {longest}");
    assert!(longest > 400.0, "the lines are suspiciously short: {longest}");
}

#[test]
fn alignment() {
    let text = words(120);
    let run = |align: &str| {
        let doc = document(vec![with(text_paragraph(&text), json!({ "align": align }))]);
        lines(&pdf_words(&compile_ok(&doc)))
    };
    let centred = run("center");
    for line in &centred {
        let mid = (line[0].x_min + line.last().unwrap().x_max) / 2.0;
        close(mid, 306.0, 2.0, "centred line");
    }
    for line in &run("right") {
        close(line.last().unwrap().x_max, 540.0, 1.5, "right-aligned line");
    }
    let justified = run("justify");
    assert!(justified.len() >= 3);
    for line in &justified[..justified.len() - 1] {
        close(line.last().unwrap().x_max, 540.0, 1.0, "justified line");
    }
    let last = justified.last().unwrap().last().unwrap().x_max;
    assert!(last < 538.0, "the last justified line is stretched to {last}");
    let left = run("left");
    close(left[0][0].x_min, 72.0, 0.5, "left-aligned line");
}

#[test]
fn marks() {
    let doc = document(vec![
        paragraph(json!([
            { "text": "plain " }, { "text": "bold", "bold": true }, { "text": " " },
            { "text": "italic", "italic": true }, { "text": " " },
            { "text": "under", "underline": true }, { "text": " " },
            { "text": "struck", "strike": true }, { "text": " " },
            { "text": "marked", "highlight": "#FFFF00" }, { "text": " " },
            { "text": "red", "color": "#CC0000" }, { "text": " " },
            { "text": "big", "size": 18 }
        ])),
        paragraph(json!([{ "text": "mix " }, { "text": "sized", "size": 20, "sup": true }])),
        paragraph(json!([{ "text": "body word " }, { "text": "raised", "sup": true }, { "text": " more" }])),
    ]);
    let pdf = compile_ok(&doc);
    let fonts = pdf_fonts(&pdf);
    assert!(fonts.contains("Bold"), "no bold face in:\n{fonts}");
    assert!(fonts.contains("Italic"), "no italic face in:\n{fonts}");
    let all = pdf_words(&pdf);
    for word in ["plain", "bold", "italic", "under", "struck", "marked", "red", "big", "raised"] {
        assert!(all.iter().any(|w| w.text == word), "{word} is missing from {all:?}");
    }
    let body = all.iter().find(|w| w.text == "body").unwrap();
    let raised = all.iter().find(|w| w.text == "raised").unwrap();
    println!("body: y {:.2}..{:.2}; raised: y {:.2}..{:.2}", body.y_min, body.y_max, raised.y_min, raised.y_max);
    assert!(raised.y_max - raised.y_min < body.y_max - body.y_min, "the raised word is not smaller");
    assert!(raised.y_max < body.y_max, "the raised word is not higher");
    assert!(raised.y_min < body.y_min, "the raised word does not start higher");
    let big = all.iter().find(|w| w.text == "big").unwrap();
    assert!(big.y_max - big.y_min > body.y_max - body.y_min, "a run size of 18 is not bigger");
    // A raised run that also has its own size is shrunk too (the raised mark is relative to it).
    let sized = all.iter().find(|w| w.text == "sized").unwrap();
    assert!(sized.y_max - sized.y_min < big.y_max - big.y_min, "a raised sized run is not smaller than a plain sized one");
}

#[test]
fn tab_is_a_half_inch_gap() {
    let doc = document(vec![paragraph(json!([{ "text": "Alpha" }, { "tab": true }, { "text": "Beta" }]))]);
    let all = pdf_words(&compile_ok(&doc));
    let alpha = all.iter().find(|w| w.text == "Alpha").expect("Alpha");
    let beta = all.iter().find(|w| w.text == "Beta").expect("Beta");
    assert!(beta.x_min - alpha.x_max >= 30.0, "gap is {}", beta.x_min - alpha.x_max);
}

#[test]
fn br_starts_a_new_line() {
    let doc = document(vec![paragraph(json!([{ "text": "Alpha" }, { "br": true }, { "text": "Beta" }]))]);
    let all = pdf_words(&compile_ok(&doc));
    let alpha = all.iter().find(|w| w.text == "Alpha").expect("Alpha");
    let beta = all.iter().find(|w| w.text == "Beta").expect("Beta");
    close(beta.y_min - alpha.y_min, 12.0, 0.5, "the second line is one pitch lower");
    close(beta.x_min, alpha.x_min, 0.5, "both lines start at the margin");
}

#[test]
fn space_before_and_after() {
    let gap = |first: Value, second: Value| {
        let pdf = compile_ok(&document(vec![first, second]));
        first_line_y(&pdf, "Beta") - first_line_y(&pdf, "Alpha")
    };
    let plain = |t: &str| text_paragraph(t);
    let control = gap(plain("Alpha"), plain("Beta"));
    close(control, 12.0, 0.5, "two single-spaced paragraphs");
    let before = gap(plain("Alpha"), with(plain("Beta"), json!({ "spaceBefore": 12 })));
    close(before - control, 12.0, 0.5, "space before");
    let after = gap(with(plain("Alpha"), json!({ "spaceAfter": 12 })), plain("Beta"));
    close(after - control, 12.0, 0.5, "space after");
    let both = gap(with(plain("Alpha"), json!({ "spaceAfter": 6 })), with(plain("Beta"), json!({ "spaceBefore": 12 })));
    close(both - control, 18.0, 0.5, "space after and before add up, as in today's exporter");
}

#[test]
fn empty_paragraph_keeps_a_line() {
    let spaced = |t: &str| with(text_paragraph(t), json!({ "lineSpacing": 2 }));
    let adjacent = compile_ok(&document(vec![spaced("Alpha"), spaced("Beta")]));
    let control = first_line_y(&adjacent, "Beta") - first_line_y(&adjacent, "Alpha");
    close(control, 24.0, 0.5, "two double-spaced paragraphs");
    let empty = with(paragraph(json!([])), json!({ "lineSpacing": 2 }));
    let between = compile_ok(&document(vec![spaced("Alpha"), empty, spaced("Beta")]));
    let with_empty = first_line_y(&between, "Beta") - first_line_y(&between, "Alpha");
    close(with_empty - control, 24.0, 0.5, "an empty paragraph adds one line pitch");
}

#[test]
fn body_font_family() {
    let mut doc = document(vec![text_paragraph("Sans text in the body font.")]);
    doc["settings"]["font"]["body"] = json!("Arial");
    let fonts = pdf_fonts(&compile_ok(&doc));
    assert!(fonts.contains("Arial"), "no Arial face in:\n{fonts}");
}

/// The 22 hostile strings must come out as printed text and compile without touching anything.
fn check_hostile(result: Result<Vec<u8>, EngineError>) -> Result<(), String> {
    let pdf = result.map_err(|e| format!("compile failed: {}", e.to_wire()))?;
    let squeeze = |s: &str| s.chars().filter(|c| !c.is_whitespace()).collect::<String>();
    let text = squeeze(&pdf_text(&pdf));
    let doc: Value = serde_json::from_str(HOSTILE).unwrap();
    let mut checked = 0;
    for block in doc["blocks"].as_array().unwrap() {
        for run in block["runs"].as_array().unwrap() {
            if let Some(t) = run["text"].as_str() {
                if !text.contains(&squeeze(t)) {
                    return Err(format!("the string {t:?} was not printed literally"));
                }
                checked += 1;
            }
        }
    }
    assert!(checked >= 22, "only {checked} strings checked");
    Ok(())
}

#[test]
fn hostile_strings_print_literally() {
    let result = compile_pdf(super::TEMPLATE, HOSTILE, vec![], vec![]);
    if let Err(e) = &result {
        assert!(!e.detail.to_lowercase().contains("access denied"), "the template tried to read something: {e:?}");
    }
    check_hostile(result).expect("hostile strings");
}

#[test]
fn the_hostile_check_catches_a_template_that_evals() {
    // A doctored template (kept here, never in the repo) that turns user text into markup.
    let doctored = "#let doc = json(\"/doc.json\")\n#for b in doc.blocks { for r in b.runs { eval(r.text, mode: \"markup\") } }\n";
    let result = compile_pdf(doctored, HOSTILE, vec![], vec![]);
    let verdict = check_hostile(result);
    println!("doctored template verdict: {verdict:?}");
    assert!(verdict.is_err(), "the hostile check would not notice an eval template");
}

#[test]
fn the_hostile_check_notices_text_that_was_turned_into_markup() {
    // A doctored template that compiles fine but turns only the `*not bold*` string into markup:
    // the check must see that the printed text lost its stars.
    let doctored = "#let doc = json(\"/doc.json\")\n#for b in doc.blocks { for r in b.runs { if r.at(\"text\", default: \"\").starts-with(\"*\") { eval(r.text, mode: \"markup\") } else { [#r.at(\"text\", default: \"\")] }; parbreak() } }\n";
    let verdict = check_hostile(compile_pdf(doctored, HOSTILE, vec![], vec![]));
    println!("doctored template (one string evaluated) verdict: {verdict:?}");
    let message = verdict.expect_err("the check must notice the changed text");
    assert!(message.contains("not printed literally"), "{message}");
}

#[test]
fn the_base_fixture_compiles_and_is_kept_for_a_person() {
    let pdf = compile_pdf(super::TEMPLATE, BASE, vec![], vec![]).unwrap_or_else(|e| panic!("{}", e.to_wire()));
    let text = pdf_text(&pdf);
    assert!(text.contains("First paragraph of the base document"), "{text:?}");
    assert!(text.contains("A centred line"), "{text:?}");
    let path = keep_for_a_person(&pdf, "typst-base-fixture.pdf");
    println!("base.json as a PDF, to open in Preview: {}", path.display());
}

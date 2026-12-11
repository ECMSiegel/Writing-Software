//! The rich document (card TY-12): the data `src/export/typst/golden.test.ts` builds from a project that
//! uses every feature of the feature table (marks, tab, lists, quote, code, tables with a merged cell and
//! a nested table, a picture with a caption, footnotes, a bibliography, contents, front matter, Hebrew
//! and Arabic, Greek and Cyrillic) with one hostile string in each text-bearing place. It must compile,
//! and every piece of text the data holds must be found in the PDF.
use serde_json::Value;

use super::tests_support::*;
use super::{compile_pdf, TEMPLATE};

const RICH: &str = include_str!("fixtures/rich.json");
const IMAGE: &[u8] = include_bytes!("fixtures/rich-image.png");

/// Every string under a key named `text`, anywhere in the data (runs of blocks, cells, notes, bibliography
/// entries, and the raw text of a code block).
fn texts(value: &Value, out: &mut Vec<String>) {
    match value {
        Value::Object(map) => {
            for (key, v) in map {
                match (key.as_str(), v) {
                    ("text", Value::String(s)) => out.push(s.clone()),
                    _ => texts(v, out),
                }
            }
        }
        Value::Array(items) => items.iter().for_each(|v| texts(v, out)),
        _ => {}
    }
}

fn squeezed(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn compiled(json: &str) -> Vec<u8> {
    compile_pdf(TEMPLATE, json, vec![IMAGE.to_vec()], vec![]).unwrap_or_else(|e| panic!("the template failed: {}", e.to_wire()))
}

#[test]
fn rich_document_compiles_and_every_text_is_found() {
    let pdf = compiled(RICH);
    let page_text = squeezed(&pdf_text(&pdf));
    let data: Value = serde_json::from_str(RICH).expect("rich.json is JSON");
    let mut all = Vec::new();
    texts(&data, &mut all);
    let wanted: Vec<String> = all.iter().map(|s| squeezed(s)).filter(|s| s.chars().count() >= 3).collect();
    println!("{} pieces of text of three or more characters", wanted.len());
    assert!(wanted.len() >= 30, "the walk found only {} texts", wanted.len());
    let missing: Vec<&String> = wanted.iter().filter(|w| !page_text.contains(w.as_str())).collect();
    assert!(missing.is_empty(), "not found in the PDF text: {missing:?}\n\nthe PDF text is:\n{page_text}");
    // The settings the walk does not look at: the header text is drawn on every page, the title is the project title.
    let header = data["settings"]["numbers"]["headerText"].as_str().expect("a header text");
    assert!(page_text.contains(header), "the header text {header:?} is not in the PDF text");
    assert_eq!(pdf_images(&pdf), 1, "the picture is drawn once");
    println!("rich.json as a PDF, to open in Preview: {}", keep_for_a_person(&pdf, "typst-rich-fixture.pdf").display());
}

#[test]
fn the_text_check_notices_a_missing_string() {
    // Negative control: a string that is in the data but never drawn (a run of a block kind the template
    // does not know is not drawn) is reported by name.
    let mut data: Value = serde_json::from_str(RICH).expect("rich.json is JSON");
    let hidden = "HIDDENSTRING never drawn";
    data["blocks"].as_array_mut().expect("blocks").push(serde_json::json!({ "kind": "mystery", "runs": [{ "text": hidden }] }));
    let pdf = compiled(&data.to_string());
    let page_text = squeezed(&pdf_text(&pdf));
    let mut all = Vec::new();
    texts(&data, &mut all);
    let missing: Vec<String> = all.iter().map(|s| squeezed(s)).filter(|s| s.chars().count() >= 3 && !page_text.contains(s.as_str())).collect();
    println!("missing in the doctored data: {missing:?}");
    assert_eq!(missing, vec![hidden.to_string()]);
}

//! Speed and memory of a 100,000-word document (card TY-16). The document has 100,007 words in
//! paragraphs and headings, 1,700 paragraphs, 40 headings, 300 footnotes, three tables and five
//! pictures (the same 1x1 PNG). The 5-second limit is checked only in a release build; a debug
//! build gets a 60-second ceiling. Timings are printed with `--nocapture`.
use std::time::Instant;

use serde_json::{json, Value};

use super::tests_support::*;
use super::{compile_pdf, fonts, TEMPLATE};

const PNG: &[u8] = include_bytes!("fixtures/rich-image.png");
const LIMIT_SECS: f64 = 5.0;
const DEBUG_CEILING_SECS: f64 = 60.0;
const WORD_TOTAL: usize = 100_007;
const PARAGRAPHS: usize = 1_700;
const HEADINGS: usize = 40;
const NOTE_EVERY: usize = 5;
const NOTES: usize = 300;
const POOL: [&str; 11] = ["quick", "brown", "fox", "jumps", "over", "the", "lazy", "dog", "while", "wizards", "box"];

fn words_from(start: usize, count: usize) -> String {
    (0..count).map(|k| POOL[(start + k) % POOL.len()]).collect::<Vec<_>>().join(" ")
}

fn cell(text: &str) -> Value {
    json!({ "header": false, "colspan": 1, "rowspan": 1, "blocks": [text_paragraph(text)] })
}

fn table(tag: usize) -> Value {
    let mut rows = vec![vec![cell(&format!("Table {tag}")), cell("Left"), cell("Right")]];
    for r in 1..4 {
        rows.push(vec![cell(&format!("Row {r}")), cell("1,234"), cell("5,678")]);
    }
    json!({ "kind": "table", "columns": 3, "headerRows": 0, "rows": rows })
}

/// The 100,000-word document. Headings take 2 words each; the paragraphs share the rest.
fn big_document() -> Value {
    let body_words = WORD_TOTAL - HEADINGS * 2;
    let (base, extra) = (body_words / PARAGRAPHS, body_words % PARAGRAPHS);
    let heading_every = PARAGRAPHS / HEADINGS;
    let mut blocks = Vec::new();
    let mut notes = Vec::new();
    let mut counted = 0;
    let mut word_at = 0;
    for i in 0..PARAGRAPHS {
        if i % heading_every == 0 && i / heading_every < HEADINGS {
            let title = format!("Chapter {}", i / heading_every + 1);
            counted += title.split_whitespace().count();
            blocks.push(with(text_paragraph(&title), json!({ "kind": "heading", "level": 1, "outlined": true })));
        }
        let count = base + usize::from(i < extra);
        counted += count;
        let mut runs = vec![json!({ "text": words_from(word_at, count) })];
        word_at += count;
        if i % NOTE_EVERY == 0 && i / NOTE_EVERY < NOTES {
            let number = i / NOTE_EVERY + 1;
            runs.push(json!({ "note": number }));
            notes.push(json!({ "number": number, "paragraphs": [[{ "text": format!("Note {number} text.") }]] }));
        }
        blocks.push(paragraph(json!(runs)));
        if [200, 400, 600, 800, 1000].contains(&i) {
            blocks.push(json!({ "kind": "image", "index": i / 200 - 1, "format": "png", "width": 75, "height": 37.5, "keepNext": false }));
        }
        if [300, 800, 1400].contains(&i) {
            blocks.push(table(i));
        }
    }
    assert_eq!(counted, WORD_TOTAL, "the document must hold the stated word count");
    let mut doc = document(blocks);
    doc["notes"] = json!(notes);
    doc
}

fn compile_timed(doc: &Value) -> (Vec<u8>, f64) {
    let json = doc.to_string();
    let images = vec![PNG.to_vec(); 5];
    let started = Instant::now();
    let pdf = compile_pdf(TEMPLATE, &json, images, vec![])
        .unwrap_or_else(|e| panic!("the template failed: {}", e.to_wire()));
    (pdf, started.elapsed().as_secs_f64())
}

/// Resident memory of this test process in MB, read with `ps` (None if `ps` is unavailable).
fn rss_mb() -> Option<f64> {
    let pid = std::process::id().to_string();
    let out = std::process::Command::new("ps").args(["-o", "rss=", "-p", &pid]).output().ok()?;
    let kb: f64 = String::from_utf8_lossy(&out.stdout).trim().parse().ok()?;
    Some(kb / 1024.0)
}

#[test]
fn a_100000_word_document_exports_in_five_seconds() {
    let font_load = fonts::base().load_time.as_secs_f64();
    let doc = big_document();
    let (pdf, secs) = compile_timed(&doc);
    let pages = pdf_words(&pdf).iter().map(|w| w.page).max().unwrap_or(0);
    let profile = if cfg!(debug_assertions) { "debug" } else { "release" };
    println!(
        "TY-16 timing: {secs:.2} s, {} bytes, {pages} pages, profile {profile}, fixed fonts loaded in {font_load:.2} s, rss {:?} MB",
        pdf.len(),
        rss_mb()
    );
    assert!(pdf.len() > 500_000, "the PDF is only {} bytes", pdf.len());
    if cfg!(debug_assertions) {
        assert!(secs < DEBUG_CEILING_SECS, "the debug export took {secs:.2} s");
    } else {
        assert!(secs < LIMIT_SECS, "the release export took {secs:.2} s, over {LIMIT_SECS} s");
    }
}

#[test]
fn repeat_exports_do_not_grow_without_limit() {
    fonts::base();
    let doc = big_document();
    let mut times = Vec::new();
    for run in 1..=5 {
        let (_pdf, secs) = compile_timed(&doc);
        println!("TY-16 repeat {run}: {secs:.2} s, rss {:?} MB", rss_mb());
        times.push(secs);
    }
    assert!(
        times[4] <= 2.0 * times[0],
        "the fifth export took {:.2} s, over twice the first ({:.2} s)",
        times[4],
        times[0]
    );
}

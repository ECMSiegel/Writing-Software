//! The reader samples (card TY-15): three Typst PDFs (Latin text, and the right-to-left and other-script
//! text once with a Times New Roman body and once with an Arial body) are written for the three PDF
//! readers (poppler's `pdftotext`, PDF.js and the Mac's own PDF engine), which the worker runs by hand
//! (their results are in the notes). The part a cargo test can settle is asserted here with poppler:
//! Latin, Greek and Cyrillic words, unpointed Hebrew and `عليكم` are found. السلام is NOT asserted
//! (poppler reads it as "السالم", a known reader limit) and pointed Hebrew is not asserted either.
use serde_json::Value;

use super::tests_support::*;
use super::{compile_pdf, TEMPLATE};

const LATIN: &str = include_str!("fixtures/readers-latin.json");
const RTL: &str = include_str!("fixtures/readers-rtl.json");
const RTL_ARIAL: &str = include_str!("fixtures/readers-rtl-arial.json");

fn squeezed(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn compiled(template: &str, json: &str) -> Vec<u8> {
    compile_pdf(template, json, vec![], vec![]).unwrap_or_else(|e| panic!("the template failed: {}", e.to_wire()))
}

/// The probes a sample must hold, as poppler reads them.
fn missing(json: &str, template: &str, probes: &[&str]) -> Vec<String> {
    let text = squeezed(&pdf_text(&compiled(template, json)));
    probes.iter().filter(|p| !text.contains(**p)).map(|p| p.to_string()).collect()
}

const LATIN_PROBES: [&str; 2] = ["Hamilton", "separation"];
const RTL_PROBES: [&str; 6] = ["Καλημέρα κόσμε", "Привет, мир", "عليكم", "שלום", "עולם", "Hello"];

#[test]
fn samples_are_written_for_the_readers() {
    let dir = std::env::temp_dir().join("ty15");
    std::fs::create_dir_all(&dir).expect("make the ty15 folder");
    for (name, json) in [("readers-latin", LATIN), ("readers-rtl", RTL), ("readers-rtl-arial", RTL_ARIAL)] {
        let pdf = compiled(TEMPLATE, json);
        std::fs::write(dir.join(format!("{name}.pdf")), &pdf).expect("write the sample");
        println!("{name}.pdf: {}", dir.join(format!("{name}.pdf")).display());
    }
    assert_eq!(missing(LATIN, TEMPLATE, &LATIN_PROBES), Vec::<String>::new(), "Latin words in readers-latin.pdf");
    assert_eq!(missing(RTL, TEMPLATE, &RTL_PROBES), Vec::<String>::new(), "words in readers-rtl.pdf (Times New Roman body)");
    assert_eq!(missing(RTL_ARIAL, TEMPLATE, &RTL_PROBES), Vec::<String>::new(), "words in readers-rtl-arial.pdf (Arial body)");
}

#[test]
fn the_arial_sample_really_has_an_arial_body() {
    let data: Value = serde_json::from_str(RTL_ARIAL).expect("JSON");
    assert_eq!(data["settings"]["font"]["body"], "Arial");
    let data: Value = serde_json::from_str(RTL).expect("JSON");
    assert_eq!(data["settings"]["font"]["body"], "Times New Roman");
    // The Latin text of the Arial sample is drawn in Arial: the PDF names the face.
    let fonts = pdf_fonts(&compiled(TEMPLATE, RTL_ARIAL));
    println!("{fonts}");
    assert!(fonts.contains("Arial"), "no Arial face in the Arial sample");
}

#[test]
fn the_probe_check_notices_a_changed_word() {
    // Negative control: the same check on a sample whose Latin text was altered names the missing word.
    let altered = LATIN.replace("Hamilton", "Hamxlton");
    assert_ne!(altered, LATIN);
    let found = missing(&altered, TEMPLATE, &LATIN_PROBES);
    println!("with the Latin text altered: {found:?}");
    assert_eq!(found, vec!["Hamilton".to_string()]);
}

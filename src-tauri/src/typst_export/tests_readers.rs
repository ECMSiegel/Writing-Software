//! The reader samples (card TY-15). What a cargo test can settle is asserted here with poppler:
//! Latin, Greek and Cyrillic words, unpointed Hebrew and `عليكم` are found. السلام is NOT asserted
//! (poppler reads it as "السالم", a known reader limit) and pointed Hebrew is not asserted either.
use super::tests_support::*;
use super::{compile_pdf, TEMPLATE};

const LATIN: &str = include_str!("fixtures/readers-latin.json");
const RTL: &str = include_str!("fixtures/readers-rtl.json");
const RTL_ARIAL: &str = include_str!("fixtures/readers-rtl-arial.json");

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
fn samples_hold_the_probe_words() {
    assert_eq!(missing(LATIN, TEMPLATE, &LATIN_PROBES), Vec::<String>::new(), "Latin words in readers-latin.pdf");
    assert_eq!(missing(RTL, TEMPLATE, &RTL_PROBES), Vec::<String>::new(), "words in readers-rtl.pdf (Times New Roman body)");
    assert_eq!(missing(RTL_ARIAL, TEMPLATE, &RTL_PROBES), Vec::<String>::new(), "words in readers-rtl-arial.pdf (Arial body)");
}

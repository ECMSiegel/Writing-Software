//! Engine tests (card TY-1). They need `Times New Roman.ttf` from the Mac's own font folder.
use super::{compile_pdf, TEMPLATE};

const TINY: &str = include_str!("fixtures/tiny.json");
const TIMES: &str = "/System/Library/Fonts/Supplemental/Times New Roman.ttf";

fn times() -> Vec<u8> {
    std::fs::read(TIMES).unwrap_or_else(|e| panic!("the test needs {TIMES}: {e}"))
}

#[test]
fn two_runs_give_identical_bytes() {
    let first = compile_pdf(TEMPLATE, TINY, vec![], vec![times()]).expect("first run");
    let second = compile_pdf(TEMPLATE, TINY, vec![], vec![times()]).expect("second run");
    assert!(first == second, "the two runs differ ({} and {} bytes)", first.len(), second.len());
}

#[test]
fn a_template_that_reads_a_file_is_refused() {
    for template in [
        r#"#read("/etc/passwd")"#,
        r#"#import "@preview/cetz:0.3.0": *"#,
        r#"#image("/etc/hosts")"#,
    ] {
        let err = compile_pdf(template, TINY, vec![], vec![times()])
            .expect_err(&format!("{template} must be refused"));
        assert_eq!(err.code, "compile", "{template}: {err:?}");
        assert!(
            err.detail.to_lowercase().contains("access denied"),
            "{template}: detail was {:?}",
            err.detail
        );
    }
}

#[test]
fn bad_json_is_a_data_error() {
    let err = compile_pdf(TEMPLATE, "{ not json", vec![], vec![times()]).expect_err("bad JSON");
    assert_eq!(err.code, "data", "{err:?}");
    assert!(err.to_wire().starts_with("data|"));
}

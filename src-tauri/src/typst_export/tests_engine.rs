//! Engine tests (card TY-1). They need `Times New Roman.ttf` from the Mac's own font folder.
use std::sync::Mutex;
use std::time::{Duration, Instant};

use super::tests_support::{document, text_paragraph};
use super::{compile_on_big_stack, compile_pdf, TEMPLATE};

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

/// Every order to forget that reached Typst's store: 1 drops what the last PDF did not use, 0 drops everything.
static FORGOTTEN: Mutex<Vec<usize>> = Mutex::new(Vec::new());

#[test]
fn old_layouts_are_forgotten_after_each_pdf_and_all_of_them_after_a_quiet_time() {
    let make = |text: &str| {
        let json = document(vec![text_paragraph(text)]).to_string();
        compile_on_big_stack(json, vec![], vec![]).unwrap_or_else(|e| panic!("{}", e.to_wire()))
    };
    let wait_for = |what: &str, done: &dyn Fn(&[usize]) -> bool| {
        let began = Instant::now();
        while !done(&FORGOTTEN.lock().unwrap()) {
            assert!(began.elapsed() < Duration::from_secs(60), "{what}: {:?}", FORGOTTEN.lock().unwrap());
            std::thread::sleep(Duration::from_millis(20));
        }
    };
    typst::comemo::internal::register_evictor(|age| FORGOTTEN.lock().unwrap().push(age));

    let first = make("One text.");
    make("Another text.");
    make("A third text.");
    wait_for("once after each PDF", &|ages| ages.iter().filter(|age| **age == 1).count() == 3);
    wait_for("everything in the end", &|ages| ages.last() == Some(&0));
    assert!(make("One text.") == first, "a PDF made after forgetting differs");
}

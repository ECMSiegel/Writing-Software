//! Helpers every template test uses (card TY-6): build a document, compile it with the real
//! template, and read the PDF back with poppler (`pdftotext`, `pdffonts`, `pdfimages`).
//! poppler is installed on this Mac with brew; the tools are looked up in `/usr/local/bin`,
//! `/opt/homebrew/bin`, then `PATH`.
#![allow(dead_code)]
use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};

use serde_json::{json, Value};

use super::{compile_pdf, EngineError, TEMPLATE};

/// One word as `pdftotext -bbox` reports it. `page` counts from 1; `y_min` grows downwards.
#[derive(Debug, Clone)]
pub struct Word {
    pub page: usize,
    pub x_min: f64,
    pub y_min: f64,
    pub x_max: f64,
    pub y_max: f64,
    pub text: String,
}

pub fn find_tool(name: &str) -> PathBuf {
    for dir in ["/usr/local/bin", "/opt/homebrew/bin"] {
        let path = PathBuf::from(dir).join(name);
        if path.exists() {
            return path;
        }
    }
    if let Some(paths) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&paths) {
            let path = dir.join(name);
            if path.exists() {
                return path;
            }
        }
    }
    panic!("{name} was not found: install poppler with brew (brew install poppler)");
}

/// Writes the PDF to a temp file, runs `tool` on it with `args` first, and returns stdout.
pub fn run_tool(tool: &str, args: &[&str], pdf: &[u8], output_dash: bool) -> String {
    static COUNTER: AtomicUsize = AtomicUsize::new(0);
    let path = std::env::temp_dir().join(format!(
        "typst-test-{}-{}.pdf",
        std::process::id(),
        COUNTER.fetch_add(1, Ordering::SeqCst)
    ));
    std::fs::write(&path, pdf).expect("write the PDF into the temp folder");
    let mut command = std::process::Command::new(find_tool(tool));
    command.args(args).arg(&path);
    if output_dash {
        command.arg("-");
    }
    let output = command.output().unwrap_or_else(|e| panic!("could not run {tool}: {e}"));
    let _ = std::fs::remove_file(&path);
    assert!(
        output.status.success(),
        "{tool} failed: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    String::from_utf8_lossy(&output.stdout).to_string()
}

/// The text of the PDF, in reading order, pages separated by form feeds.
pub fn pdf_text(pdf: &[u8]) -> String {
    run_tool("pdftotext", &[], pdf, true)
}

fn unescape(text: &str) -> String {
    text.replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&#x27;", "'")
        .replace("&amp;", "&")
}

fn attribute(tag: &str, name: &str) -> f64 {
    let key = format!("{name}=\"");
    let start = tag.find(&key).unwrap_or_else(|| panic!("no {name} in {tag}")) + key.len();
    let end = tag[start..].find('"').expect("closing quote") + start;
    tag[start..end].parse().unwrap_or_else(|_| panic!("{name} is not a number in {tag}"))
}

/// Every word with its box (`pdftotext -bbox`), in the order poppler reports them.
pub fn pdf_words(pdf: &[u8]) -> Vec<Word> {
    let html = run_tool("pdftotext", &["-bbox"], pdf, true);
    let mut words = Vec::new();
    let mut page = 0;
    for line in html.lines() {
        let line = line.trim();
        if line.starts_with("<page ") {
            page += 1;
        } else if line.starts_with("<word ") {
            let close = line.find('>').expect("end of the word tag");
            let tag = &line[..close];
            let text_end = line.rfind("</word>").expect("end of the word");
            words.push(Word {
                page,
                x_min: attribute(tag, "xMin"),
                y_min: attribute(tag, "yMin"),
                x_max: attribute(tag, "xMax"),
                y_max: attribute(tag, "yMax"),
                text: unescape(&line[close + 1..text_end]),
            });
        }
    }
    words
}

/// The `pdffonts` table of the PDF (one font per row).
pub fn pdf_fonts(pdf: &[u8]) -> String {
    run_tool("pdffonts", &[], pdf, false)
}

/// The number of pictures in the PDF (rows of `pdfimages -list`).
pub fn pdf_images(pdf: &[u8]) -> usize {
    run_tool("pdfimages", &["-list"], pdf, false).lines().skip(2).filter(|l| !l.trim().is_empty()).count()
}

/// Words grouped into lines: same page, `y_min` within 1 pt of the line's first word. Lines come
/// in page order, top to bottom; the words of a line in left-to-right order.
pub fn lines(words: &[Word]) -> Vec<Vec<Word>> {
    let mut sorted: Vec<Word> = words.to_vec();
    sorted.sort_by(|a, b| a.page.cmp(&b.page).then(a.y_min.partial_cmp(&b.y_min).unwrap()));
    let mut out: Vec<Vec<Word>> = Vec::new();
    for word in sorted {
        let same_line = match out.last() {
            Some(line) => line[0].page == word.page && (line[0].y_min - word.y_min).abs() < 1.0,
            None => false,
        };
        if same_line {
            out.last_mut().expect("a line").push(word);
        } else {
            out.push(vec![word]);
        }
    }
    for line in &mut out {
        line.sort_by(|a, b| a.x_min.partial_cmp(&b.x_min).unwrap());
    }
    out
}

/// A paragraph block with today's plain defaults (letter page, 12 pt, single spacing).
pub fn paragraph(runs: Value) -> Value {
    json!({
        "kind": "paragraph", "runs": runs, "lang": "en", "dir": "ltr",
        "indentLeft": 0, "indentRight": 0, "firstLine": 0, "spaceBefore": 0, "spaceAfter": 0, "lineSpacing": 1
    })
}

/// A paragraph of one plain run.
pub fn text_paragraph(text: &str) -> Value {
    paragraph(json!([{ "text": text }]))
}

/// Overrides fields of a block: `with(paragraph(..), json!({ "firstLine": 36 }))`.
pub fn with(mut block: Value, changes: Value) -> Value {
    for (key, value) in changes.as_object().expect("an object of changes") {
        block[key] = value.clone();
    }
    block
}

/// A whole document (letter paper, 1 inch margins, 12 pt Times New Roman, single spacing).
pub fn document(blocks: Vec<Value>) -> Value {
    json!({
        "version": 1,
        "meta": { "title": "Test document" },
        "settings": {
            "paper": { "width": 612, "height": 792 },
            "margins": { "top": 72, "right": 72, "bottom": 72, "left": 72 },
            "fontSize": 12, "lineSpacing": 1, "hyphenate": false,
            "font": { "body": "Times New Roman", "mono": "Courier New" },
            "numbers": { "show": false, "position": "bottom-center", "headerText": "", "footerText": "", "style": "n", "firstDifferent": false },
            "endnotes": false
        },
        "layout": { "id": "default", "titlePageFirst": false, "bibliographyTitle": "Bibliography" },
        "blocks": blocks, "notes": [], "bibliography": null
    })
}

/// Compiles `doc` with the real template.
pub fn compile(doc: &Value) -> Result<Vec<u8>, EngineError> {
    compile_pdf(TEMPLATE, &doc.to_string(), vec![], vec![])
}

/// Compiles `doc` with the real template and panics with the engine's message on failure.
pub fn compile_ok(doc: &Value) -> Vec<u8> {
    compile(doc).unwrap_or_else(|e| panic!("the template failed: {}", e.to_wire()))
}

/// Where a tool-readable copy of a PDF is kept for a person to open (the "Mac-only check").
pub fn keep_for_a_person(pdf: &[u8], name: &str) -> PathBuf {
    let path = std::env::temp_dir().join(name);
    std::fs::write(&path, pdf).expect("write the PDF into the temp folder");
    path
}

//! Table and picture tests (card TY-8): cell order, column widths, merged cells, a header row that
//! repeats on every page, a table inside a cell, a picture's size and place, and a caption that
//! stays with its picture. Measured from the PDF with poppler.
use base64::Engine as _;
use serde_json::{json, Value};

use super::tests_support::*;
use super::{compile_pdf, EngineError, TEMPLATE};

const TABLES: &str = include_str!("fixtures/tables.json");

/// A real 1x1 red PNG (the one `src/export/media-fixtures.ts` uses).
const RED_PNG: &str =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC";

fn red_png() -> Vec<u8> {
    base64::engine::general_purpose::STANDARD.decode(RED_PNG).expect("the PNG is valid base64")
}

fn close(a: f64, b: f64, tolerance: f64, what: &str) {
    assert!((a - b).abs() <= tolerance, "{what}: {a:.2} is not within {tolerance} of {b:.2}");
}

fn compile_with(template: &str, doc: &Value, images: Vec<Vec<u8>>) -> Result<Vec<u8>, EngineError> {
    compile_pdf(template, &doc.to_string(), images, vec![])
}

fn compile_images(doc: &Value, images: Vec<Vec<u8>>) -> Vec<u8> {
    compile_with(TEMPLATE, doc, images).unwrap_or_else(|e| panic!("the template failed: {}", e.to_wire()))
}

fn cell_of(blocks: Vec<Value>, header: bool, colspan: u32, rowspan: u32) -> Value {
    json!({ "header": header, "colspan": colspan, "rowspan": rowspan, "blocks": blocks })
}

fn cell(text: &str) -> Value {
    cell_of(vec![text_paragraph(text)], false, 1, 1)
}

fn table(columns: u32, header_rows: u32, rows: Vec<Vec<Value>>) -> Value {
    json!({ "kind": "table", "columns": columns, "headerRows": header_rows, "rows": rows })
}

fn picture(index: u32, width: f64, height: f64, keep_next: bool) -> Value {
    json!({ "kind": "image", "index": index, "format": "png", "width": width, "height": height, "keepNext": keep_next })
}

fn word<'a>(all: &'a [Word], text: &str) -> &'a Word {
    all.iter().find(|w| w.text == text).unwrap_or_else(|| panic!("no word {text} in {all:?}"))
}

/// `n` single-line paragraphs "L001", "L002", ...
fn singles(n: usize) -> Vec<Value> {
    (1..=n).map(|i| text_paragraph(&format!("L{i:03}"))).collect()
}

fn is_single(word: &str) -> bool {
    word.len() == 4 && word.starts_with('L') && word[1..].chars().all(|c| c.is_ascii_digit())
}

/// How many single-line paragraphs fill the first page (a probe compile).
fn page_fill() -> usize {
    let pdf = compile_images(&document(singles(120)), vec![]);
    let on_first = pdf_words(&pdf).iter().filter(|w| w.page == 1 && is_single(&w.text)).count();
    assert!((40..=70).contains(&on_first), "a letter page held {on_first} lines");
    on_first
}

/// The page of every picture in the PDF (`pdfimages -list`, first column).
fn image_pages(pdf: &[u8]) -> Vec<usize> {
    let listing = run_tool("pdfimages", &["-list"], pdf, false);
    listing
        .lines()
        .skip(2)
        .filter(|l| !l.trim().is_empty())
        .map(|l| l.split_whitespace().next().expect("a page column").parse().expect("a page number"))
        .collect()
}

/// The box (in points, from the top left of the page) that the red picture covers on `page`,
/// found by drawing the page at 288 dpi (four pixels to the point) and looking for red pixels.
fn red_box(pdf: &[u8], page: usize) -> (f64, f64, f64, f64) {
    let dpi = 288.0;
    let dir = std::env::temp_dir().join(format!("typst-render-{}-{}", std::process::id(), page));
    std::fs::create_dir_all(&dir).expect("a temp folder");
    let pdf_path = dir.join("in.pdf");
    std::fs::write(&pdf_path, pdf).expect("write the PDF");
    let status = std::process::Command::new(find_tool("pdftoppm"))
        .args(["-r", "288", "-f", &page.to_string(), "-l", &page.to_string(), "-singlefile"])
        .arg(&pdf_path)
        .arg(dir.join("out"))
        .status()
        .expect("run pdftoppm");
    assert!(status.success(), "pdftoppm failed");
    let ppm = std::fs::read(dir.join("out.ppm")).expect("the rendered page");
    let _ = std::fs::remove_dir_all(&dir);
    // "P6\n<width> <height>\n255\n" and then width * height RGB triples.
    let mut at = 0;
    let mut header: Vec<String> = Vec::new();
    while header.len() < 4 {
        while ppm[at].is_ascii_whitespace() {
            at += 1;
        }
        let start = at;
        while !ppm[at].is_ascii_whitespace() {
            at += 1;
        }
        header.push(String::from_utf8_lossy(&ppm[start..at]).to_string());
    }
    at += 1;
    assert_eq!(header[0], "P6");
    let (w, h): (usize, usize) = (header[1].parse().unwrap(), header[2].parse().unwrap());
    let pixels = &ppm[at..];
    let (mut x0, mut y0, mut x1, mut y1) = (usize::MAX, usize::MAX, 0, 0);
    for y in 0..h {
        for x in 0..w {
            let p = &pixels[(y * w + x) * 3..(y * w + x) * 3 + 3];
            if p[0] > 200 && p[1] < 100 && p[2] < 100 {
                x0 = x0.min(x);
                y0 = y0.min(y);
                x1 = x1.max(x + 1);
                y1 = y1.max(y + 1);
            }
        }
    }
    assert!(x1 > x0, "no red picture on page {page}");
    let pt = |px: usize| px as f64 * 72.0 / dpi;
    (pt(x0), pt(y0), pt(x1), pt(y1))
}

#[test]
fn table_cells_in_order() {
    let rows: Vec<Vec<Value>> = (0..3).map(|r| (0..3).map(|c| cell(&format!("c{r}{c}"))).collect()).collect();
    let all = pdf_words(&compile_images(&document(vec![table(3, 0, rows)]), vec![]));
    let found = lines(&all);
    assert_eq!(found.len(), 3, "three rows make three lines: {found:?}");
    for (r, line) in found.iter().enumerate() {
        let texts: Vec<&str> = line.iter().map(|w| w.text.as_str()).collect();
        assert_eq!(texts, vec![format!("c{r}0"), format!("c{r}1"), format!("c{r}2")], "row {r} reads left to right");
    }
    assert!(found[0][0].y_min < found[1][0].y_min && found[1][0].y_min < found[2][0].y_min, "rows run down the page");
}

#[test]
fn column_widths() {
    // Equal columns when the data has no widths: three columns of 156 pt in the 468 pt text width.
    let rows = vec![vec![cell("a"), cell("b"), cell("c")]];
    let all = pdf_words(&compile_images(&document(vec![table(3, 0, rows)]), vec![]));
    close(word(&all, "b").x_min - word(&all, "a").x_min, 156.0, 1.0, "equal columns, first to second");
    close(word(&all, "c").x_min - word(&all, "b").x_min, 156.0, 1.0, "equal columns, second to third");
    // The model's widths are shares of the text width, as in today's exporter (which scales them
    // to fill the line): 100 and 200 make 156 pt and 312 pt, not 100 pt and 200 pt.
    let mut shared = table(2, 0, vec![vec![cell("left"), cell("right")]]);
    shared["colWidths"] = json!([100, 200]);
    let all = pdf_words(&compile_images(&document(vec![shared]), vec![]));
    let first = word(&all, "left").x_min;
    let second = word(&all, "right").x_min;
    println!("colWidths [100, 200]: column starts {:.2} apart", second - first);
    close(second - first, 156.0, 1.0, "colWidths [100, 200], first to second column start");
    // Widths already adding up to the text width keep their size in points.
    let mut exact = table(2, 0, vec![vec![cell("left"), cell("right")]]);
    exact["colWidths"] = json!([100, 368]);
    let all = pdf_words(&compile_images(&document(vec![exact]), vec![]));
    close(word(&all, "right").x_min - word(&all, "left").x_min, 100.0, 1.0, "colWidths [100, 368]");
}

#[test]
fn merged_cells() {
    // Row 0: A (two wide) and B. Row 1: C (two tall) and D, E. Row 2: F and G sit under D and E.
    let rows = vec![
        vec![cell_of(vec![text_paragraph("AAAA")], false, 2, 1), cell("BBBB")],
        vec![cell_of(vec![text_paragraph("CCCC")], false, 1, 2), cell("DDDD"), cell("EEEE")],
        vec![cell("FFFF"), cell("GGGG")],
    ];
    let all = pdf_words(&compile_images(&document(vec![table(3, 0, rows)]), vec![]));
    for text in ["AAAA", "BBBB", "CCCC", "DDDD", "EEEE", "FFFF", "GGGG"] {
        word(&all, text);
    }
    close(word(&all, "BBBB").x_min, word(&all, "EEEE").x_min, 0.5, "B sits over E");
    close(word(&all, "EEEE").x_min, word(&all, "GGGG").x_min, 0.5, "E sits over G");
    close(word(&all, "DDDD").x_min, word(&all, "FFFF").x_min, 0.5, "D sits over F");
    close(word(&all, "AAAA").x_min, word(&all, "CCCC").x_min, 0.5, "A and C start in the first column");
    assert!(word(&all, "DDDD").x_min > word(&all, "CCCC").x_min + 100.0, "D is a column to the right of C");
    assert!(word(&all, "FFFF").y_min > word(&all, "DDDD").y_min + 10.0, "F is a row below D");
    // The cell that is two tall holds both rows: nothing sits under C but F's row is not shifted.
    close(word(&all, "CCCC").y_min, word(&all, "DDDD").y_min, 1.0, "C and D start on one row");
}

fn long_table(header_rows: u32, header_is_bold: bool) -> Value {
    let mut rows = vec![vec![
        cell_of(vec![text_paragraph("HEADA")], header_is_bold, 1, 1),
        cell_of(vec![text_paragraph("HEADB")], header_is_bold, 1, 1),
    ]];
    for i in 1..=60 {
        rows.push(vec![cell(&format!("R{i:03}")), cell(&format!("S{i:03}"))]);
    }
    table(2, header_rows, rows)
}

#[test]
fn header_row_repeats() {
    let pdf = compile_images(&document(vec![long_table(1, true)]), vec![]);
    let all = pdf_words(&pdf);
    let mut pages: Vec<usize> = all.iter().filter(|w| w.text.starts_with('R')).map(|w| w.page).collect();
    pages.dedup();
    assert!(pages.len() >= 2, "the table fits on {} page(s); the test needs two", pages.len());
    for page in &pages {
        for head in ["HEADA", "HEADB"] {
            let count = all.iter().filter(|w| w.page == *page && w.text == head).count();
            assert_eq!(count, 1, "{head} appears {count} times on page {page}");
        }
    }
    // Bold header cells.
    assert!(pdf_fonts(&pdf).contains("Bold"), "the header cells are not bold:\n{}", pdf_fonts(&pdf));
    // No header row: nothing repeats, and nothing is bold.
    let plain = compile_images(&document(vec![long_table(0, false)]), vec![]);
    let all = pdf_words(&plain);
    assert_eq!(all.iter().filter(|w| w.text == "HEADA").count(), 1, "headerRows 0 repeats nothing");
    assert!(!pdf_fonts(&plain).contains("Bold"), "a body cell is bold:\n{}", pdf_fonts(&plain));
}

/// A one-cell table whose cell holds 1,500 distinct words (three pages and more). Returns what went
/// wrong: a word missing or doubled, or a word drawn below the bottom margin (720 pt on letter paper
/// with 1 inch margins), where a reader never sees it.
fn tall_row_problem(template: &str) -> Option<String> {
    let words: Vec<String> = (1..=1500).map(|i| format!("W{i:04}")).collect();
    let doc = document(vec![table(1, 0, vec![vec![cell(&words.join(" "))]])]);
    let pdf = compile_with(template, &doc, vec![]).unwrap_or_else(|e| panic!("{}", e.to_wire()));
    let all = pdf_words(&pdf);
    let pages = all.iter().map(|w| w.page).max().unwrap_or(0);
    let lowest = all.iter().map(|w| w.y_max).fold(0.0, f64::max);
    println!("1,500 words in one cell: {} words read back over {pages} page(s), lowest word bottom {lowest:.2} pt", all.len());
    for text in &words {
        let count = all.iter().filter(|w| &w.text == text).count();
        if count != 1 {
            return Some(format!("{text} appears {count} times"));
        }
    }
    if let Some(w) = all.iter().find(|w| w.y_max > 720.5) {
        return Some(format!("{} on page {} ends at {:.2} pt, below the bottom margin (720 pt)", w.text, w.page, w.y_max));
    }
    None
}

#[test]
fn a_row_taller_than_a_page_loses_no_words() {
    if let Some(problem) = tall_row_problem(TEMPLATE) {
        panic!("{problem}");
    }
}

#[test]
fn the_tall_row_check_notices_a_row_that_may_not_split() {
    // On a copy of the template whose cells may not split across a page, the same check must find
    // words lost below the page foot.
    let unsplit = TEMPLATE.replace("rowspan: c.rowspan,", "rowspan: c.rowspan,\n    breakable: false,");
    assert_ne!(unsplit, TEMPLATE, "the template has no `rowspan: c.rowspan,` to add to");
    let problem = tall_row_problem(&unsplit);
    println!("tall-row check on an unbreakable copy: {problem:?}");
    assert!(problem.is_some(), "no lost words found even with unbreakable rows");
}

#[test]
fn table_in_a_cell() {
    let inner = table(2, 0, vec![vec![cell("n00"), cell("n01")], vec![cell("n10"), cell("n11")]]);
    let outer = table(
        1,
        0,
        vec![vec![cell_of(vec![text_paragraph("OUTERTEXT"), inner], false, 1, 1)], vec![cell("below")]],
    );
    let all = pdf_words(&compile_images(&document(vec![outer]), vec![]));
    for text in ["OUTERTEXT", "n00", "n01", "n10", "n11", "below"] {
        word(&all, text);
    }
    assert!(word(&all, "n00").x_min > word(&all, "OUTERTEXT").x_min, "the inner table sits inside the outer cell");
    assert!(word(&all, "n01").x_min > word(&all, "n00").x_min + 50.0, "the inner table has two columns");
    assert!(word(&all, "n10").y_min > word(&all, "n00").y_min, "the inner rows run down");
    assert!(word(&all, "below").y_min > word(&all, "n11").y_min, "the next outer row is below the inner table");
}

#[test]
fn a_heading_taller_than_a_page_in_a_cell_runs_on() {
    // 40 words, one to a line at 20 pt in a quarter of the text's width: more than a page. None may fall off the page.
    let words: Vec<String> = (0..40).map(|i| format!("LONGWORD{i:02}")).collect();
    let runs = json!([{ "text": words.join(" "), "size": 20 }]);
    let head = with(paragraph(runs), json!({ "kind": "heading", "level": 1, "outlined": false }));
    let row = vec![cell_of(vec![head], false, 1, 1), cell("B"), cell("C"), cell("D")];
    let all = pdf_words(&compile_images(&document(vec![text_paragraph("Before"), table(4, 0, vec![row])]), vec![]));
    let missing: Vec<&String> = words.iter().filter(|w| !all.iter().any(|x| &x.text == *w && x.y_max < 725.0)).collect();
    assert!(missing.is_empty(), "off the page: {missing:?}");
}

#[test]
fn cell_content() {
    let list_item = with(text_paragraph("ITEM"), json!({ "marker": "• ", "indentLeft": 18 }));
    let bold = paragraph(json!([{ "text": "HEADIN", "bold": true }]));
    let head = with(bold, json!({ "kind": "heading", "level": 2, "outlined": false }));
    let blocks = vec![head, list_item, text_paragraph("PARAONE"), text_paragraph("PARATWO")];
    let pdf = compile_images(&document(vec![table(1, 0, vec![vec![cell_of(blocks, false, 1, 1)]])]), vec![]);
    let all = pdf_words(&pdf);
    let (h, bullet, item, one, two) = (
        word(&all, "HEADIN"),
        word(&all, "•"),
        word(&all, "ITEM"),
        word(&all, "PARAONE"),
        word(&all, "PARATWO"),
    );
    assert!(h.y_min < bullet.y_min && bullet.y_min < one.y_min && one.y_min < two.y_min, "cell blocks keep their order");
    close(bullet.x_min, 72.0 + 4.0 + 18.0, 0.5, "the list marker sits at the item's indent inside the cell");
    assert!(item.x_min > bullet.x_max && (item.y_min - bullet.y_min).abs() < 1.0, "the item follows its marker");
    close(one.x_min, 72.0 + 4.0, 0.5, "a paragraph starts at the cell's padding");
    close(h.x_min, 72.0 + 4.0, 0.5, "the heading starts at the cell's padding");
    assert!(pdf_fonts(&pdf).contains("Bold"), "the heading in the cell is not bold");
}

#[test]
fn image_is_drawn() {
    let doc = document(vec![picture(0, 100.0, 50.0, false)]);
    let pdf = compile_images(&doc, vec![red_png()]);
    assert_eq!(pdf_images(&pdf), 1, "the picture is in the PDF");
    // Two pictures: the second byte list entry is /img/1.
    let two = document(vec![picture(0, 40.0, 20.0, false), picture(1, 40.0, 20.0, false)]);
    let pdf = compile_images(&two, vec![red_png(), red_png()]);
    assert_eq!(pdf_images(&pdf), 2, "two pictures are in the PDF");
}

#[test]
fn image_size_and_centre() {
    let doc = document(vec![text_paragraph("TOP"), picture(0, 100.0, 50.0, false)]);
    let pdf = compile_images(&doc, vec![red_png()]);
    let (x0, y0, x1, y1) = red_box(&pdf, 1);
    println!("the picture covers x {x0:.2} to {x1:.2}, y {y0:.2} to {y1:.2}");
    close(x1 - x0, 100.0, 0.5, "picture width");
    close(y1 - y0, 50.0, 0.5, "picture height");
    close(x0 - 72.0, 540.0 - x1, 0.75, "the picture is centred between the margins");
    // One line of text (12 pt), then 6 pt of room above the picture.
    close(y0, 72.0 + 12.0 + 6.0, 0.75, "the picture sits 6 pt below the line above it");
}

/// `n` lines, a picture (marked keep with next), then a caption. Returns the problem, or None.
fn caption_problem(template: &str, n: usize) -> Option<(String, bool)> {
    let mut blocks = singles(n);
    blocks.push(picture(0, 100.0, 100.0, true));
    blocks.push(with(text_paragraph("CAPTION under the picture"), json!({ "align": "center" })));
    let pdf = compile_with(template, &document(blocks), vec![red_png()]).unwrap_or_else(|e| panic!("{}", e.to_wire()));
    let image_page = image_pages(&pdf)[0];
    let all = pdf_words(&pdf);
    let caption_page = word(&all, "CAPTION").page;
    if image_page == caption_page {
        None
    } else {
        Some((format!("with {n} lines before it the picture is on page {image_page} and its caption on page {caption_page}"), image_page == 2))
    }
}

/// Runs the sweep over the end of page one and page two. Returns the first problem, and whether the
/// picture was ever pushed to the next page.
fn sweep_captions(template: &str, fill: usize) -> (Option<String>, bool) {
    let mut moved = false;
    for base in [fill, 2 * fill] {
        for n in base.saturating_sub(14)..=base + 2 {
            if let Some((problem, _)) = caption_problem(template, n) {
                return (Some(problem), moved);
            }
            let mut blocks = singles(n);
            blocks.push(picture(0, 100.0, 100.0, true));
            let pdf = compile_with(template, &document(blocks), vec![red_png()]).unwrap();
            let last_line_page = pdf_words(&pdf).iter().filter(|w| is_single(&w.text)).map(|w| w.page).max().unwrap_or(1);
            if image_pages(&pdf)[0] > last_line_page {
                moved = true;
            }
        }
    }
    (None, moved)
}

#[test]
fn caption_stays_with_image() {
    let (problem, moved) = sweep_captions(TEMPLATE, page_fill());
    if let Some(problem) = problem {
        panic!("{problem}");
    }
    assert!(moved, "the sweep never reached a page end where the picture had to move");
}

#[test]
fn the_caption_sweep_notices_a_picture_that_is_not_sticky() {
    // On a copy of the template with `sticky` off for pictures, the same sweep must find a caption
    // left alone on the next page.
    let loose = TEMPLATE.replace("sticky: b.keepNext,", "sticky: false,");
    assert_ne!(loose, TEMPLATE, "the template has no `sticky: b.keepNext,` to switch off");
    let (problem, _) = sweep_captions(&loose, page_fill());
    println!("sweep on a non-sticky copy: {problem:?}");
    assert!(problem.is_some(), "no stranded caption found even without sticky");
}

#[test]
fn a_missing_image_index_is_a_compile_error() {
    let doc = document(vec![picture(3, 10.0, 10.0, false)]);
    let error = compile_with(TEMPLATE, &doc, vec![red_png()]).expect_err("picture 3 does not exist");
    assert_eq!(error.code, "compile", "{}", error.to_wire());
}

#[test]
fn the_format_comes_from_the_data() {
    // PNG bytes called a JPEG are refused: the format field is what the engine goes by. (No small
    // decodable JPEG is kept in the repository, so a JPEG picture itself is not drawn here.)
    let mut block = picture(0, 10.0, 10.0, false);
    block["format"] = json!("jpeg");
    let error = compile_with(TEMPLATE, &document(vec![block]), vec![red_png()]).expect_err("not a JPEG");
    assert_eq!(error.code, "compile", "{}", error.to_wire());
}

#[test]
fn the_tables_fixture_compiles_and_is_kept_for_a_person() {
    let pdf = compile_images(&serde_json::from_str(TABLES).expect("the fixture is JSON"), vec![red_png()]);
    let text = pdf_text(&pdf);
    for needle in ["Quarter", "Merged across", "Nested inside", "A caption under the picture", "Row 30"] {
        assert!(text.contains(needle), "{needle:?} is missing from {text:?}");
    }
    assert_eq!(pdf_images(&pdf), 1);
    println!("tables.json as a PDF, to open in Preview: {}", keep_for_a_person(&pdf, "typst-tables-fixture.pdf").display());
}

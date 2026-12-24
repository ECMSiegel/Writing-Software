//! Card X4: the Typst PDF of the three parity projects shows what `parityFacts` says (P1 to P9), and the
//! command's answer says how many pages stand before the body. The fixtures are written by
//! `src/export/typst/golden.test.ts`, facts included. The PDFs are read with poppler: `pdftohtml -xml` for
//! each run's place, size, bold and italic, `pdftocairo -svg` for underlines.
use serde_json::{json, Value};

use super::compile_answer;
use super::tests_support::*;
use super::TEMPLATE;

const BLANK: &str = include_str!("fixtures/parity-blank.json");
const SCREENPLAY: &str = include_str!("fixtures/parity-screenplay.json");
const CHICAGO: &str = include_str!("fixtures/parity-chicago.json");

/// What `pdftohtml` takes for Times New Roman's ascent: a run's baseline is this far below its top, in sizes.
const ASCENT: f64 = 0.687;

/// A run of one face on one line, as `pdftohtml` reports it, in points.
#[derive(Debug, Clone)]
struct Run {
    page: usize,
    x: f64,
    top: f64,
    width: f64,
    size: f64,
    bold: bool,
    italic: bool,
    text: String,
}

impl Run {
    fn baseline(&self) -> f64 {
        self.top + ASCENT * self.size
    }
}

fn runs(pdf: &[u8]) -> Vec<Run> {
    let xml = run_tool("pdftohtml", &["-xml", "-i", "-stdout"], pdf, false);
    let attr = |tag: &str, name: &str| -> String {
        let key = format!(" {name}=\"");
        let from = tag.find(&key).unwrap_or_else(|| panic!("no {name} in {tag}")) + key.len();
        tag[from..from + tag[from..].find('"').expect("a quote")].to_string()
    };
    // pdftohtml draws at 1.5 times the size.
    let points = |tag: &str, name: &str| attr(tag, name).parse::<f64>().expect("a number") / 1.5;
    let mut sizes = std::collections::HashMap::new();
    let mut found = Vec::new();
    let mut page = 0;
    for line in xml.lines().map(str::trim) {
        if line.starts_with("<page ") {
            page += 1;
        } else if line.starts_with("<fontspec ") {
            sizes.insert(attr(line, "id"), points(line, "size"));
        } else if line.starts_with("<text ") {
            let close = line.find('>').expect("end of the text tag");
            let (tag, body) = (&line[..close], &line[close + 1..line.rfind("</text>").expect("end of the text")]);
            let mut text = String::new();
            let mut in_tag = false;
            for c in body.chars() {
                match c {
                    '<' => in_tag = true,
                    '>' => in_tag = false,
                    c if !in_tag => text.push(c),
                    _ => {}
                }
            }
            found.push(Run {
                page,
                x: points(tag, "left"),
                top: points(tag, "top"),
                width: points(tag, "width"),
                size: sizes[&attr(tag, "font")],
                bold: body.contains("<b>"),
                italic: body.contains("<i>"),
                text: text.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&amp;", "&"),
            });
        }
    }
    found
}

/// The runs of the text area (not the margins) as lines, by their baselines, top to bottom.
fn text_lines(all: &[Run]) -> Vec<Vec<Run>> {
    let mut body: Vec<Run> = all.iter().filter(|r| r.top > 70.0 && r.top < 715.0).cloned().collect();
    body.sort_by(|a, b| a.page.cmp(&b.page).then(a.baseline().total_cmp(&b.baseline())));
    let mut out: Vec<Vec<Run>> = Vec::new();
    for run in body {
        match out.last_mut() {
            // Raised and lowered runs sit a few points off their line.
            Some(line) if line[0].page == run.page && line.iter().any(|r| (r.baseline() - run.baseline()).abs() < 4.5) => line.push(run),
            _ => out.push(vec![run]),
        }
    }
    for line in &mut out {
        line.sort_by(|a, b| a.x.total_cmp(&b.x));
    }
    out
}

fn line_text(line: &[Run]) -> String {
    line.iter().map(|r| r.text.as_str()).collect::<String>().trim().to_string()
}

/// Whether page `page` has a horizontal stroke under `run`, its whole width.
fn underlined(pdf: &[u8], run: &Run) -> bool {
    let page = run.page.to_string();
    let svg = run_tool("pdftocairo", &["-svg", "-f", &page, "-l", &page], pdf, true);
    svg.lines().filter(|l| l.contains("<path fill=\"none\"")).any(|l| {
        let after = |key: &str| l.split(key).nth(1).unwrap_or("").to_string();
        let numbers = |s: String| s.split(['"', ')']).next().unwrap_or("").split([' ', ',']).filter_map(|n| n.parse::<f64>().ok()).collect::<Vec<_>>();
        let (path, at) = (numbers(after(" d=\"")), numbers(after("transform=\"matrix(")));
        // "M 0 y L width y", moved by the matrix's last two numbers.
        path.len() == 4
            && at.len() == 6
            && (at[4] - run.x).abs() < 1.5
            && (path[2] - run.width).abs() < 2.0
            && (at[5] - run.baseline()).abs() < 4.0
    })
}

/// What the PDF of `doc` does not show as its `facts` say. The PDF is kept as `name` for a person to open.
fn problems(doc: &Value, name: &str) -> Vec<String> {
    let facts = &doc["facts"];
    let pdf = compile_ok(doc);
    keep_for_a_person(&pdf, name);
    let all = runs(&pdf);
    let lines = text_lines(&all);
    let pages = pdf_text(&pdf).matches('\u{c}').count();
    let body_size = doc["settings"]["fontSize"].as_f64().unwrap();
    let spacing = doc["settings"]["lineSpacing"].as_f64().unwrap();
    let title_first = doc["layout"]["titlePageFirst"] == true;
    let mut wrong = Vec::new();
    macro_rules! check {
        ($ok:expr, $($say:tt)*) => {
            if !$ok {
                wrong.push(format!($($say)*));
            }
        };
    }
    // P1, P2
    for name in facts["sidebar"].as_array().unwrap() {
        let name = name.as_str().unwrap();
        check!(!pdf_text(&pdf).contains(name), "P1 the section name {name:?} is printed");
    }
    let title = facts["title"].as_str().unwrap();
    let titled: Vec<&Vec<Run>> = lines.iter().filter(|l| line_text(l).contains(title)).collect();
    if facts["titleLine"] == true {
        check!(titled.len() == 1 && line_text(&lines[0]) == title, "P2 the project name is not the first line, once: {}", titled.len());
    } else {
        check!(titled.is_empty(), "P2 the project name is printed");
    }
    for page in 1..=pages {
        check!(lines.iter().any(|l| l[0].page == page), "page {page} of {pages} is blank");
    }
    // P3, P9: the contents page's lines below its title, up to the leader dots.
    let Some(contents) = lines.iter().position(|l| line_text(l) == "Contents") else {
        wrong.push("P3 no contents page".into());
        return wrong;
    };
    let contents_page = lines[contents][0].page;
    let entries: Vec<&Vec<Run>> = lines[contents + 1..].iter().take_while(|l| l[0].page == contents_page).collect();
    let listed: Vec<(u64, String)> = entries
        .iter()
        .map(|l| {
            let level = if (l[0].x - 72.0).abs() < 1.0 { 1 } else if (l[0].x - 108.0).abs() < 1.0 { 2 } else { 0 };
            (level, line_text(l).split(" ..").next().unwrap_or("").trim().to_string())
        })
        .collect();
    let wanted: Vec<(u64, String)> =
        facts["contents"].as_array().unwrap().iter().map(|e| (e["level"].as_u64().unwrap(), e["text"].as_str().unwrap().to_string())).collect();
    check!(listed == wanted, "P3 the contents lists {listed:?}, wanted {wanted:?}");
    check!(
        entries.iter().flat_map(|l| l.iter()).all(|r| (r.size - body_size).abs() < 0.5 && !r.bold && !r.italic),
        "P3 a contents entry is not plain body text"
    );
    // P5, P6, P7: the headings, on their own pages after the contents.
    for heading in facts["headings"].as_array().unwrap() {
        let words = heading["text"].as_str().unwrap();
        let Some(at) = lines.iter().position(|l| l[0].page > contents_page && line_text(l) == words) else {
            wrong.push(format!("P5 no heading {words:?} after the contents"));
            continue;
        };
        let line = &lines[at];
        let size = heading["sizePt"].as_f64().unwrap_or(body_size);
        for run in line {
            // The one bold word the writer marked, inside a heading that is not bold.
            let bold = heading["bold"] == true || run.text == "A";
            check!((run.size - size).abs() < 0.5, "P5 {words:?} is drawn at {} pt, wanted {size}", run.size);
            check!(run.bold == bold, "P5 {:?} of {words:?}: bold is {}, wanted {bold}", run.text, run.bold);
            check!(run.italic == heading["italic"].as_bool().unwrap(), "P6 {words:?}: italic is {}", run.italic);
            check!(underlined(&pdf, run) == heading["underline"].as_bool().unwrap(), "P6 {words:?}: underline is wrong");
        }
        check!(words != "Part A" || line.iter().any(|r| r.text == "A") || heading["bold"] == true, "P5 the bold A is not its own run");
        // 9 pt above, between the line before's foot (0.2 em, its leading and half of what its letters add to that)
        // and this line's own half and 0.8 em.
        if at > 0 && lines[at - 1][0].page == line[0].page {
            let before = lines[at - 1].iter().max_by(|a, b| a.size.total_cmp(&b.size)).unwrap();
            let gap = line[0].baseline() - before.baseline();
            let half = |letters: f64| (spacing - 1.0) * (letters - body_size) / 2.0;
            let want = 0.2 * before.size + half(before.size) + (spacing - 1.0) * body_size + 9.0 + half(size) + 0.8 * size;
            check!((gap - want).abs() < 1.5, "P7 {words:?} is {gap:.1} pt under the line before, wanted {want:.1}");
        }
    }
    // P4: the two small letters of the water line, lowered and then raised.
    let water = lines.iter().find(|l| line_text(l).starts_with("Water is H")).cloned().unwrap_or_default();
    let base = water.first().map_or(0.0, Run::baseline);
    let small: Vec<&Run> = water.iter().filter(|r| r.size < body_size - 1.0).collect();
    let raised = facts["raised"].as_array().unwrap();
    check!(small.len() == raised.len(), "P4 {} small runs in the water line, wanted {}", small.len(), raised.len());
    for (run, want) in small.iter().zip(raised) {
        let drop = run.baseline() - base;
        let ok = if want["script"] == "sub" { drop > 0.8 } else { drop < -1.5 };
        check!(ok && run.text == want["text"].as_str().unwrap(), "P4 {:?} is {drop:.1} pt below the line, wanted {want}", run.text);
    }
    // P8: the header words alone at the top left, the number on its own at the foot.
    let band = facts["headerBand"]["text"].as_str().unwrap();
    for page in 1..=pages {
        let top: Vec<&Run> = all.iter().filter(|r| r.page == page && r.top <= 70.0).collect();
        let foot: Vec<&Run> = all.iter().filter(|r| r.page == page && r.top >= 715.0).collect();
        if page == 1 && title_first {
            check!(top.is_empty() && foot.is_empty(), "P8 the title page carries a label");
            continue;
        }
        check!(
            top.len() == 1 && top[0].text.trim() == band && (top[0].x - 72.0).abs() < 1.0,
            "P8 page {page}: the top margin says {:?}",
            top.iter().map(|r| r.text.as_str()).collect::<Vec<_>>()
        );
        check!(
            foot.len() == 1 && foot[0].text.trim().chars().all(|c| c.is_ascii_digit()) && (foot[0].x + foot[0].width - 540.0).abs() < 1.5,
            "P8 page {page}: the bottom margin says {:?}",
            foot.iter().map(|r| r.text.as_str()).collect::<Vec<_>>()
        );
    }
    wrong
}

fn fixture(json: &str) -> Value {
    serde_json::from_str(json).expect("a fixture")
}

#[test]
fn the_blank_project_prints_as_the_facts_say() {
    assert_eq!(problems(&fixture(BLANK), "x4-blank.pdf"), Vec::<String>::new());
}

#[test]
fn the_screenplay_project_prints_as_the_facts_say() {
    assert_eq!(problems(&fixture(SCREENPLAY), "x4-screenplay.pdf"), Vec::<String>::new());
}

#[test]
fn the_chicago_project_prints_as_the_facts_say() {
    assert_eq!(problems(&fixture(CHICAGO), "x4-chicago.pdf"), Vec::<String>::new());
}

/// The model already leaves the names out, so these two checks are shown failing on a doctored file.
#[test]
fn the_name_checks_notice_a_printed_name() {
    let mut doc = fixture(BLANK);
    for words in ["Zebra notes", "Parity Project"] {
        doc["blocks"].as_array_mut().unwrap().push(text_paragraph(words));
    }
    let wrong = problems(&doc, "x4-doctored.pdf");
    assert!(wrong.iter().any(|w| w.starts_with("P1")) && wrong.iter().any(|w| w.starts_with("P2")), "{wrong:?}");
}

/// The front-page count of the command's answer, and the label at the foot of each page.
fn front_and_labels(blocks: Vec<Value>) -> (u32, Vec<String>) {
    let mut doc = document(blocks);
    doc["settings"]["numbers"]["show"] = json!(true);
    let answer = compile_answer(TEMPLATE, &doc.to_string(), vec![], vec![]).unwrap_or_else(|e| panic!("{}", e.to_wire()));
    let (front, pdf) = answer.split_at(4);
    assert!(pdf.starts_with(b"%PDF-"), "the PDF follows the four bytes");
    keep_for_a_person(pdf, "x4-body-break.pdf");
    let words = pdf_words(pdf);
    let pages = pdf_text(pdf).matches('\u{c}').count();
    let label = |page| words.iter().filter(|w| w.page == page && w.y_min >= 719.5).map(|w| w.text.as_str()).collect::<Vec<_>>().join(" ");
    (u32::from_be_bytes(front.try_into().unwrap()), (1..=pages).map(label).collect())
}

#[test]
fn the_answer_counts_the_front_pages() {
    let (p, br, start) = (text_paragraph("Text"), json!({ "kind": "pageBreak" }), json!({ "kind": "bodyStart" }));
    let two = front_and_labels(vec![p.clone(), br.clone(), p.clone(), start.clone(), p.clone()]);
    assert_eq!(two, (2, vec!["i".to_string(), "ii".into(), "1".into()]));
    // No front matter: none, and the pages are numbered from 1.
    let none = front_and_labels(vec![p.clone(), br, p]);
    assert_eq!(none, (0, vec!["1".to_string(), "2".into()]));
}

#[test]
fn a_body_that_opens_with_a_page_break_leaves_no_blank_page() {
    let (p, br, start) = (text_paragraph("Text"), json!({ "kind": "pageBreak" }), json!({ "kind": "bodyStart" }));
    let labels: Vec<String> = vec!["i".into(), "ii".into(), "1".into()];
    // The front matter ends with its own page, then without one, then after a contents block.
    let with_break = front_and_labels(vec![p.clone(), br.clone(), p.clone(), start.clone(), br.clone(), p.clone()]);
    assert_eq!(with_break, (2, labels.clone()));
    let head = with(text_paragraph("Head"), json!({ "kind": "heading", "level": 1, "outlined": true, "plain": "Head" }));
    let after_contents = front_and_labels(vec![p.clone(), br.clone(), json!({ "kind": "contents" }), start.clone(), br.clone(), head]);
    assert_eq!(after_contents, (2, labels));
    let plain = front_and_labels(vec![p.clone(), start, br, p]);
    assert_eq!(plain, (1, vec!["i".to_string(), "1".into()]));
}

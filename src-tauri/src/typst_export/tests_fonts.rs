//! Font tests (card TY-4). The Mac's own font files are read; nothing is bundled.
use super::fonts::{assemble, base, count_accepted, embeddable, fs_type};
use super::tests_support::{document, pdf_fonts, text_paragraph};
use super::{compile_pdf, TEMPLATE};

const SUPPLEMENTAL: &str = "/System/Library/Fonts/Supplemental";
const TIMES: &str = "/System/Library/Fonts/Supplemental/Times New Roman.ttf";

/// A minimal sfnt: a 12-byte header, one 16-byte record tagged `OS/2`, and a 64-byte table
/// whose bytes 8 and 9 hold `fsType`. `start` is where the sfnt begins in the final file.
fn sfnt(fs_type: u16, start: u32) -> Vec<u8> {
    let mut out = Vec::new();
    out.extend_from_slice(&[0, 1, 0, 0]); // sfnt version 1.0
    out.extend_from_slice(&1u16.to_be_bytes()); // one table
    out.extend_from_slice(&[0, 16, 0, 0, 0, 0]); // searchRange, entrySelector, rangeShift
    out.extend_from_slice(b"OS/2");
    out.extend_from_slice(&0u32.to_be_bytes()); // checksum
    out.extend_from_slice(&(start + 28).to_be_bytes()); // offset from the start of the FILE
    out.extend_from_slice(&64u32.to_be_bytes());
    let mut table = vec![0u8; 64];
    table[8..10].copy_from_slice(&fs_type.to_be_bytes());
    out.extend_from_slice(&table);
    out
}

/// A `ttcf` file holding two faces: face 0 with `first`, face 1 with `second`.
fn collection(first: u16, second: u16) -> Vec<u8> {
    let header_len = 12 + 8; // "ttcf", version, numFonts, two offsets
    let one_len = 28 + 64;
    let mut out = Vec::new();
    out.extend_from_slice(b"ttcf");
    out.extend_from_slice(&[0, 1, 0, 0]);
    out.extend_from_slice(&2u32.to_be_bytes());
    out.extend_from_slice(&(header_len as u32).to_be_bytes());
    out.extend_from_slice(&((header_len + one_len) as u32).to_be_bytes());
    out.extend_from_slice(&sfnt(first, header_len as u32));
    out.extend_from_slice(&sfnt(second, (header_len + one_len) as u32));
    out
}

#[test]
fn restricted_flag_is_read() {
    for (bits, ok) in [(0x0002u16, false), (0x0000, true), (0x0004, true), (0x0008, true)] {
        let data = sfnt(bits, 0);
        assert_eq!(fs_type(&data, 0), Some(bits), "fsType {bits:#06x}");
        assert_eq!(embeddable(&data, 0), ok, "fsType {bits:#06x}");
    }
    // 0x0102 has the restricted bit among others; 0x0100 does not have it.
    assert!(!embeddable(&sfnt(0x0102, 0), 0));
    assert!(embeddable(&sfnt(0x0100, 0), 0));
    // A collection is read by face index.
    let ttc = collection(0x0000, 0x0002);
    assert_eq!(fs_type(&ttc, 0), Some(0));
    assert_eq!(fs_type(&ttc, 1), Some(2));
    assert!(embeddable(&ttc, 0));
    assert!(!embeddable(&ttc, 1));
    assert_eq!(fs_type(&ttc, 2), None, "there is no third face");
    // Too short, or not a font: unknown, and unknown counts as embeddable.
    for short in [&b""[..], &b"\0\x01\0\0"[..], &sfnt(2, 0)[..20]] {
        assert_eq!(fs_type(short, 0), None);
        assert!(embeddable(short, 0));
    }
}

#[test]
fn fixed_list_loads() {
    let b = base();
    assert!(
        std::path::Path::new(TIMES).exists(),
        "the Mac is missing {TIMES}: the engine cannot work here"
    );
    println!(
        "fixed list: {} faces, {} bytes held, first load {:?} (debug profile); missing: {:?}",
        b.fonts.len(),
        b.bytes_held,
        b.load_time,
        b.missing
    );
    let rss = std::process::Command::new("ps")
        .args(["-o", "rss=", "-p", &std::process::id().to_string()])
        .output()
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_default();
    println!("process resident memory after the load (all tests so far): {rss} KB");
    assert!(!b.fonts.is_empty(), "no fixed face loaded; missing: {:?}", b.missing);
    assert_eq!(b.fonts[0].info().family, "Times New Roman");
    // Families appear in the D6a order, each family's faces together.
    let mut families: Vec<&str> = Vec::new();
    for f in &b.fonts {
        let name = f.info().family.as_str();
        if families.last() != Some(&name) {
            families.push(name);
        }
    }
    let wanted = ["Times New Roman", "Arial", "Courier New"];
    assert_eq!(&families[..3], &wanted, "family order was {families:?}");
    assert!(families.contains(&"Geeza Pro"), "no Geeza Pro face; families: {families:?}");
    assert!(families.contains(&"Arial Hebrew"), "no Arial Hebrew face; families: {families:?}");
    // Four faces of Times New Roman (regular, bold, italic, bold italic).
    assert_eq!(b.fonts.iter().filter(|f| f.info().family == "Times New Roman").count(), 4);
    assert!(b.missing.is_empty(), "files missing on this Mac: {:?}", b.missing);
    let _ = SUPPLEMENTAL;
}

#[test]
fn base_is_cached() {
    assert!(!base().fonts.is_empty(), "base() holds no face, so a cached call proves nothing");
    let first = base() as *const _;
    let started = std::time::Instant::now();
    let second = base() as *const _;
    let took = started.elapsed();
    println!("cached base(): {took:?}");
    assert_eq!(first, second, "base() built a second book");
    assert!(took < std::time::Duration::from_millis(5), "cached call took {took:?}");
}

#[test]
fn arabic_and_hebrew_compile_with_the_fixed_fonts() {
    let template = "#set text(font: (\"Times New Roman\", \"Geeza Pro\", \"Arial Hebrew\"))\n\
        #text(lang: \"ar\", dir: rtl)[السلام عليكم]\n\
        #text(lang: \"he\", dir: rtl)[שלום עולם]\n\
        #text(font: \"Geeza Pro\", lang: \"ar\", dir: rtl)[السلام عليكم]\n\
        #text(font: \"Arial Hebrew\", lang: \"he\", dir: rtl)[שלום עולם]\n";
    let pdf = compile_pdf(template, "{}", vec![], vec![]).expect("compiles with no extra faces");
    assert!(pdf.starts_with(b"%PDF-"));
    assert!(pdf.len() > 1000, "PDF is only {} bytes", pdf.len());
    // The fixed fonts really were used: Times New Roman covers both scripts, so the two named
    // faces are asked for by name, and both must be embedded in the file.
    let path = std::env::temp_dir().join(format!("ty4-arabic-hebrew-{}.pdf", std::process::id()));
    std::fs::write(&path, &pdf).expect("write the PDF to the temp folder");
    let listing = std::process::Command::new(super::tests_support::find_tool("pdffonts"))
        .arg(&path)
        .output()
        .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
        .expect("pdffonts (poppler, installed with brew) is needed");
    let _ = std::fs::remove_file(&path);
    println!("{listing}");
    let squeezed: String = listing.chars().filter(|c| c.is_alphanumeric()).collect::<String>().to_lowercase();
    assert!(squeezed.contains("geezapro"), "no Geeza Pro in the PDF; pdffonts said:\n{listing}");
    assert!(squeezed.contains("arialhebrew"), "no Arial Hebrew in the PDF; pdffonts said:\n{listing}");
}

/// Sets the restricted bit in the `OS/2` table of a copy of a real font, in memory.
fn restrict(mut data: Vec<u8>) -> Vec<u8> {
    let num = u16::from_be_bytes([data[4], data[5]]) as usize;
    for i in 0..num {
        let rec = 12 + 16 * i;
        if &data[rec..rec + 4] == b"OS/2" {
            let off = u32::from_be_bytes(data[rec + 8..rec + 12].try_into().unwrap()) as usize;
            let old = u16::from_be_bytes([data[off + 8], data[off + 9]]);
            data[off + 8..off + 10].copy_from_slice(&(old | 0x0002).to_be_bytes());
            return data;
        }
    }
    panic!("no OS/2 table in the font");
}

#[test]
fn a_restricted_extra_face_is_dropped() {
    let times = std::fs::read(TIMES).expect("Times New Roman.ttf");
    let synthetic = sfnt(0x0002, 0);
    let restricted = restrict(times.clone());
    assert_eq!(fs_type(&restricted, 0).map(|t| t & 2), Some(2), "the copy is really restricted");
    assert_eq!(count_accepted(&[times.clone()]), 1, "an ordinary face is kept");
    assert_eq!(count_accepted(&[restricted.clone()]), 0, "a restricted face is dropped");
    assert_eq!(count_accepted(&[synthetic.clone()]), 0, "a synthesised restricted sfnt adds nothing");
    let without = assemble(vec![]).len();
    let with = assemble(vec![restricted.clone(), synthetic]).len();
    assert_eq!(with, without, "the book grew when a restricted face was passed in");
    assert_eq!(assemble(vec![times]).len(), without + 1);
    let pdf = compile_pdf(TEMPLATE, &document(vec![]).to_string(), vec![], vec![restricted])
        .expect("the compile still succeeds");
    assert!(pdf.starts_with(b"%PDF-"));
}

/// FX-18 control: a document whose body family is Georgia, given Georgia's own file, gives a PDF
/// whose fonts list Georgia (the engine takes a chosen embeddable face).
#[test]
fn fx18_a_chosen_embeddable_body_font_reaches_the_pdf() {
    let georgia = std::fs::read(format!("{SUPPLEMENTAL}/Georgia.ttf")).expect("Georgia.ttf");
    let mut doc = document(vec![text_paragraph("The body of this page is set in Georgia.")]);
    doc["settings"]["font"]["body"] = serde_json::json!("Georgia");
    let pdf = compile_pdf(TEMPLATE, &doc.to_string(), vec![], vec![georgia]).expect("compiles with Georgia");
    let listing = pdf_fonts(&pdf);
    println!("{listing}");
    assert!(listing.contains("Georgia"), "no Georgia in the PDF; pdffonts said:\n{listing}");
}

/// FX-18: Ayuthaya's licence flag as the engine reads it. It forbids embedding, so the engine
/// never uses it, and the export sets the body in Times New Roman (and now says so).
#[test]
fn fx18_ayuthaya_forbids_embedding() {
    let ayuthaya = std::fs::read(format!("{SUPPLEMENTAL}/Ayuthaya.ttf")).expect("Ayuthaya.ttf");
    let flag = fs_type(&ayuthaya, 0);
    println!("Ayuthaya.ttf OS/2.fsType = {flag:?}; embeddable: {}", embeddable(&ayuthaya, 0));
    assert_eq!(flag.map(|t| t & 0x0002), Some(0x0002), "Ayuthaya's fsType was {flag:?}");
    assert!(!embeddable(&ayuthaya, 0));
    assert_eq!(count_accepted(&[ayuthaya]), 0, "the engine would drop it");
}

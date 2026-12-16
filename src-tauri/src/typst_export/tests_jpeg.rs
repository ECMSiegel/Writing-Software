use super::tests_support::{document, pdf_images};
use super::{compile_pdf, TEMPLATE};
use serde_json::json;

#[test]
fn jpeg_with_and_without_display_p3() {
    let doc = document(vec![json!({
        "kind": "image", "index": 0, "format": "jpg",
        "width": 100.0, "height": 50.0, "keepNext": false
    })]);
    for image in [
        include_bytes!("fixtures/rich-image.jpg").as_slice(),
        include_bytes!("fixtures/rich-image-p3.jpg").as_slice(),
    ] {
        let pdf = compile_pdf(TEMPLATE, &doc.to_string(), vec![image.to_vec()], vec![])
            .unwrap_or_else(|error| panic!("{}", error.to_wire()));
        assert!(pdf.starts_with(b"%PDF-"));
        assert_eq!(pdf_images(&pdf), 1);
    }
}

#[test]
#[ignore = "requires FX3_DIR from the opt-in throwaway project export"]
fn compile_throwaway_project() {
    let root = std::path::PathBuf::from(std::env::var("FX3_DIR").expect("set FX3_DIR"));
    let doc = std::fs::read_to_string(root.join("doc.json")).unwrap();
    let count: usize = std::fs::read_to_string(root.join("image-count")).unwrap().parse().unwrap();
    let images = (0..count)
        .map(|index| std::fs::read(root.join(format!("img-{index}"))).unwrap())
        .collect();
    let pdf = compile_pdf(TEMPLATE, &doc, images, vec![])
        .unwrap_or_else(|error| panic!("{}", error.to_wire()));
    assert!(pdf.starts_with(b"%PDF-"));
    println!("Compiled {} bytes with {} images", pdf.len(), pdf_images(&pdf));
    std::fs::write(root.join("sample.pdf"), pdf).unwrap();
}

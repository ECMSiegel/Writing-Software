// Installed (system) fonts, read through Core Text.
//
// The commands exist on every platform so the webview can always call them;
// the Core Text implementation is macOS only. Every error becomes an Err, and
// the webview side (src/fonts/system.ts) turns errors into [] and null.

use serde::{Deserialize, Serialize};

/// A font file the exporter can embed. Collections are reported with empty
/// `data` and `collection: true`; callers skip them.
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemFontFile {
    pub data: Vec<u8>,
    pub postscript_name: String,
    pub collection: bool,
}

/// Ordinary system fonts stay far below this; a larger file is refused.
const MAX_FONT_FILE_BYTES: usize = 30 * 1024 * 1024;

#[cfg(target_os = "macos")]
mod imp {
    use super::{SystemFontFile, MAX_FONT_FILE_BYTES};
    use objc2_core_foundation::{CFArray, CFDictionary, CFNumber, CFString, CFURLPathStyle, CFURL};
    use objc2_core_text::{
        kCTFontFamilyNameAttribute, kCTFontURLAttribute, kCTFontWeightTrait, kCTFontWidthTrait, CTFont,
        CTFontDescriptor, CTFontManagerCopyAvailableFontFamilyNames, CTFontSymbolicTraits,
    };

    /// The available family names from Core Text, sorted, without the
    /// system-private faces whose names start with `.`.
    pub fn families() -> Result<Vec<String>, String> {
        // SAFETY: no special requirements; Core Text documents the return as
        // an array of CFStrings, which justifies the cast below.
        let names = unsafe { CTFontManagerCopyAvailableFontFamilyNames() };
        // SAFETY: the array holds CFStrings (Core Text's own documentation).
        let typed: &CFArray<CFString> = unsafe { names.cast_unchecked() };
        let mut out: Vec<String> = typed
            .iter()
            .map(|n| n.to_string())
            .filter(|n| !n.starts_with('.'))
            .collect();
        out.sort();
        Ok(out)
    }

    /// How far a face is from its family's normal one (or, at weight 0.4, its bold one): by width, then by weight.
    fn distance(font: &CTFont, weight: f64) -> (f64, f64) {
        // SAFETY: Core Text documents the traits as a dictionary with CFString keys, and these two as CFNumbers.
        let traits = unsafe { font.traits() };
        let traits: &CFDictionary<CFString, CFNumber> = unsafe { traits.cast_unchecked() };
        let value = |key: &CFString| traits.get(key).and_then(|number| number.as_f64()).unwrap_or(0.0);
        // SAFETY: Core Text documents these exported keys as CFString references.
        let (width_key, weight_key) = unsafe { (kCTFontWidthTrait, kCTFontWeightTrait) };
        (value(width_key).abs(), (value(weight_key) - weight).abs())
    }

    /// The face of `family` whose bold and italic traits match the request, the nearest to normal width and to
    /// regular or bold weight, read through the file URL Core Text gives, never a built path.
    pub fn file(family: &str, bold: bool, italic: bool) -> Result<Option<SystemFontFile>, String> {
        let family_cf = CFString::from_str(family);
        // SAFETY: Core Text documents this exported key as a CFString reference.
        let family_key = unsafe { &*kCTFontFamilyNameAttribute };
        let attributes = CFDictionary::from_slices(&[family_key], &[&*family_cf]);
        // SAFETY: the dictionary contains a Core Text CFString key and a CFString value.
        let descriptor = unsafe { CTFontDescriptor::with_attributes(attributes.as_opaque()) };
        // SAFETY: no special requirements; Core Text documents the return as
        // an array of font descriptors, which justifies the cast below.
        let matches = unsafe { descriptor.matching_font_descriptors(None) };
        let Some(matches) = matches else {
            return Ok(None);
        };
        // SAFETY: the array holds CTFontDescriptors (Core Text's own
        // documentation for CTFontDescriptorCreateMatchingFontDescriptors).
        let typed: &CFArray<CTFontDescriptor> = unsafe { matches.cast_unchecked() };
        // Core Text's order can put a Thin or Light face first, so all that match are compared.
        let weight = if bold { 0.4 } else { 0.0 };
        let nearest = typed
            .iter()
            // SAFETY: `matched` is a live CTFontDescriptor from Core Text; a null
            // matrix requests the standard identity transform.
            .map(|matched| unsafe { CTFont::with_font_descriptor(&matched, 0.0, std::ptr::null()) })
            .filter(|font| {
                let traits = unsafe { font.symbolic_traits() };
                traits.intersects(CTFontSymbolicTraits::TraitBold) == bold
                    && traits.intersects(CTFontSymbolicTraits::TraitItalic) == italic
            })
            .min_by(|a, b| {
                let (a, b) = (distance(a, weight), distance(b, weight));
                a.0.total_cmp(&b.0).then(a.1.total_cmp(&b.1))
            });
        nearest.map_or(Ok(None), |font| file_of_font(&font))
    }

    /// Read the requested font through its Core Text file URL.
    fn file_of_font(font: &CTFont) -> Result<Option<SystemFontFile>, String> {
        let url = unsafe { font.attribute(kCTFontURLAttribute) }
            .and_then(|value| value.downcast::<CFURL>().ok());
        let Some(url) = url else {
            return Ok(None);
        };
        let Some(path) = url.file_system_path(CFURLPathStyle::CFURLPOSIXPathStyle) else {
            return Ok(None);
        };
        let Ok(bytes) = std::fs::read(path.to_string()) else {
            return Ok(None);
        };
        if bytes.len() > MAX_FONT_FILE_BYTES {
            return Ok(None);
        }
        let collection = bytes.starts_with(b"ttcf");
        let data = if collection { Vec::new() } else { bytes };
        let postscript_name = unsafe { font.post_script_name() }.to_string();
        Ok(Some(SystemFontFile {
            data,
            postscript_name,
            collection,
        }))
    }
}

#[cfg(not(target_os = "macos"))]
mod imp {
    use super::SystemFontFile;

    pub fn families() -> Result<Vec<String>, String> {
        Err("Installed fonts are listed only in the macOS app".into())
    }

    pub fn file(
        _family: &str,
        _bold: bool,
        _italic: bool,
    ) -> Result<Option<SystemFontFile>, String> {
        Err("Installed font files are read only in the macOS app".into())
    }
}

#[tauri::command]
pub fn system_font_families() -> Result<Vec<String>, String> {
    imp::families()
}

#[tauri::command]
pub fn system_font_file(
    family: String,
    bold: bool,
    italic: bool,
) -> Result<Option<SystemFontFile>, String> {
    imp::file(&family, bold, italic)
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::*;

    #[test]
    fn family_list_contains_georgia() {
        let families = system_font_families().unwrap();
        assert!(
            families.iter().any(|f| f == "Georgia"),
            "families: {:?}",
            &families[..families.len().min(40)]
        );
    }

    #[test]
    fn georgia_regular_is_true_type_and_bold_is_other_bytes() {
        let regular = system_font_file("Georgia".into(), false, false).unwrap();
        let bold = system_font_file("Georgia".into(), true, false).unwrap();
        let regular = regular.expect("Georgia regular found");
        assert_eq!(&regular.data[..4], &[0x00, 0x01, 0x00, 0x00]);
        assert!(!regular.collection);
        let bold = bold.expect("Georgia bold found");
        assert_ne!(regular.data, bold.data);
    }

    #[test]
    fn futura_is_a_collection_with_no_bytes() {
        let file = system_font_file("Futura".into(), false, false)
            .unwrap()
            .expect("Futura found");
        assert!(file.collection);
        assert!(file.data.is_empty());
        assert!(!file.postscript_name.is_empty());
    }

    /// A copy of one of the Mac's Georgia files under another family name, style, weight and width, registered for
    /// this test run only.
    fn register_face(dir: &std::path::Path, source: &str, family: &str, style: &str, weight: u16, width: u16) {
        use objc2_core_foundation::CFURL;
        use objc2_core_text::{CTFontManagerRegisterFontsForURL, CTFontManagerScope};
        let mut font = std::fs::read(format!("/System/Library/Fonts/Supplemental/{source}")).unwrap();
        // The names an installed font is known by, as a `name` table of its own at the end of the file.
        let postscript = format!("{family}-{style}").replace(' ', "");
        let names = [(1u16, family.to_string()), (2, style.into()), (4, format!("{family} {style}")), (6, postscript)];
        let (mut records, mut strings) = (Vec::new(), Vec::new());
        for (id, value) in &names {
            let text: Vec<u8> = value.encode_utf16().flat_map(u16::to_be_bytes).collect();
            for field in [3, 1, 0x409, *id, text.len() as u16, strings.len() as u16] {
                records.extend(field.to_be_bytes());
            }
            strings.extend(text);
        }
        let header = [0, names.len() as u16, 6 + records.len() as u16];
        let mut table: Vec<u8> = header.into_iter().flat_map(u16::to_be_bytes).collect();
        table.extend(records);
        table.extend(strings);
        let tables = u16::from_be_bytes([font[4], font[5]]) as usize;
        let at = font.len().next_multiple_of(4);
        for entry in (0..tables).map(|n| 12 + 16 * n) {
            let tag: [u8; 4] = font[entry..entry + 4].try_into().unwrap();
            if &tag == b"OS/2" {
                let os2 = u32::from_be_bytes(font[entry + 8..entry + 12].try_into().unwrap()) as usize;
                font[os2 + 4..os2 + 6].copy_from_slice(&weight.to_be_bytes());
                font[os2 + 6..os2 + 8].copy_from_slice(&width.to_be_bytes());
            } else if &tag == b"name" {
                font[entry + 8..entry + 12].copy_from_slice(&(at as u32).to_be_bytes());
                font[entry + 12..entry + 16].copy_from_slice(&(table.len() as u32).to_be_bytes());
            }
        }
        font.resize(at, 0);
        font.extend(table);
        let path = dir.join(format!("{style}.ttf"));
        std::fs::write(&path, font).unwrap();
        let url = CFURL::from_file_path(&path).unwrap();
        // SAFETY: a null error pointer is allowed.
        assert!(unsafe { CTFontManagerRegisterFontsForURL(&url, CTFontManagerScope::Process, std::ptr::null_mut()) });
    }

    #[test]
    fn a_family_in_separate_files_gives_its_normal_and_bold_faces_not_the_lightest() {
        let dir = tempfile::tempdir().unwrap();
        let family = "Writing Software Test Split";
        for (source, style, weight, width) in [
            ("Georgia.ttf", "Thin", 100, 5),
            ("Georgia.ttf", "Light", 300, 5),
            ("Georgia.ttf", "Book", 350, 5),
            ("Georgia.ttf", "Condensed", 400, 3),
            ("Georgia Italic.ttf", "Thin Italic", 100, 5),
            ("Georgia Italic.ttf", "Book Italic", 350, 5),
            ("Georgia Bold.ttf", "SemiBold", 600, 5),
            ("Georgia Bold.ttf", "Bold", 700, 5),
            ("Georgia Bold.ttf", "Black", 900, 5),
            ("Georgia Bold Italic.ttf", "SemiBold Italic", 600, 5),
            ("Georgia Bold Italic.ttf", "Bold Italic", 700, 5),
        ] {
            register_face(dir.path(), source, family, style, weight, width);
        }
        let picked = [(false, false), (false, true), (true, false), (true, true)].map(|(bold, italic)| {
            system_font_file(family.into(), bold, italic).unwrap().unwrap().postscript_name
        });
        let named = ["Book", "BookItalic", "Bold", "BoldItalic"].map(|style| format!("WritingSoftwareTestSplit-{style}"));
        assert_eq!(picked, named);
    }

    #[test]
    fn unknown_family_is_none() {
        assert!(
            system_font_file("No Such Writing Family".into(), false, false)
                .unwrap()
                .is_none()
        );
    }
}

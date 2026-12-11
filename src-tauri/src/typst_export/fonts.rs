//! The engine's fonts (card TY-4). The engine never scans the system font folders (the trial's
//! scan took 4.55 s cold). It loads a FIXED list of Mac files once per app run, in a fixed order
//! so output stays byte-identical on one Mac, and adds the writer's chosen faces per export.
//! A face whose licence forbids embedding (`OS/2.fsType` bit 0x0002) is never used.
use std::sync::OnceLock;
use std::time::{Duration, Instant};

use typst::foundations::Bytes;
use typst::text::Font;

/// The fixed list, in order: Times New Roman, Arial and Courier New (regular, bold, italic,
/// bold italic), then Geeza Pro (Arabic) and Arial Hebrew (Hebrew).
const FIXED: [&str; 14] = [
    "/System/Library/Fonts/Supplemental/Times New Roman.ttf",
    "/System/Library/Fonts/Supplemental/Times New Roman Bold.ttf",
    "/System/Library/Fonts/Supplemental/Times New Roman Italic.ttf",
    "/System/Library/Fonts/Supplemental/Times New Roman Bold Italic.ttf",
    "/System/Library/Fonts/Supplemental/Arial.ttf",
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
    "/System/Library/Fonts/Supplemental/Arial Italic.ttf",
    "/System/Library/Fonts/Supplemental/Arial Bold Italic.ttf",
    "/System/Library/Fonts/Supplemental/Courier New.ttf",
    "/System/Library/Fonts/Supplemental/Courier New Bold.ttf",
    "/System/Library/Fonts/Supplemental/Courier New Italic.ttf",
    "/System/Library/Fonts/Supplemental/Courier New Bold Italic.ttf",
    "/System/Library/Fonts/GeezaPro.ttc",
    "/System/Library/Fonts/ArialHB.ttc",
];

/// The fixed faces, loaded once.
pub struct BaseFonts {
    pub fonts: Vec<Font>,
    /// Files of the fixed list that this Mac does not have (they are skipped).
    pub missing: Vec<&'static str>,
    /// How long the first load took (read by the tests, which print it).
    #[allow(dead_code)]
    pub load_time: Duration,
    /// Bytes of font files held in memory (read by the tests, which print it).
    #[allow(dead_code)]
    pub bytes_held: usize,
}

fn u16_at(data: &[u8], at: usize) -> Option<u16> {
    Some(u16::from_be_bytes(data.get(at..at.checked_add(2)?)?.try_into().ok()?))
}

fn u32_at(data: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_be_bytes(data.get(at..at.checked_add(4)?)?.try_into().ok()?))
}

/// `OS/2.fsType` of face number `face` (0 for a plain font file; the face index for a `.ttc`
/// collection), or `None` when the data is too short or has no readable `OS/2` table.
pub fn fs_type(data: &[u8], face: u32) -> Option<u16> {
    let base = if data.get(..4)? == b"ttcf" {
        if face >= u32_at(data, 8)? {
            return None;
        }
        u32_at(data, 12usize.checked_add(4usize.checked_mul(face as usize)?)?)? as usize
    } else if face == 0 {
        0
    } else {
        return None;
    };
    let tables = u16_at(data, base.checked_add(4)?)? as usize;
    for i in 0..tables {
        let record = base.checked_add(12)?.checked_add(i.checked_mul(16)?)?;
        if data.get(record..record.checked_add(4)?)? == b"OS/2" {
            let offset = u32_at(data, record + 8)? as usize;
            let length = u32_at(data, record + 12)? as usize;
            if length < 10 {
                return None;
            }
            return u16_at(data, offset.checked_add(8)?);
        }
    }
    None
}

/// False only when the face says "no embedding" (`fsType & 0x0002`), the rule of
/// `src/fonts/fontInfo.ts`. A face whose flag cannot be read counts as embeddable.
pub fn embeddable(data: &[u8], face: u32) -> bool {
    fs_type(data, face).map_or(true, |t| t & 0x0002 == 0)
}

/// Every embeddable face of one font file, in file order.
fn faces_of(data: Vec<u8>) -> Vec<Font> {
    let bytes = Bytes::new(data);
    Font::iter(bytes.clone()).filter(|font| embeddable(bytes.as_slice(), font.index())).collect()
}

pub fn base() -> &'static BaseFonts {
    static BASE: OnceLock<BaseFonts> = OnceLock::new();
    BASE.get_or_init(|| {
        let started = Instant::now();
        let mut fonts = Vec::new();
        let mut missing = Vec::new();
        let mut bytes_held = 0;
        for path in FIXED {
            match std::fs::read(path) {
                Ok(data) => {
                    bytes_held += data.len();
                    fonts.extend(faces_of(data));
                }
                Err(_) => missing.push(path),
            }
        }
        BaseFonts { fonts, missing, load_time: started.elapsed(), bytes_held }
    })
}

/// How many faces of `extra` the engine would use (restricted faces are dropped).
#[cfg(test)]
pub fn count_accepted(extra: &[Vec<u8>]) -> usize {
    extra.iter().map(|data| faces_of(data.clone()).len()).sum()
}

/// The book's faces: the fixed list, then the extra faces in the order given.
pub fn assemble(extra: Vec<Vec<u8>>) -> Vec<Font> {
    let mut fonts = base().fonts.clone();
    for data in extra {
        fonts.extend(faces_of(data));
    }
    fonts
}

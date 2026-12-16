//! The Typst PDF engine (0.6.0, card TY-1). One fixed template is compiled in; the document and
//! the pictures reach it as data (`/doc.json`, `/img/<n>`), never as markup. The World below
//! answers only those files, the template and the fonts it was given; every other path is
//! refused, so template code cannot read the disk or the network.
use std::sync::OnceLock;

use base64::Engine as _;
use typst::diag::{FileError, FileResult};
use typst::foundations::{Bytes, Datetime, Duration};
use typst::syntax::{FileId, RootedPath, Source, VirtualPath, VirtualRoot};
use typst::text::{Font, FontBook};
use typst::utils::LazyHash;
use typst::{Library, LibraryExt, World, WorldExt};
use typst_layout::PagedDocument;

mod fonts;

#[cfg(test)]
mod tests_engine;
#[cfg(test)]
mod tests_base;
#[cfg(test)]
mod tests_blocks;
#[cfg(test)]
mod tests_fonts;
#[cfg(test)]
mod tests_support;
#[cfg(test)]
mod tests_tables;
#[cfg(test)]
mod tests_jpeg;
#[cfg(test)]
mod tests_notes;
#[cfg(test)]
mod tests_pages;
#[cfg(test)]
mod tests_contents;
#[cfg(test)]
mod tests_rich;
#[cfg(test)]
mod tests_readers;
#[cfg(test)]
mod tests_speed;

/// The one template the app uses. Tests may hand `compile_pdf` another one.
const TEMPLATE: &str = include_str!("typst/template.typ");

/// A failure of the engine: `code` is one of `compile`, `fonts`, `data`, `internal`.
#[derive(Debug)]
pub struct EngineError {
    pub code: &'static str,
    pub detail: String,
}

impl EngineError {
    fn new(code: &'static str, detail: impl Into<String>) -> Self {
        EngineError { code, detail: detail.into() }
    }

    /// `"<code>|<detail>"`, the text the page receives.
    pub fn to_wire(&self) -> String {
        format!("{}|{}", self.code, self.detail)
    }
}

fn file_id(path: &str) -> FileId {
    FileId::new(RootedPath::new(VirtualRoot::Project, VirtualPath::new(path).unwrap()))
}

fn library() -> &'static LazyHash<Library> {
    static LIBRARY: OnceLock<LazyHash<Library>> = OnceLock::new();
    LIBRARY.get_or_init(|| LazyHash::new(Library::builder().build()))
}

struct EngineWorld {
    book: LazyHash<FontBook>,
    fonts: Vec<Font>,
    main: FileId,
    template: Source,
    data: FileId,
    json: Bytes,
    images: Vec<(FileId, Bytes)>,
}

impl World for EngineWorld {
    fn library(&self) -> &LazyHash<Library> {
        library()
    }
    fn book(&self) -> &LazyHash<FontBook> {
        &self.book
    }
    fn main(&self) -> FileId {
        self.main
    }
    fn source(&self, id: FileId) -> FileResult<Source> {
        if id == self.main {
            return Ok(self.template.clone());
        }
        Err(FileError::AccessDenied)
    }
    fn file(&self, id: FileId) -> FileResult<Bytes> {
        if id == self.data {
            return Ok(self.json.clone());
        }
        if let Some((_, bytes)) = self.images.iter().find(|(image_id, _)| *image_id == id) {
            return Ok(bytes.clone());
        }
        Err(FileError::AccessDenied)
    }
    fn font(&self, index: usize) -> Option<Font> {
        self.fonts.get(index).cloned()
    }
    fn today(&self, _offset: Option<Duration>) -> Option<Datetime> {
        Datetime::from_ymd(2026, 1, 1)
    }
}

fn error_detail(world: &EngineWorld, errors: &[typst::diag::SourceDiagnostic]) -> String {
    let mut parts = Vec::new();
    for (i, e) in errors.iter().take(5).enumerate() {
        let mut text = e.message.to_string();
        if i == 0 {
            if let Some(range) = world.range(e.span) {
                let src = world.template.text();
                let at = range.start.min(src.len());
                let line = src.get(..at).map_or(1, |s| s.matches('\n').count() + 1);
                text.push_str(&format!(" (template line {line})"));
            }
        }
        parts.push(text);
    }
    parts.join("; ")
}

/// Compiles `template` against `json` and returns the PDF bytes. `images` become `/img/0`,
/// `/img/1`, ...; `fonts` are extra font files added after the engine's fixed list (a face
/// whose licence forbids embedding is dropped).
pub fn compile_pdf(
    template: &str,
    json: &str,
    images: Vec<Vec<u8>>,
    fonts: Vec<Vec<u8>>,
) -> Result<Vec<u8>, EngineError> {
    serde_json::from_str::<serde_json::Value>(json)
        .map_err(|e| EngineError::new("data", format!("the document data is not valid JSON: {e}")))?;

    // The fixed list first, then the writer's extra faces in the order given (restricted
    // faces are dropped inside `assemble`).
    let faces = fonts::assemble(fonts);
    if !faces.iter().any(|font| font.info().family == "Times New Roman") {
        return Err(EngineError::new(
            "fonts",
            format!(
                "no Times New Roman face could be loaded; files missing on this Mac: {:?}",
                fonts::base().missing
            ),
        ));
    }
    let mut book = FontBook::new();
    for font in &faces {
        book.push(font.info().clone());
    }

    let main = file_id("/template.typ");
    let world = EngineWorld {
        book: LazyHash::new(book),
        fonts: faces,
        main,
        template: Source::new(main, template.to_string()),
        data: file_id("/doc.json"),
        json: Bytes::new(json.as_bytes().to_vec()),
        images: images
            .into_iter()
            .enumerate()
            .map(|(i, bytes)| (file_id(&format!("/img/{i}")), Bytes::new(bytes)))
            .collect(),
    };

    let document = match typst::compile::<PagedDocument>(&world).output {
        Ok(document) => document,
        Err(errors) => return Err(EngineError::new("compile", error_detail(&world, &errors))),
    };
    typst_pdf::pdf(&document, &typst_pdf::PdfOptions::default()).map_err(|errors| {
        let first = errors.first().map(|e| e.message.to_string()).unwrap_or_default();
        EngineError::new("internal", first)
    })
}

fn decode_all(items: Vec<String>, what: &str) -> Result<Vec<Vec<u8>>, EngineError> {
    items
        .iter()
        .enumerate()
        .map(|(i, item)| {
            base64::engine::general_purpose::STANDARD
                .decode(item)
                .map_err(|e| EngineError::new("data", format!("{what} {i} is not valid base64: {e}")))
        })
        .collect()
}

/// Runs the engine on a thread with a 64 MiB stack (deep layouts must not overflow the default
/// one). A panic inside the engine becomes an `internal` error, never a crash.
fn compile_on_big_stack(
    json: String,
    images: Vec<Vec<u8>>,
    fonts: Vec<Vec<u8>>,
) -> Result<Vec<u8>, EngineError> {
    let handle = std::thread::Builder::new()
        .stack_size(64 * 1024 * 1024)
        .spawn(move || compile_pdf(TEMPLATE, &json, images, fonts))
        .map_err(|e| EngineError::new("internal", format!("could not start the engine thread: {e}")))?;
    handle
        .join()
        .unwrap_or_else(|_| Err(EngineError::new("internal", "the engine stopped unexpectedly")))
}

/// The page's way in. `data` is the JSON text; `images` and `fonts` are base64 strings. The PDF
/// comes back as raw bytes (an ArrayBuffer in the page). Errors are `"<code>|<detail>"`.
#[tauri::command]
pub async fn typst_pdf(
    data: String,
    images: Vec<String>,
    fonts: Vec<String>,
) -> Result<tauri::ipc::Response, String> {
    let images = decode_all(images, "picture").map_err(|e| e.to_wire())?;
    let fonts = decode_all(fonts, "font").map_err(|e| e.to_wire())?;
    tauri::async_runtime::spawn_blocking(move || compile_on_big_stack(data, images, fonts))
        .await
        .map_err(|e| EngineError::new("internal", e.to_string()).to_wire())?
        .map(tauri::ipc::Response::new)
        .map_err(|e| e.to_wire())
}

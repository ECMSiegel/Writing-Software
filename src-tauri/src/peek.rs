//! Read-only preview data for the Projects page.
use crate::store::{Header, Store};
use rusqlite::{Connection, OptionalExtension};
use serde::Serialize;

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PeekSection {
    pub title: String,
    pub words: u64,
}

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Peek {
    pub title: String,
    pub sections: Vec<PeekSection>,
    pub opening: String,
}

#[tauri::command]
pub fn peek_project(id: String, state: tauri::State<crate::State>) -> Result<Peek, String> {
    let db = read_only_connection(&state.0, &id)?;
    peek_from(&db, &id)
}

fn read_only_connection(store: &std::sync::Mutex<Store>, id: &str) -> Result<Connection, String> {
    let store = store.lock().map_err(|e| e.to_string())?;
    store.read_only(id)
}

fn peek_from(db: &Connection, id: &str) -> Result<Peek, String> {
    let tx = db.unchecked_transaction().map_err(|e| e.to_string())?;
    let header = read_header(&tx, id)?;
    let mut query = tx
        .prepare("SELECT json_extract(data, '$.title'), json_extract(data, '$.text') FROM entries WHERE id=?1 AND kind='section'")
        .map_err(|e| e.to_string())?;

    let mut sections = Vec::with_capacity(header.order.len());
    let mut opening: Option<String> = None;
    for entry_id in header.order.iter() {
        let row = query
            .query_row([entry_id], |row| {
                let title = match row.get::<_, rusqlite::types::Value>(0)? {
                    rusqlite::types::Value::Text(value) => value,
                    _ => String::new(),
                };
                let text = match row.get::<_, rusqlite::types::Value>(1)? {
                    rusqlite::types::Value::Text(value) => value,
                    _ => String::new(),
                };
                Ok((title, text))
            })
            .optional()
            .map_err(|e| e.to_string())?;
        let (title, text) = row.ok_or_else(|| {
            "Project database is missing a section. Restore a backup or import project.json; no files were replaced."
                .to_string()
        })?;
        if opening.is_none() && !is_placeholder_page(&text, &header.title) {
            opening = Some(text.chars().take(1200).collect());
        }
        sections.push(PeekSection {
            title,
            words: js_word_count(&text),
        });
    }
    Ok(Peek {
        title: header.title,
        sections,
        opening: opening.unwrap_or_default(),
    })
}

/// True when every non-empty line is the project's title or a whole bracketed placeholder.
fn is_placeholder_page(text: &str, title: &str) -> bool {
    text.lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .all(|line| line == title.trim() || (line.starts_with('[') && line.ends_with(']')))
}

fn read_header(db: &Connection, id: &str) -> Result<Header, String> {
    let data: String = db
        .query_row("SELECT data FROM project WHERE id=?1", [id], |row| {
            row.get(0)
        })
        .map_err(|e| e.to_string())?;
    serde_json::from_str(&data).map_err(|e| e.to_string())
}

fn js_word_count(text: &str) -> u64 {
    let is_space = |c: char| {
        matches!(
            c,
            '\t' | '\n' | '\u{b}' | '\u{c}' | '\r' | ' ' | '\u{a0}' | '\u{1680}' | '\u{2000}'
                ..='\u{200a}'
                    | '\u{2028}'
                    | '\u{2029}'
                    | '\u{202f}'
                    | '\u{205f}'
                    | '\u{3000}'
                    | '\u{feff}'
        )
    };
    text.split(is_space).filter(|word| !word.is_empty()).count() as u64
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::{Entry, Project, Store};
    use uuid::Uuid;

    fn project() -> Project {
        let first = Uuid::new_v4().to_string();
        let second = Uuid::new_v4().to_string();
        Project {
            id: Uuid::new_v4().to_string(),
            title: "Essay".into(),
            created_at: "2026-10-14".into(),
            updated_at: "2026-10-14".into(),
            revision: 1,
            order: vec![first.clone(), second.clone()],
            extra: Default::default(),
            entries: vec![
                Entry {
                    id: first,
                    kind: "section".into(),
                    title: "Opening".into(),
                    content: serde_json::json!({"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Keep this opening."}]}]}),
                    text: "Keep this opening.".into(),
                    updated_at: "2026-10-14".into(),
                    origin: None,
                    extra: Default::default(),
                },
                Entry {
                    id: second,
                    kind: "section".into(),
                    title: "Next".into(),
                    content: serde_json::json!({"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"two\twords\nnow"}]}]}),
                    text: "two\twords\nnow".into(),
                    updated_at: "2026-10-14".into(),
                    origin: None,
                    extra: Default::default(),
                },
            ],
        }
    }

    #[test]
    fn returns_the_project_and_sections_in_manuscript_order_without_opening_it() {
        let temp = tempfile::tempdir().unwrap();
        let mut store = Store::new(temp.path().to_path_buf()).unwrap();
        let mut project = project();
        project.entries.swap(0, 1);
        store.save(&project).unwrap();
        let db = store.read_only(&project.id).unwrap();
        let got = peek_from(&db, &project.id).unwrap();
        assert_eq!(got.title, "Essay");
        assert_eq!(
            got.sections
                .iter()
                .map(|s| s.title.as_str())
                .collect::<Vec<_>>(),
            ["Opening", "Next"]
        );
        assert_eq!(
            got.sections.iter().map(|s| s.words).collect::<Vec<_>>(),
            [3, 3]
        );
        assert_eq!(got.opening, "Keep this opening.");
    }

    fn set_text(project: &mut Project, index: usize, text: &str) {
        project.entries[index].text = text.to_string();
        project.entries[index].content = serde_json::json!({
            "type": "doc",
            "content": [{"type": "paragraph", "content": [{"type": "text", "text": text}]}]
        });
    }

    const TITLE_PAGE: &str = "Essay\n[Your name]\n[Course]\n[Instructor]\n[Date]";

    #[test]
    fn opening_skips_a_title_page_and_uses_the_next_section() {
        let temp = tempfile::tempdir().unwrap();
        let mut store = Store::new(temp.path().to_path_buf()).unwrap();
        let mut project = project();
        set_text(&mut project, 0, TITLE_PAGE);
        set_text(&mut project, 1, "The real opening.");
        store.save(&project).unwrap();
        let db = store.read_only(&project.id).unwrap();
        assert_eq!(peek_from(&db, &project.id).unwrap().opening, "The real opening.");
    }

    #[test]
    fn opening_is_empty_when_only_a_title_page_exists() {
        let temp = tempfile::tempdir().unwrap();
        let mut store = Store::new(temp.path().to_path_buf()).unwrap();
        let mut project = project();
        project.entries.truncate(1);
        project.order.truncate(1);
        set_text(&mut project, 0, TITLE_PAGE);
        store.save(&project).unwrap();
        let db = store.read_only(&project.id).unwrap();
        assert_eq!(peek_from(&db, &project.id).unwrap().opening, "");
    }

    #[test]
    fn opening_keeps_a_first_section_with_a_bracket_among_words() {
        let temp = tempfile::tempdir().unwrap();
        let mut store = Store::new(temp.path().to_path_buf()).unwrap();
        let mut project = project();
        set_text(&mut project, 0, "[Draft] A real line.");
        store.save(&project).unwrap();
        let db = store.read_only(&project.id).unwrap();
        assert_eq!(peek_from(&db, &project.id).unwrap().opening, "[Draft] A real line.");
    }

    #[test]
    fn opening_is_limited_to_1200_characters_and_unknown_projects_fail() {
        let temp = tempfile::tempdir().unwrap();
        let mut store = Store::new(temp.path().to_path_buf()).unwrap();
        let mut project = project();
        project.entries[0].text = "🪶".repeat(1300);
        let opening = project.entries[0].text.clone();
        project.entries[0].content = serde_json::json!({
            "type": "doc",
            "content": [{"type": "paragraph", "content": [{"type": "text", "text": opening}]}]
        });
        store.save(&project).unwrap();
        let db = store.read_only(&project.id).unwrap();
        let got = peek_from(&db, &project.id).unwrap();
        assert_eq!(got.opening.chars().count(), 1200);
        let unknown = Uuid::new_v4().to_string();
        assert!(store.read_only(&unknown).is_err());
    }

    #[test]
    fn preview_does_not_deserialize_deep_document_content() {
        let temp = tempfile::tempdir().unwrap();
        let mut store = Store::new(temp.path().to_path_buf()).unwrap();
        let project = project();
        store.save(&project).unwrap();

        // SQLite can extract the plain-text fields without building a Rust value for the
        // rich-text tree. This depth exceeds serde_json's default recursion limit.
        let mut nested = r#"{"type":"text","text":"Keep this opening."}"#.to_string();
        for _ in 0..140 {
            nested = format!(r#"{{"type":"paragraph","content":[{nested}]}}"#);
        }
        let deep_content = format!(r#"{{"type":"doc","content":[{nested}]}}"#);
        let first_id = &project.order[0];
        let original_content = project
            .entries
            .iter()
            .find(|entry| &entry.id == first_id)
            .unwrap()
            .content
            .to_string();
        let db = Connection::open(store.dir(&project.id).unwrap().join("project.sqlite3")).unwrap();
        let mut data: String = db
            .query_row("SELECT data FROM entries WHERE id=?1", [first_id], |row| {
                row.get(0)
            })
            .unwrap();
        assert!(data.contains(&original_content));
        data = data.replacen(&original_content, &deep_content, 1);
        db.execute(
            "UPDATE entries SET data=?1 WHERE id=?2",
            rusqlite::params![data, first_id],
        )
        .unwrap();
        drop(db);

        let db = store.read_only(&project.id).unwrap();
        let got = peek_from(&db, &project.id).unwrap();
        assert_eq!(got.opening, "Keep this opening.");
        assert_eq!(got.sections[0].title, "Opening");
    }

    #[test]
    fn opening_the_read_only_connection_releases_the_store_lock() {
        let temp = tempfile::tempdir().unwrap();
        let mut project_store = Store::new(temp.path().to_path_buf()).unwrap();
        let project = project();
        project_store.save(&project).unwrap();
        let store = std::sync::Mutex::new(project_store);

        let db = read_only_connection(&store, &project.id).unwrap();
        assert!(store.try_lock().is_ok());
        assert_eq!(read_header(&db, &project.id).unwrap().title, "Essay");
    }
}

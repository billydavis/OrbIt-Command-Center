use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use super::profiles::ProfileError;
use super::store::{read_json, write_json_atomic};

/// A drawing made in the app's editor, saved by name, for `custom` screens.
/// What's kept is the `custom` control's params as the board takes them
/// (`background` plus a `data` array of shapes), so putting one on a screen
/// is a copy of `drawing` into that screen's params: a screen doesn't
/// follow later changes to the saved drawing.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Drawing {
    pub id: String,
    pub name: String,
    #[serde(rename = "createdAt")]
    pub created_at: u64,
    /// Opaque here: its shape belongs to the board (docs/orbit-api.md,
    /// "`custom` control") and the frontend's lib/drawing.ts.
    pub drawing: serde_json::Value,
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct DrawingsFile {
    #[serde(default)]
    drawings: Vec<Drawing>,
}

// Drawings fail the same ways profiles do (a file that can't be written,
// an id that isn't there), so they share the error type.
pub type DrawingError = ProfileError;

fn drawings_path(app: &AppHandle) -> Result<PathBuf, DrawingError> {
    app.path()
        .app_data_dir()
        .map(|dir| dir.join("drawings.json"))
        .map_err(|e| DrawingError::Io(e.to_string()))
}

pub fn list(app: &AppHandle) -> Result<Vec<Drawing>, DrawingError> {
    Ok(list_at(&drawings_path(app)?))
}

pub fn save(app: &AppHandle, name: String, drawing: serde_json::Value) -> Result<Drawing, DrawingError> {
    save_at(&drawings_path(app)?, name, drawing)
}

/// Replaces a drawing's name and shapes, keeping its id and its place in
/// the list.
pub fn update(app: &AppHandle, id: &str, name: String, drawing: serde_json::Value) -> Result<Drawing, DrawingError> {
    update_at(&drawings_path(app)?, id, name, drawing)
}

pub fn delete(app: &AppHandle, id: &str) -> Result<(), DrawingError> {
    delete_at(&drawings_path(app)?, id)
}

fn list_at(path: &Path) -> Vec<Drawing> {
    read_json::<DrawingsFile>(path).drawings
}

fn save_all_at(path: &Path, drawings: &[Drawing]) -> Result<(), DrawingError> {
    write_json_atomic(path, &DrawingsFile { drawings: drawings.to_vec() }).map_err(|e| DrawingError::Io(e.to_string()))
}

fn save_at(path: &Path, name: String, drawing: serde_json::Value) -> Result<Drawing, DrawingError> {
    let mut drawings = list_at(path);
    let created_at = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    // Two saved in the same millisecond would otherwise share an id.
    let mut id = format!("dr-{created_at}");
    let mut n = 1;
    while drawings.iter().any(|d| d.id == id) {
        n += 1;
        id = format!("dr-{created_at}-{n}");
    }
    let saved = Drawing { id, name, created_at, drawing };
    drawings.push(saved.clone());
    save_all_at(path, &drawings)?;
    Ok(saved)
}

fn update_at(path: &Path, id: &str, name: String, drawing: serde_json::Value) -> Result<Drawing, DrawingError> {
    let mut drawings = list_at(path);
    let found = drawings
        .iter_mut()
        .find(|d| d.id == id)
        .ok_or_else(|| DrawingError::NotFound(id.to_string()))?;
    found.name = name;
    found.drawing = drawing;
    let updated = found.clone();
    save_all_at(path, &drawings)?;
    Ok(updated)
}

fn delete_at(path: &Path, id: &str) -> Result<(), DrawingError> {
    let mut drawings = list_at(path);
    let before = drawings.len();
    drawings.retain(|d| d.id != id);
    if drawings.len() == before {
        return Err(DrawingError::NotFound(id.to_string()));
    }
    save_all_at(path, &drawings)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_path() -> PathBuf {
        let nanos = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        std::env::temp_dir().join(format!("orbit-drawings-test-{nanos}.json"))
    }

    fn drawing(text: &str) -> serde_json::Value {
        serde_json::json!({
            "background": "black",
            "data": [{ "type": "text", "x": 120, "y": 120, "text": text, "color": "white", "alignment": "mc" }]
        })
    }

    #[test]
    fn save_then_list_round_trips() {
        let path = temp_path();
        let saved = save_at(&path, "Hello".to_string(), drawing("Hi")).unwrap();
        assert!(saved.id.starts_with("dr-"));
        assert_eq!(list_at(&path), vec![saved]);
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn missing_file_lists_nothing() {
        assert!(list_at(&temp_path()).is_empty());
    }

    #[test]
    fn ids_stay_unique_when_saved_back_to_back() {
        let path = temp_path();
        let a = save_at(&path, "A".to_string(), drawing("a")).unwrap();
        let b = save_at(&path, "B".to_string(), drawing("b")).unwrap();
        assert_ne!(a.id, b.id);
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn update_keeps_id_and_order() {
        let path = temp_path();
        let a = save_at(&path, "A".to_string(), drawing("a")).unwrap();
        let b = save_at(&path, "B".to_string(), drawing("b")).unwrap();
        let updated = update_at(&path, &a.id, "A2".to_string(), drawing("a2")).unwrap();
        assert_eq!(updated.id, a.id);
        assert_eq!(updated.created_at, a.created_at);
        assert_eq!(updated.name, "A2");
        assert_eq!(updated.drawing, drawing("a2"));
        assert_eq!(list_at(&path), vec![updated, b]);
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn missing_ids_are_not_found() {
        let path = temp_path();
        assert!(matches!(update_at(&path, "nope", "X".to_string(), drawing("x")), Err(DrawingError::NotFound(_))));
        assert!(matches!(delete_at(&path, "nope"), Err(DrawingError::NotFound(_))));
    }

    #[test]
    fn delete_removes_exactly_one() {
        let path = temp_path();
        let a = save_at(&path, "A".to_string(), drawing("a")).unwrap();
        let b = save_at(&path, "B".to_string(), drawing("b")).unwrap();
        delete_at(&path, &a.id).unwrap();
        assert_eq!(list_at(&path), vec![b]);
        let _ = std::fs::remove_file(&path);
    }
}

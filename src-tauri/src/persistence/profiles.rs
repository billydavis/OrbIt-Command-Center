use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use super::store::{read_json, write_json_atomic};
use crate::device::BulkScreenSlotInput;

/// A named, locally-saved layout — distinct from the device's own layout
/// persistence (NVS on the device itself). The device only knows about
/// "whatever the last bulk POST was"; profiles are purely an app-side
/// convenience for switching between saved layouts.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Profile {
    pub id: String,
    pub name: String,
    #[serde(rename = "createdAt")]
    pub created_at: u64,
    /// countdown screens are never included — see save_profile's caller
    /// (commands.rs), which filters them out before this struct is built,
    /// matching decision #6: countdown isn't part of the uniform
    /// full-state-POST layout model this represents.
    pub slots: Vec<BulkScreenSlotInput>,
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct ProfilesFile {
    #[serde(default)]
    profiles: Vec<Profile>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", content = "message")]
pub enum ProfileError {
    Io(String),
    NotFound(String),
}

impl std::fmt::Display for ProfileError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ProfileError::Io(msg) => write!(f, "profile storage error: {msg}"),
            ProfileError::NotFound(id) => write!(f, "profile '{id}' not found"),
        }
    }
}

fn profiles_path(app: &AppHandle) -> Result<PathBuf, ProfileError> {
    app.path()
        .app_data_dir()
        .map(|dir| dir.join("profiles.json"))
        .map_err(|e| ProfileError::Io(e.to_string()))
}

pub fn list(app: &AppHandle) -> Result<Vec<Profile>, ProfileError> {
    Ok(list_at(&profiles_path(app)?))
}

pub fn save(app: &AppHandle, name: String, slots: Vec<BulkScreenSlotInput>) -> Result<Profile, ProfileError> {
    save_at(&profiles_path(app)?, name, slots)
}

/// Replaces what a saved profile holds, keeping its id, name and place in
/// the list.
pub fn update(app: &AppHandle, id: &str, slots: Vec<BulkScreenSlotInput>) -> Result<Profile, ProfileError> {
    update_at(&profiles_path(app)?, id, slots)
}

pub fn delete(app: &AppHandle, id: &str) -> Result<(), ProfileError> {
    delete_at(&profiles_path(app)?, id)
}

/// Puts picture `new` wherever a saved profile's picture screens list
/// `old` (a picture cropped again gets a new hash). Returns how many
/// profiles changed.
pub fn replace_picture(app: &AppHandle, old: &str, new: &str) -> Result<usize, ProfileError> {
    replace_picture_at(&profiles_path(app)?, old, new)
}

// --- path-parameterized core logic, kept separate from AppHandle/tauri's
// path resolution above so it can be unit-tested against a temp dir. ---

fn list_at(path: &Path) -> Vec<Profile> {
    read_json::<ProfilesFile>(path).profiles
}

fn save_all_at(path: &Path, profiles: &[Profile]) -> Result<(), ProfileError> {
    write_json_atomic(path, &ProfilesFile { profiles: profiles.to_vec() })
        .map_err(|e| ProfileError::Io(e.to_string()))
}

fn save_at(path: &Path, name: String, slots: Vec<BulkScreenSlotInput>) -> Result<Profile, ProfileError> {
    let mut profiles = list_at(path);
    let created_at = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    let profile = Profile {
        id: format!("{created_at}"),
        name,
        created_at,
        slots,
    };
    profiles.push(profile.clone());
    save_all_at(path, &profiles)?;
    Ok(profile)
}

fn update_at(path: &Path, id: &str, slots: Vec<BulkScreenSlotInput>) -> Result<Profile, ProfileError> {
    let mut profiles = list_at(path);
    let profile = profiles
        .iter_mut()
        .find(|p| p.id == id)
        .ok_or_else(|| ProfileError::NotFound(id.to_string()))?;
    profile.slots = slots;
    let updated = profile.clone();
    save_all_at(path, &profiles)?;
    Ok(updated)
}

fn replace_picture_at(path: &Path, old: &str, new: &str) -> Result<usize, ProfileError> {
    let mut profiles = list_at(path);
    let mut changed = 0;
    for profile in &mut profiles {
        let mut touched = false;
        for slot in &mut profile.slots {
            if slot.control != "picture" {
                continue;
            }
            let Some(list) = slot.params.get_mut("pictures").and_then(|v| v.as_array_mut()) else {
                continue;
            };
            if !list.iter().any(|h| h == old) {
                continue;
            }
            // In order, once each: a list that had both keeps the first.
            let mut seen = std::collections::HashSet::new();
            let replaced: Vec<serde_json::Value> = list
                .iter()
                .map(|h| if h == old { serde_json::Value::from(new) } else { h.clone() })
                .filter(|h| seen.insert(h.to_string()))
                .collect();
            *list = replaced;
            touched = true;
        }
        if touched {
            changed += 1;
        }
    }
    if changed > 0 {
        save_all_at(path, &profiles)?;
    }
    Ok(changed)
}

fn delete_at(path: &Path, id: &str) -> Result<(), ProfileError> {
    let mut profiles = list_at(path);
    let before = profiles.len();
    profiles.retain(|p| p.id != id);
    if profiles.len() == before {
        return Err(ProfileError::NotFound(id.to_string()));
    }
    save_all_at(path, &profiles)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_profiles_path() -> PathBuf {
        let mut path = std::env::temp_dir();
        path.push(format!("orbit-profiles-test-{}.json", uuid_like()));
        path
    }

    // Avoids pulling in the `uuid` crate for one test helper.
    fn uuid_like() -> u128 {
        SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos()
    }

    fn sample_slots() -> Vec<BulkScreenSlotInput> {
        vec![BulkScreenSlotInput {
            screen: 0,
            control: "time".to_string(),
            params: serde_json::json!({ "showDate": true }),
        }]
    }

    #[test]
    fn save_then_list_round_trips() {
        let path = temp_profiles_path();
        let saved = save_at(&path, "Work".to_string(), sample_slots()).unwrap();
        let listed = list_at(&path);
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0], saved);
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn delete_removes_exactly_one_profile() {
        let path = temp_profiles_path();
        let a = save_at(&path, "A".to_string(), sample_slots()).unwrap();
        let b = save_at(&path, "B".to_string(), sample_slots()).unwrap();

        delete_at(&path, &a.id).unwrap();

        let remaining = list_at(&path);
        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].id, b.id);
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn update_replaces_slots_and_keeps_identity_and_order() {
        let path = temp_profiles_path();
        let a = save_at(&path, "A".to_string(), sample_slots()).unwrap();
        let b = save_at(&path, "B".to_string(), sample_slots()).unwrap();
        let new_slots = vec![BulkScreenSlotInput {
            screen: 3,
            control: "screensaver".to_string(),
            params: serde_json::json!({ "effect": "matrix" }),
        }];

        let updated = update_at(&path, &a.id, new_slots.clone()).unwrap();

        assert_eq!(updated.id, a.id);
        assert_eq!(updated.name, "A");
        assert_eq!(updated.created_at, a.created_at);
        assert_eq!(updated.slots, new_slots);
        let listed = list_at(&path);
        assert_eq!(listed[0], updated);
        assert_eq!(listed[1], b);
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn update_missing_profile_is_not_found() {
        let path = temp_profiles_path();
        let err = update_at(&path, "nope", sample_slots()).unwrap_err();
        assert!(matches!(err, ProfileError::NotFound(_)));
    }

    #[test]
    fn delete_missing_profile_errors() {
        let path = temp_profiles_path();
        save_at(&path, "A".to_string(), sample_slots()).unwrap();
        let err = delete_at(&path, "nope").unwrap_err();
        assert!(matches!(err, ProfileError::NotFound(_)));
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn replace_picture_swaps_the_hash_in_picture_screens_only() {
        let path = temp_profiles_path();
        let slots = vec![
            BulkScreenSlotInput {
                screen: 0,
                control: "picture".to_string(),
                params: serde_json::json!({ "pictures": ["aaaaaaaaaaaaaaaa", "bbbbbbbbbbbbbbbb"], "seconds": 30 }),
            },
            BulkScreenSlotInput {
                screen: 1,
                control: "picture".to_string(),
                params: serde_json::json!({ "pictures": ["cccccccccccccccc", "aaaaaaaaaaaaaaaa"] }),
            },
            BulkScreenSlotInput {
                screen: 2,
                control: "custom".to_string(),
                params: serde_json::json!({ "pictures": ["aaaaaaaaaaaaaaaa"] }),
            },
        ];
        save_at(&path, "Uses it".to_string(), slots).unwrap();
        save_at(&path, "Doesn't".to_string(), sample_slots()).unwrap();

        assert_eq!(replace_picture_at(&path, "aaaaaaaaaaaaaaaa", "cccccccccccccccc").unwrap(), 1);
        let profiles = list_at(&path);
        let params = |i: usize| profiles[0].slots[i].params["pictures"].clone();
        assert_eq!(params(0), serde_json::json!(["cccccccccccccccc", "bbbbbbbbbbbbbbbb"]));
        // It already had the new one: listed once.
        assert_eq!(params(1), serde_json::json!(["cccccccccccccccc"]));
        // Not a picture screen: left alone.
        assert_eq!(params(2), serde_json::json!(["aaaaaaaaaaaaaaaa"]));
        assert_eq!(profiles[0].slots[0].params["seconds"], 30);
        assert_eq!(replace_picture_at(&path, "aaaaaaaaaaaaaaaa", "dddddddddddddddd").unwrap(), 0);
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn missing_file_reads_as_empty_list() {
        let path = temp_profiles_path();
        assert_eq!(list_at(&path).len(), 0);
    }
}

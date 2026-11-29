//! The app's own pictures: every one someone has added, kept so the app can
//! send it again to a board that's lost it (a new board, a wiped one, or
//! one that cleared it from its cache for room). Screens and profiles name
//! a picture by its hash, as the board does, so a picture is stored once
//! however many screens show it.
//!
//! On disk, in the app's data folder: `pictures/{hash}.{jpg|png|gif}`, the
//! files exactly as the board takes them, `pictures/index.json`, their
//! names and details, and `pictures/originals/`, the files they were made
//! from (named by their own hash, so crops of one photo share it), kept so
//! a picture can be cropped again.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use super::prepare::{hash_of, prepare, source_extension, valid_hash, Crop, PictureFormat, PrepareError, Prepared};
use crate::persistence::store::{read_json, write_json_atomic};

/// One picture in the library.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Picture {
    pub hash: String,
    /// What the person calls it; starts as the file's name.
    pub name: String,
    pub format: PictureFormat,
    pub bytes: u64,
    /// 1 for a still.
    pub frames: u32,
    pub added_at: u64,
    /// What it was made from, for cropping it again. None for pictures
    /// added before originals were kept.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source: Option<Source>,
}

/// The file a picture was made from, as it shows (turned upright), and the
/// square of it used.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Source {
    /// Its name in `originals/`.
    pub file: String,
    pub width: u32,
    pub height: u32,
    pub crop: Crop,
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct Index {
    #[serde(default)]
    pictures: Vec<Picture>,
}

/// Shown to the person as it is: serialized as its message.
#[derive(Debug, thiserror::Error)]
pub enum PictureError {
    #[error(transparent)]
    Prepare(#[from] PrepareError),
    #[error("The picture library couldn't be saved: {0}")]
    Io(String),
    #[error("That picture isn't in the library any more.")]
    NotFound(String),
    #[error("'{0}' isn't a picture name.")]
    BadHash(String),
    #[error("This picture was added before the app kept the files pictures are made from. Add it again to crop it.")]
    NoOriginal,
}

impl Serialize for PictureError {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.to_string())
    }
}

fn io(e: impl std::fmt::Display) -> PictureError {
    PictureError::Io(e.to_string())
}

// Two adds at once (several files dropped together) would otherwise each
// read the index, and the second write would lose the first's picture.
static INDEX: Mutex<()> = Mutex::new(());

pub struct Library {
    dir: PathBuf,
}

impl Library {
    pub fn for_app(app: &AppHandle) -> Result<Self, PictureError> {
        let dir = app.path().app_data_dir().map_err(io)?.join("pictures");
        Ok(Self::at(dir))
    }

    pub fn at(dir: PathBuf) -> Self {
        Self { dir }
    }

    fn index_path(&self) -> PathBuf {
        self.dir.join("index.json")
    }

    fn file_path(&self, picture: &Picture) -> PathBuf {
        self.dir.join(format!("{}.{}", picture.hash, picture.format.extension()))
    }

    fn originals_dir(&self) -> PathBuf {
        self.dir.join("originals")
    }

    /// Keeps `original` (once however many pictures are made from it) and
    /// says what it is.
    fn keep_original(&self, original: &[u8], prepared: &Prepared) -> Result<Source, PictureError> {
        let file = format!("{}.{}", hash_of(original), source_extension(original));
        let path = self.originals_dir().join(&file);
        if !path.exists() {
            fs::create_dir_all(self.originals_dir()).map_err(io)?;
            write_atomic(&path, original)?;
        }
        Ok(Source { file, width: prepared.width, height: prepared.height, crop: prepared.crop })
    }

    /// Removes an original no picture is made from any more.
    fn drop_original_if_unused(&self, pictures: &[Picture], file: &str) {
        if !pictures.iter().any(|p| p.source.as_ref().is_some_and(|s| s.file == file)) {
            let _ = fs::remove_file(self.originals_dir().join(file));
        }
    }

    fn read_index(&self) -> Vec<Picture> {
        read_json::<Index>(&self.index_path()).pictures
    }

    fn write_index(&self, pictures: Vec<Picture>) -> Result<(), PictureError> {
        write_json_atomic(&self.index_path(), &Index { pictures }).map_err(io)
    }

    /// Every picture, in the order they were added.
    pub fn list(&self) -> Vec<Picture> {
        self.read_index()
    }

    /// Adds a picture prepared from `original`. One the library already has
    /// (the same file) is left as it is, name and all, and returned; if it
    /// was added before originals were kept, it gets this one.
    pub fn add(&self, name: &str, prepared: Prepared, original: &[u8]) -> Result<Picture, PictureError> {
        let hash = hash_of(&prepared.file);
        let _index = INDEX.lock().unwrap_or_else(|e| e.into_inner());
        let mut pictures = self.read_index();
        if let Some(at) = pictures.iter().position(|p| p.hash == hash) {
            if pictures[at].source.is_none() {
                pictures[at].source = Some(self.keep_original(original, &prepared)?);
                self.write_index(pictures.clone())?;
            }
            return Ok(pictures[at].clone());
        }
        fs::create_dir_all(&self.dir).map_err(io)?;
        let source = self.keep_original(original, &prepared)?;
        let picture = Picture {
            hash,
            name: name.trim().to_string(),
            format: prepared.format,
            bytes: prepared.file.len() as u64,
            frames: prepared.frames as u32,
            added_at: SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0),
            source: Some(source),
        };
        // The file first: an index entry never names a file that isn't there.
        write_atomic(&self.file_path(&picture), &prepared.file)?;
        pictures.push(picture.clone());
        self.write_index(pictures)?;
        Ok(picture)
    }

    pub fn rename(&self, hash: &str, name: &str) -> Result<Picture, PictureError> {
        let _index = INDEX.lock().unwrap_or_else(|e| e.into_inner());
        let mut pictures = self.read_index();
        let picture = pictures
            .iter_mut()
            .find(|p| p.hash == hash)
            .ok_or_else(|| PictureError::NotFound(hash.to_string()))?;
        picture.name = name.trim().to_string();
        let renamed = picture.clone();
        self.write_index(pictures)?;
        Ok(renamed)
    }

    /// Takes a picture out of the library (not off the board).
    pub fn delete(&self, hash: &str) -> Result<(), PictureError> {
        let _index = INDEX.lock().unwrap_or_else(|e| e.into_inner());
        let mut pictures = self.read_index();
        let at = pictures
            .iter()
            .position(|p| p.hash == hash)
            .ok_or_else(|| PictureError::NotFound(hash.to_string()))?;
        let picture = pictures.remove(at);
        self.write_index(pictures.clone())?;
        // The index first: a file left behind is only wasted space.
        let _ = fs::remove_file(self.file_path(&picture));
        if let Some(source) = &picture.source {
            self.drop_original_if_unused(&pictures, &source.file);
        }
        Ok(())
    }

    /// Makes a picture again from its original with another crop. The new
    /// file has a new hash; it takes the old picture's place (name, place
    /// in the list, when it was added), and the old file goes. If the crop
    /// makes a picture the library already has, the old one just goes and
    /// that one is returned. Callers replace the old hash where it's used.
    pub fn recrop(&self, hash: &str, crop: Crop) -> Result<Picture, PictureError> {
        let _index = INDEX.lock().unwrap_or_else(|e| e.into_inner());
        let mut pictures = self.read_index();
        let at = pictures
            .iter()
            .position(|p| p.hash == hash)
            .ok_or_else(|| PictureError::NotFound(hash.to_string()))?;
        let old = pictures[at].clone();
        let source = old.source.clone().ok_or(PictureError::NoOriginal)?;
        let original = fs::read(self.originals_dir().join(&source.file)).map_err(|_| PictureError::NoOriginal)?;
        let prepared = prepare(&original, Some(crop))?;
        let new_hash = hash_of(&prepared.file);
        let new_source = Source { crop: prepared.crop, ..source };

        if new_hash == old.hash {
            pictures[at].source = Some(new_source);
            let same = pictures[at].clone();
            self.write_index(pictures)?;
            return Ok(same);
        }
        if pictures.iter().any(|p| p.hash == new_hash) {
            pictures.remove(at);
            self.write_index(pictures.clone())?;
            let _ = fs::remove_file(self.file_path(&old));
            self.drop_original_if_unused(&pictures, &new_source.file);
            return Ok(pictures.into_iter().find(|p| p.hash == new_hash).expect("just found"));
        }
        let picture = Picture {
            hash: new_hash,
            format: prepared.format,
            bytes: prepared.file.len() as u64,
            frames: prepared.frames as u32,
            source: Some(new_source),
            ..old.clone()
        };
        // The new file first: an index entry never names a file that isn't there.
        write_atomic(&self.file_path(&picture), &prepared.file)?;
        pictures[at] = picture.clone();
        self.write_index(pictures)?;
        let _ = fs::remove_file(self.file_path(&old));
        Ok(picture)
    }

    /// The file a picture was made from, as it was added.
    pub fn read_original(&self, hash: &str) -> Result<Vec<u8>, PictureError> {
        if !valid_hash(hash) {
            return Err(PictureError::BadHash(hash.to_string()));
        }
        let picture = self
            .read_index()
            .into_iter()
            .find(|p| p.hash == hash)
            .ok_or_else(|| PictureError::NotFound(hash.to_string()))?;
        let source = picture.source.ok_or(PictureError::NoOriginal)?;
        fs::read(self.originals_dir().join(source.file)).map_err(|_| PictureError::NoOriginal)
    }

    /// A picture's file, exactly as the board takes it.
    pub fn read(&self, hash: &str) -> Result<Vec<u8>, PictureError> {
        if !valid_hash(hash) {
            return Err(PictureError::BadHash(hash.to_string()));
        }
        let picture = self
            .read_index()
            .into_iter()
            .find(|p| p.hash == hash)
            .ok_or_else(|| PictureError::NotFound(hash.to_string()))?;
        fs::read(self.file_path(&picture)).map_err(|_| PictureError::NotFound(hash.to_string()))
    }
}

fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), PictureError> {
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, bytes).map_err(io)?;
    fs::rename(&tmp, path).map_err(io)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_library() -> Library {
        let nanos = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        Library::at(std::env::temp_dir().join(format!("orbit-pictures-test-{nanos}-{:?}", std::thread::current().id())))
    }

    fn prepared(content: &[u8]) -> Prepared {
        Prepared {
            file: content.to_vec(),
            format: PictureFormat::Png,
            frames: 1,
            width: 240,
            height: 240,
            crop: Crop::middle(240, 240),
        }
    }

    /// A real 400x200 picture: red left half, blue right half.
    fn photo() -> Vec<u8> {
        let mut image = image::RgbImage::from_pixel(400, 200, image::Rgb([255, 0, 0]));
        for (x, _, p) in image.enumerate_pixels_mut() {
            if x >= 200 {
                *p = image::Rgb([0, 0, 255]);
            }
        }
        let mut out = std::io::Cursor::new(Vec::new());
        image::DynamicImage::ImageRgb8(image).write_to(&mut out, image::ImageFormat::Png).unwrap();
        out.into_inner()
    }

    fn add_photo(library: &Library, name: &str) -> Picture {
        let original = photo();
        library.add(name, prepare(&original, None).unwrap(), &original).unwrap()
    }

    #[test]
    fn add_stores_the_file_under_its_hash_and_lists_it() {
        let library = temp_library();
        let picture = library.add("  Beach ", prepared(b"one"), b"original").unwrap();
        assert_eq!(picture.hash, hash_of(b"one"));
        assert_eq!(picture.name, "Beach");
        assert_eq!(picture.bytes, 3);
        assert_eq!(library.list(), vec![picture.clone()]);
        assert_eq!(library.read(&picture.hash).unwrap(), b"one");
        assert!(library.dir.join(format!("{}.png", picture.hash)).exists());
        let _ = fs::remove_dir_all(&library.dir);
    }

    #[test]
    fn adding_the_same_file_twice_keeps_one() {
        let library = temp_library();
        let first = library.add("First", prepared(b"same"), b"original").unwrap();
        let again = library.add("Second", prepared(b"same"), b"original").unwrap();
        assert_eq!(again, first);
        assert_eq!(library.list().len(), 1);
        let _ = fs::remove_dir_all(&library.dir);
    }

    #[test]
    fn rename_and_delete() {
        let library = temp_library();
        let a = library.add("A", prepared(b"a"), b"original").unwrap();
        let b = library.add("B", prepared(b"b"), b"original").unwrap();
        assert_eq!(library.rename(&a.hash, "Alpha").unwrap().name, "Alpha");
        library.delete(&a.hash).unwrap();
        assert_eq!(library.list(), vec![b]);
        assert!(!library.dir.join(format!("{}.png", a.hash)).exists());
        assert!(matches!(library.read(&a.hash), Err(PictureError::NotFound(_))));
        assert!(matches!(library.delete(&a.hash), Err(PictureError::NotFound(_))));
        let _ = fs::remove_dir_all(&library.dir);
    }

    #[test]
    fn read_refuses_what_isnt_a_hash() {
        let library = temp_library();
        assert!(matches!(library.read("../index.json"), Err(PictureError::BadHash(_))));
    }

    #[test]
    fn errors_reach_the_frontend_as_their_message() {
        let json = serde_json::to_string(&PictureError::Prepare(PrepareError::TooBig)).unwrap();
        assert!(json.contains("won't fit in 1 MB"));
    }

    #[test]
    fn the_original_and_crop_are_kept() {
        let library = temp_library();
        let picture = add_photo(&library, "Halves");
        let source = picture.source.clone().unwrap();
        assert_eq!((source.width, source.height), (400, 200));
        assert_eq!(source.crop, Crop::middle(400, 200));
        assert_eq!(library.read_original(&picture.hash).unwrap(), photo());
        let _ = fs::remove_dir_all(&library.dir);
    }

    #[test]
    fn recrop_replaces_the_picture_in_its_place() {
        let library = temp_library();
        let first = library.add("First", prepared(b"first"), b"x").unwrap();
        let picture = add_photo(&library, "Halves");
        let right = Crop { x: 200.0, y: 0.0, side: 200.0 };
        let recropped = library.recrop(&picture.hash, right).unwrap();

        assert_ne!(recropped.hash, picture.hash);
        assert_eq!(recropped.name, "Halves");
        assert_eq!(recropped.added_at, picture.added_at);
        assert_eq!(recropped.source.as_ref().unwrap().crop, right);
        assert_eq!(library.list(), vec![first, recropped.clone()]);
        assert!(!library.dir.join(format!("{}.png", picture.hash)).exists());
        let back = image::load_from_memory(&library.read(&recropped.hash).unwrap()).unwrap().into_rgb8();
        assert_eq!(*back.get_pixel(5, 5), image::Rgb([0, 0, 255]));
        // The original stays, for cropping again.
        assert_eq!(library.read_original(&recropped.hash).unwrap(), photo());
        let _ = fs::remove_dir_all(&library.dir);
    }

    #[test]
    fn recrop_to_a_picture_already_there_keeps_that_one() {
        let library = temp_library();
        let middle = add_photo(&library, "Middle");
        let right = library.recrop(&middle.hash, Crop { x: 200.0, y: 0.0, side: 200.0 }).unwrap();
        let again = add_photo(&library, "Middle again");
        assert_eq!(library.list().len(), 2);
        let merged = library.recrop(&again.hash, Crop { x: 200.0, y: 0.0, side: 200.0 }).unwrap();
        assert_eq!(merged.hash, right.hash);
        assert_eq!(library.list().len(), 1);
        let _ = fs::remove_dir_all(&library.dir);
    }

    #[test]
    fn a_picture_without_an_original_cant_be_recropped() {
        let library = temp_library();
        let picture = library.add("Old", prepared(b"old"), b"x").unwrap();
        // As if added before originals were kept.
        let mut pictures = library.list();
        pictures[0].source = None;
        library.write_index(pictures).unwrap();
        assert!(matches!(library.recrop(&picture.hash, Crop::middle(240, 240)), Err(PictureError::NoOriginal)));
        // Adding it again gives it one.
        let again = library.add("Old", prepared(b"old"), b"x").unwrap();
        assert!(again.source.is_some());
        let _ = fs::remove_dir_all(&library.dir);
    }

    #[test]
    fn deleting_the_last_picture_from_an_original_removes_it() {
        let library = temp_library();
        let picture = add_photo(&library, "Halves");
        let file = picture.source.clone().unwrap().file;
        assert!(library.originals_dir().join(&file).exists());
        library.delete(&picture.hash).unwrap();
        assert!(!library.originals_dir().join(&file).exists());
        let _ = fs::remove_dir_all(&library.dir);
    }
}

mod clock_faces;
mod drawings;
mod profiles;
pub mod store;

pub use clock_faces::ClockFace;
pub use drawings::Drawing;
pub use profiles::{Profile, ProfileError};
pub mod profile_store {
    pub use super::profiles::{delete, list, replace_picture, save, update};
}
pub mod clock_face_store {
    pub use super::clock_faces::{delete, list, save, update};
}
pub mod drawing_store {
    pub use super::drawings::{delete, list, save, update};
}

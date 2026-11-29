//! Making the file the board takes from a picture someone picked: exactly
//! 240x240 (orbit-station's docs/pictures.md; the board never scales or
//! crops), at most 1 MB, baseline JPEG, PNG or GIF.
//!
//! - A still becomes a JPEG if it came as a JPEG or WebP (photos), a PNG
//!   otherwise (graphics, where JPEG would smear the edges).
//! - An animated GIF stays a GIF. Each frame after the first stores only the
//!   part of the screen that changed, which makes the file smaller and lets
//!   the board play it faster (it decodes ~20-30 ms per full-screen frame).
//!   If it won't fit in 1 MB, every other frame is left out (the time it
//!   showed goes to the frame before), until it does.
//! - An animated WebP becomes a still of its first frame: the board would
//!   show only that anyway.
//!
//! A crop picks the square of the picture to use: by default its middle
//! square. It may reach past the picture's edges (zoomed out, to show all
//! of a panorama), and what's outside is black. The screen is round, so the
//! corners of the file never show.

use std::io::Cursor;

use image::codecs::gif::GifDecoder;
use image::codecs::jpeg::JpegEncoder;
use image::codecs::png::{CompressionType, FilterType as PngFilter, PngEncoder};
use image::imageops::FilterType;
use image::metadata::Orientation;
use image::{AnimationDecoder, DynamicImage, ImageDecoder, ImageEncoder, ImageFormat, ImageReader, RgbImage, RgbaImage};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

/// The board's screen, and so every picture file: `SIZE` x `SIZE`.
pub const SIZE: u32 = 240;
/// The largest file the board takes (capabilities `pictures.maxBytes`).
pub const MAX_BYTES: usize = 1_048_576;
/// Bigger than any sensible photo or GIF; stops a mistaken drop of a huge
/// file from taking all the memory to decode.
pub const MAX_INPUT_BYTES: usize = 64 * 1024 * 1024;
const MAX_FRAMES: usize = 1000;
const JPEG_QUALITY: u8 = 90;
/// NeuQuant's speed (1-30): 10 is the gif crate's own suggestion.
const GIF_SPEED: i32 = 10;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PictureFormat {
    Jpeg,
    Png,
    Gif,
}

impl PictureFormat {
    pub fn extension(self) -> &'static str {
        match self {
            Self::Jpeg => "jpg",
            Self::Png => "png",
            Self::Gif => "gif",
        }
    }
}

/// The square of a picture that's used, in the pixels of the picture as it
/// shows (turned upright): its top-left corner and side. It may reach past
/// the edges; what's outside is black.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Crop {
    pub x: f64,
    pub y: f64,
    pub side: f64,
}

impl Crop {
    /// The middle square of a `width` x `height` picture: what a picture
    /// gets until someone crops it.
    pub fn middle(width: u32, height: u32) -> Self {
        let side = width.min(height);
        Self { x: ((width - side) / 2) as f64, y: ((height - side) / 2) as f64, side: side as f64 }
    }

    /// Whether it's a square that shows some of a `width` x `height`
    /// picture, no smaller than a pixel and no bigger than twice the
    /// picture's longer side.
    fn fits(&self, width: u32, height: u32) -> bool {
        let (w, h) = (width as f64, height as f64);
        [self.x, self.y, self.side].iter().all(|v| v.is_finite())
            && self.side >= 1.0
            && self.side <= 2.0 * w.max(h)
            && self.x < w
            && self.y < h
            && self.x + self.side > 0.0
            && self.y + self.side > 0.0
    }
}

/// A finished picture file, ready to store and send.
#[derive(Debug)]
pub struct Prepared {
    pub file: Vec<u8>,
    pub format: PictureFormat,
    /// 1 for a still.
    pub frames: usize,
    /// The picture it was made from, as it shows (turned upright).
    pub width: u32,
    pub height: u32,
    /// The square used.
    pub crop: Crop,
}

#[derive(Debug, thiserror::Error, PartialEq)]
pub enum PrepareError {
    #[error("This isn't a picture the app can read. It takes JPEG, PNG, GIF, WebP and BMP.")]
    NotAPicture,
    #[error("Couldn't read the picture: {0}")]
    Unreadable(String),
    #[error("The file is over 64 MB.")]
    InputTooBig,
    #[error("The animation has over 1000 frames.")]
    TooManyFrames,
    #[error("The animation won't fit in 1 MB, even with most of its frames left out.")]
    TooBig,
    #[error("Couldn't make the picture file: {0}")]
    Encode(String),
    #[error("That crop is off the picture.")]
    BadCrop,
}

fn unreadable(e: impl std::fmt::Display) -> PrepareError {
    PrepareError::Unreadable(e.to_string())
}

fn encode_err(e: impl std::fmt::Display) -> PrepareError {
    PrepareError::Encode(e.to_string())
}

/// A picture's name on the board: the first 16 hex digits (lower case) of
/// the SHA-256 of its file.
pub fn hash_of(file: &[u8]) -> String {
    Sha256::digest(file)[..8].iter().map(|b| format!("{b:02x}")).collect()
}

/// Whether `hash` is a picture name the board takes (and so safe to use as
/// a file name).
pub fn valid_hash(hash: &str) -> bool {
    hash.len() == 16 && hash.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

/// The file the board takes, made from `bytes` (any JPEG, PNG, GIF, WebP or
/// BMP) and the square of it to use (its middle square if `None`).
pub fn prepare(bytes: &[u8], crop: Option<Crop>) -> Result<Prepared, PrepareError> {
    prepare_within(bytes, crop, MAX_BYTES)
}

/// The extension for an original file, from what it holds.
pub fn source_extension(bytes: &[u8]) -> &'static str {
    match image::guess_format(bytes) {
        Ok(ImageFormat::Jpeg) => "jpg",
        Ok(ImageFormat::Png) => "png",
        Ok(ImageFormat::Gif) => "gif",
        Ok(ImageFormat::WebP) => "webp",
        Ok(ImageFormat::Bmp) => "bmp",
        _ => "bin",
    }
}

fn prepare_within(bytes: &[u8], crop: Option<Crop>, max_bytes: usize) -> Result<Prepared, PrepareError> {
    if bytes.len() > MAX_INPUT_BYTES {
        return Err(PrepareError::InputTooBig);
    }
    let format = image::guess_format(bytes).map_err(|_| PrepareError::NotAPicture)?;
    let done = |file, format, frames, width, height, crop| Prepared { file, format, frames, width, height, crop };
    match format {
        ImageFormat::Gif => {
            let (w, h) = GifDecoder::new(Cursor::new(bytes)).map_err(unreadable)?.dimensions();
            let crop = checked(crop, w, h)?;
            let mut frames = gif_frames(bytes, crop)?;
            if frames.len() > 1 {
                let made = animated(frames, max_bytes)?;
                return Ok(Prepared { width: w, height: h, crop, ..made });
            }
            let (still, _) = frames.pop().ok_or_else(|| unreadable("the GIF has no frames"))?;
            Ok(done(png(&still)?, PictureFormat::Png, 1, w, h, crop))
        }
        ImageFormat::Jpeg | ImageFormat::WebP => {
            let image = decode_upright(bytes)?;
            let (w, h) = (image.width(), image.height());
            let crop = checked(crop, w, h)?;
            Ok(done(jpeg(&fit(&image, crop))?, PictureFormat::Jpeg, 1, w, h, crop))
        }
        ImageFormat::Png | ImageFormat::Bmp => {
            let image = decode_upright(bytes)?;
            let (w, h) = (image.width(), image.height());
            let crop = checked(crop, w, h)?;
            Ok(done(png(&fit(&image, crop))?, PictureFormat::Png, 1, w, h, crop))
        }
        _ => Err(PrepareError::NotAPicture),
    }
}

/// `crop`, or the middle square if there's none; an error if it's off the
/// picture.
fn checked(crop: Option<Crop>, width: u32, height: u32) -> Result<Crop, PrepareError> {
    let crop = crop.unwrap_or_else(|| Crop::middle(width, height));
    if crop.fits(width, height) {
        Ok(crop)
    } else {
        Err(PrepareError::BadCrop)
    }
}

/// Decodes a still, turned the way the camera says it was held.
fn decode_upright(bytes: &[u8]) -> Result<DynamicImage, PrepareError> {
    let mut decoder = ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .map_err(unreadable)?
        .into_decoder()
        .map_err(unreadable)?;
    let orientation = decoder.orientation().unwrap_or(Orientation::NoTransforms);
    let mut image = DynamicImage::from_decoder(decoder).map_err(unreadable)?;
    image.apply_orientation(orientation);
    Ok(image)
}

/// The `crop` square of `image` at `SIZE` x `SIZE`, see-through parts and
/// anything past the picture's edges on black (the board has nothing behind
/// a picture). A small picture is enlarged pixel for pixel, so pixel art
/// stays sharp.
fn fit(image: &DynamicImage, crop: Crop) -> RgbImage {
    let (w, h) = (image.width(), image.height());
    let filter = if w.min(h) < SIZE { FilterType::Nearest } else { FilterType::Lanczos3 };
    let scale = SIZE as f64 / crop.side;
    // The whole pixels of the picture the square covers, and where they land.
    let (sx0, sy0) = (crop.x.max(0.0).floor() as u32, crop.y.max(0.0).floor() as u32);
    let sx1 = ((crop.x + crop.side).min(w as f64).ceil() as u32).max(sx0);
    let sy1 = ((crop.y + crop.side).min(h as f64).ceil() as u32).max(sy0);
    let dx0 = ((sx0 as f64 - crop.x) * scale).round() as i64;
    let dy0 = ((sy0 as f64 - crop.y) * scale).round() as i64;
    let dw = ((sx1 as f64 - crop.x) * scale).round() as i64 - dx0;
    let dh = ((sy1 as f64 - crop.y) * scale).round() as i64 - dy0;
    let mut rgba = RgbaImage::new(SIZE, SIZE); // see-through, so black below
    if sx1 > sx0 && sy1 > sy0 && dw > 0 && dh > 0 {
        let piece = image.crop_imm(sx0, sy0, sx1 - sx0, sy1 - sy0).resize_exact(dw as u32, dh as u32, filter);
        image::imageops::replace(&mut rgba, &piece.to_rgba8(), dx0, dy0);
    }
    let mut rgb = RgbImage::new(SIZE, SIZE);
    for (out, px) in rgb.pixels_mut().zip(rgba.pixels()) {
        let a = px[3] as u16;
        for c in 0..3 {
            out[c] = ((px[c] as u16 * a + 127) / 255) as u8;
        }
    }
    rgb
}

/// Baseline JPEG: `image` writes only SOF0, and the board refuses progressive.
fn jpeg(still: &RgbImage) -> Result<Vec<u8>, PrepareError> {
    let mut out = Vec::new();
    JpegEncoder::new_with_quality(&mut out, JPEG_QUALITY).encode_image(still).map_err(encode_err)?;
    Ok(out)
}

fn png(still: &RgbImage) -> Result<Vec<u8>, PrepareError> {
    let mut out = Vec::new();
    PngEncoder::new_with_quality(&mut out, CompressionType::Best, PngFilter::Adaptive)
        .write_image(still.as_raw(), SIZE, SIZE, image::ExtendedColorType::Rgb8)
        .map_err(encode_err)?;
    Ok(out)
}

/// A GIF's frames as they show (each drawn over the ones before it), cropped
/// and fitted to the screen, with how long each shows in milliseconds.
fn gif_frames(bytes: &[u8], crop: Crop) -> Result<Vec<(RgbImage, u32)>, PrepareError> {
    let decoder = GifDecoder::new(Cursor::new(bytes)).map_err(unreadable)?;
    let mut frames = Vec::new();
    for frame in decoder.into_frames() {
        let frame = frame.map_err(unreadable)?;
        if frames.len() == MAX_FRAMES {
            return Err(PrepareError::TooManyFrames);
        }
        let (numer, denom) = frame.delay().numer_denom_ms();
        let ms = numer.checked_div(denom).unwrap_or(0);
        frames.push((fit(&DynamicImage::ImageRgba8(frame.into_buffer()), crop), ms));
    }
    Ok(frames)
}

/// The source size and crop are the caller's to fill in.
fn animated(frames: Vec<(RgbImage, u32)>, max_bytes: usize) -> Result<Prepared, PrepareError> {
    let made = |file, format, frames| Prepared {
        file,
        format,
        frames,
        width: SIZE,
        height: SIZE,
        crop: Crop::middle(SIZE, SIZE),
    };
    let mut frames = merge_repeats(frames);
    loop {
        if frames.len() == 1 {
            // Nothing moves once it's on the screen.
            return Ok(made(png(&frames[0].0)?, PictureFormat::Png, 1));
        }
        let file = gif(&frames)?;
        if file.len() <= max_bytes {
            return Ok(made(file, PictureFormat::Gif, frames.len()));
        }
        if frames.len() <= 2 {
            return Err(PrepareError::TooBig);
        }
        // Frames cost about the same each, so keep the share that should
        // fit, a little under to save another round.
        let share = max_bytes as f64 / file.len() as f64 * 0.95;
        let keep = ((frames.len() as f64 * share) as usize).clamp(2, frames.len() - 1);
        frames = thin(frames, keep);
    }
}

/// One frame where the same picture shows twice or more in a row, showing
/// for as long as they all did.
fn merge_repeats(frames: Vec<(RgbImage, u32)>) -> Vec<(RgbImage, u32)> {
    let mut out: Vec<(RgbImage, u32)> = Vec::with_capacity(frames.len());
    for (image, ms) in frames {
        match out.last_mut() {
            Some((last, last_ms)) if *last == image => *last_ms += ms,
            _ => out.push((image, ms)),
        }
    }
    out
}

/// `keep` of the frames, evenly spread, each showing for as long as the
/// frames left out after it did too: the animation runs as long as before.
fn thin(frames: Vec<(RgbImage, u32)>, keep: usize) -> Vec<(RgbImage, u32)> {
    let n = frames.len();
    let mut out: Vec<(RgbImage, u32)> = Vec::with_capacity(keep);
    for (i, (image, ms)) in frames.into_iter().enumerate() {
        // Frame i starts a kept frame when it's the first at or after one of
        // the evenly spaced points j * n / keep.
        if out.len() < keep && i * keep >= out.len() * n {
            out.push((image, ms));
        } else if let Some((_, kept)) = out.last_mut() {
            *kept += ms;
        }
    }
    out
}

fn gif(frames: &[(RgbImage, u32)]) -> Result<Vec<u8>, PrepareError> {
    let mut out = Vec::new();
    {
        let mut encoder = gif::Encoder::new(&mut out, SIZE as u16, SIZE as u16, &[]).map_err(encode_err)?;
        encoder.set_repeat(gif::Repeat::Infinite).map_err(encode_err)?;
        let mut previous: Option<&RgbImage> = None;
        for (image, ms) in frames {
            let (x, y, w, h) = previous
                .and_then(|p| changed(p, image))
                .unwrap_or((0, 0, SIZE, SIZE));
            let mut rgba = Vec::with_capacity((w * h * 4) as usize);
            for py in y..y + h {
                for px in x..x + w {
                    let p = image.get_pixel(px, py);
                    rgba.extend_from_slice(&[p[0], p[1], p[2], 0xFF]);
                }
            }
            let mut frame = gif::Frame::from_rgba_speed(w as u16, h as u16, &mut rgba, GIF_SPEED);
            frame.left = x as u16;
            frame.top = y as u16;
            // GIF counts in hundredths of a second.
            frame.delay = ((ms + 5) / 10).min(u16::MAX as u32) as u16;
            frame.dispose = gif::DisposalMethod::Keep;
            encoder.write_frame(&frame).map_err(encode_err)?;
            previous = Some(image);
        }
    }
    Ok(out)
}

/// The smallest rectangle (x, y, width, height) holding every pixel that
/// differs between `a` and `b`, or `None` if none do.
fn changed(a: &RgbImage, b: &RgbImage) -> Option<(u32, u32, u32, u32)> {
    let (mut x0, mut y0, mut x1, mut y1) = (u32::MAX, u32::MAX, 0, 0);
    for (x, y, p) in b.enumerate_pixels() {
        if a.get_pixel(x, y) != p {
            x0 = x0.min(x);
            y0 = y0.min(y);
            x1 = x1.max(x);
            y1 = y1.max(y);
        }
    }
    (x0 != u32::MAX).then(|| (x0, y0, x1 - x0 + 1, y1 - y0 + 1))
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{Rgb, Rgba, RgbaImage};

    fn encoded(image: DynamicImage, format: ImageFormat) -> Vec<u8> {
        let mut out = Cursor::new(Vec::new());
        image.write_to(&mut out, format).unwrap();
        out.into_inner()
    }

    /// A GIF of `frames`, each `ms` long, made with the gif crate directly.
    fn source_gif(frames: &[RgbaImage], ms: u16) -> Vec<u8> {
        let (w, h) = (frames[0].width() as u16, frames[0].height() as u16);
        let mut out = Vec::new();
        {
            let mut encoder = gif::Encoder::new(&mut out, w, h, &[]).unwrap();
            for image in frames {
                let mut pixels = image.as_raw().clone();
                let mut frame = gif::Frame::from_rgba_speed(w, h, &mut pixels, 10);
                frame.delay = ms / 10;
                encoder.write_frame(&frame).unwrap();
            }
        }
        out
    }

    fn solid(w: u32, h: u32, color: [u8; 4]) -> RgbaImage {
        RgbaImage::from_pixel(w, h, Rgba(color))
    }

    fn frames_of(file: &[u8]) -> Vec<image::Frame> {
        GifDecoder::new(Cursor::new(file)).unwrap().into_frames().collect_frames().unwrap()
    }

    /// Whether a JPEG has a baseline frame header and no progressive one.
    fn baseline(file: &[u8]) -> bool {
        let marker = |m: u8| file.windows(2).any(|w| w == [0xFF, m]);
        marker(0xC0) && !marker(0xC2)
    }

    #[test]
    fn hash_is_the_first_16_hex_digits_of_the_sha256() {
        // SHA-256("abc") = ba7816bf8f01cfea414140de5dae2223...
        assert_eq!(hash_of(b"abc"), "ba7816bf8f01cfea");
        assert!(valid_hash("ba7816bf8f01cfea"));
        assert!(!valid_hash("BA7816BF8F01CFEA"));
        assert!(!valid_hash("../../etc/passwd"));
        assert!(!valid_hash("ba7816bf8f01cfe"));
    }

    #[test]
    fn a_photo_becomes_a_240_square_baseline_jpeg_from_its_middle() {
        // Red on the left and right, green in the middle 480x480.
        let mut photo = RgbaImage::from_pixel(640, 480, Rgba([255, 0, 0, 255]));
        for (x, _, p) in photo.enumerate_pixels_mut() {
            if (80..560).contains(&x) {
                *p = Rgba([0, 255, 0, 255]);
            }
        }
        let made = prepare(&encoded(DynamicImage::ImageRgba8(photo).into_rgb8().into(), ImageFormat::Jpeg), None).unwrap();

        assert_eq!(made.format, PictureFormat::Jpeg);
        assert!(baseline(&made.file));
        let back = image::load_from_memory(&made.file).unwrap().into_rgb8();
        assert_eq!(back.dimensions(), (SIZE, SIZE));
        // The red edges were cropped off.
        let corner = back.get_pixel(0, 0);
        assert!(corner[1] > 200 && corner[0] < 60, "corner is {corner:?}");
    }

    #[test]
    fn a_png_stays_a_png_with_see_through_parts_on_black() {
        let made =
            prepare(&encoded(DynamicImage::ImageRgba8(solid(300, 300, [255, 255, 255, 0])), ImageFormat::Png), None)
                .unwrap();
        assert_eq!(made.format, PictureFormat::Png);
        let back = image::load_from_memory(&made.file).unwrap().into_rgb8();
        assert_eq!(back.dimensions(), (SIZE, SIZE));
        assert_eq!(*back.get_pixel(120, 120), Rgb([0, 0, 0]));
    }

    #[test]
    fn small_pixel_art_is_enlarged_without_blurring() {
        let mut art = solid(2, 2, [255, 0, 0, 255]);
        art.put_pixel(1, 0, Rgba([0, 0, 255, 255]));
        let made = prepare(&encoded(DynamicImage::ImageRgba8(art), ImageFormat::Png), None).unwrap();
        let back = image::load_from_memory(&made.file).unwrap().into_rgb8();
        assert_eq!(*back.get_pixel(119, 0), Rgb([255, 0, 0]));
        assert_eq!(*back.get_pixel(120, 0), Rgb([0, 0, 255]));
    }

    #[test]
    fn a_one_frame_gif_becomes_a_png() {
        let made = prepare(&source_gif(&[solid(100, 100, [0, 0, 255, 255])], 100), None).unwrap();
        assert_eq!(made.format, PictureFormat::Png);
        assert_eq!(made.frames, 1);
    }

    #[test]
    fn an_animated_gif_plays_with_repeats_merged_and_only_changes_stored() {
        let a = solid(120, 120, [0, 0, 0, 255]);
        let mut b = a.clone();
        b.put_pixel(10, 10, Rgba([255, 255, 255, 255]));
        let made = prepare(&source_gif(&[a.clone(), a, b], 100), None).unwrap();

        assert_eq!(made.format, PictureFormat::Gif);
        assert_eq!(made.frames, 2);
        assert_eq!(image::guess_format(&made.file).unwrap(), ImageFormat::Gif);

        // The raw frames, as the board reads them.
        let mut decoder = gif::DecodeOptions::new().read_info(Cursor::new(&made.file)).unwrap();
        assert_eq!((decoder.width(), decoder.height()), (SIZE as u16, SIZE as u16));
        let first = decoder.read_next_frame().unwrap().unwrap().clone();
        assert_eq!((first.width, first.height, first.delay), (240, 240, 20));
        let second = decoder.read_next_frame().unwrap().unwrap().clone();
        // One source pixel is a 2x2 block at 240/120.
        assert_eq!((second.left, second.top, second.width, second.height), (20, 20, 2, 2));
        assert_eq!(second.delay, 10);

        let shown = frames_of(&made.file);
        assert_eq!(shown.len(), 2);
        assert_eq!(*shown[1].buffer().get_pixel(21, 21), Rgba([255, 255, 255, 255]));
    }

    #[test]
    fn an_animation_too_big_for_the_board_loses_frames_until_it_fits() {
        // Noise doesn't compress, so each full frame is ~50 KB.
        let mut seed = 1u32;
        let frames: Vec<(RgbImage, u32)> = (0..8)
            .map(|_| {
                let image = RgbImage::from_fn(SIZE, SIZE, |_, _| {
                    seed = seed.wrapping_mul(1_103_515_245).wrapping_add(12_345);
                    let v = (seed >> 16) as u8;
                    Rgb([v, v.wrapping_mul(7), v.wrapping_mul(13)])
                });
                (image, 100)
            })
            .collect();
        let full = gif(&frames).unwrap().len();

        let made = animated(frames.clone(), full / 3).unwrap();
        assert_eq!(made.format, PictureFormat::Gif);
        assert_eq!(made.frames, 2);
        assert!(made.file.len() <= full / 3);
        // The time the left-out frames showed went to the ones kept.
        let total: u32 = frames_of(&made.file).iter().map(|f| f.delay().numer_denom_ms().0).sum();
        assert_eq!(total, 800);

        assert_eq!(animated(frames, 1000).unwrap_err(), PrepareError::TooBig);
    }

    #[test]
    fn thinning_keeps_evenly_spread_frames_and_the_running_time() {
        let frames: Vec<(RgbImage, u32)> = (0..10u8).map(|i| (RgbImage::from_pixel(1, 1, Rgb([i, 0, 0])), 100)).collect();
        let kept = thin(frames, 4);
        let firsts: Vec<u8> = kept.iter().map(|(image, _)| image.get_pixel(0, 0)[0]).collect();
        assert_eq!(firsts, vec![0, 3, 5, 8]);
        assert_eq!(kept.iter().map(|(_, ms)| ms).sum::<u32>(), 1000);
    }

    #[test]
    fn what_isnt_a_picture_is_refused() {
        assert_eq!(prepare(b"not a picture at all", None).unwrap_err(), PrepareError::NotAPicture);
    }

    /// 400x200: red left half, blue right half.
    fn two_halves() -> Vec<u8> {
        let mut image = RgbaImage::from_pixel(400, 200, Rgba([255, 0, 0, 255]));
        for (x, _, p) in image.enumerate_pixels_mut() {
            if x >= 200 {
                *p = Rgba([0, 0, 255, 255]);
            }
        }
        encoded(DynamicImage::ImageRgba8(image), ImageFormat::Png)
    }

    #[test]
    fn no_crop_is_the_middle_square_and_says_so() {
        let source = two_halves();
        let made = prepare(&source, None).unwrap();
        assert_eq!((made.width, made.height), (400, 200));
        assert_eq!(made.crop, Crop { x: 100.0, y: 0.0, side: 200.0 });
        // Exactly the same file as asking for the middle square.
        assert_eq!(prepare(&source, Some(Crop::middle(400, 200))).unwrap().file, made.file);
    }

    #[test]
    fn a_crop_picks_the_square_used() {
        let made = prepare(&two_halves(), Some(Crop { x: 200.0, y: 0.0, side: 200.0 })).unwrap();
        let back = image::load_from_memory(&made.file).unwrap().into_rgb8();
        assert_eq!(*back.get_pixel(5, 5), Rgb([0, 0, 255]));
        assert_eq!(*back.get_pixel(235, 235), Rgb([0, 0, 255]));
    }

    #[test]
    fn zoomed_out_shows_the_whole_picture_on_black() {
        // The whole 400x200 in a 400 square: the picture fills the middle
        // half, top and bottom quarters black.
        let made = prepare(&two_halves(), Some(Crop { x: 0.0, y: -100.0, side: 400.0 })).unwrap();
        let back = image::load_from_memory(&made.file).unwrap().into_rgb8();
        assert_eq!(*back.get_pixel(60, 20), Rgb([0, 0, 0]));
        assert_eq!(*back.get_pixel(60, 120), Rgb([255, 0, 0]));
        assert_eq!(*back.get_pixel(180, 120), Rgb([0, 0, 255]));
        assert_eq!(*back.get_pixel(180, 220), Rgb([0, 0, 0]));
    }

    #[test]
    fn a_gif_is_cropped_every_frame() {
        let mut a = solid(200, 100, [255, 0, 0, 255]);
        for x in 100..200 {
            for y in 0..100 {
                a.put_pixel(x, y, Rgba([0, 0, 255, 255]));
            }
        }
        let mut b = a.clone();
        b.put_pixel(150, 50, Rgba([255, 255, 255, 255]));
        let made = prepare(&source_gif(&[a, b], 100), Some(Crop { x: 100.0, y: 0.0, side: 100.0 })).unwrap();
        assert_eq!(made.format, PictureFormat::Gif);
        assert_eq!((made.width, made.height), (200, 100));
        let shown = frames_of(&made.file);
        assert_eq!(*shown[0].buffer().get_pixel(10, 10), Rgba([0, 0, 255, 255]));
        assert_eq!(*shown[1].buffer().get_pixel(10, 10), Rgba([0, 0, 255, 255]));
    }

    #[test]
    fn a_crop_off_the_picture_is_refused() {
        let source = two_halves();
        for crop in [
            Crop { x: 400.0, y: 0.0, side: 100.0 },
            Crop { x: -200.0, y: 0.0, side: 100.0 },
            Crop { x: 0.0, y: 0.0, side: 0.5 },
            Crop { x: 0.0, y: 0.0, side: 801.0 },
            Crop { x: f64::NAN, y: 0.0, side: 100.0 },
        ] {
            assert_eq!(prepare(&source, Some(crop)).unwrap_err(), PrepareError::BadCrop, "{crop:?}");
        }
    }
}

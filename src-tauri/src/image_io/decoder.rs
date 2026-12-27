use image::DynamicImage;
use std::path::Path;

use super::exif::{apply_orientation, read_orientation};
use super::raw::{decode_raw, decode_raw_for_export};

pub const STANDARD_EXTS: &[&str] = &["jpg", "jpeg", "png", "webp", "tif", "tiff", "bmp"];
pub const RAW_EXTS: &[&str] = &[
    "dng", "arw", "cr2", "cr3", "nef", "raf", "orf", "rw2", "pef", "srw", "rwl",
];
pub const HEIF_EXTS: &[&str] = &["heic", "heif", "avif"];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ImageKind {
    Standard,
    Raw,
    Heif,
}

pub fn classify_path(path: &Path) -> Option<ImageKind> {
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    if STANDARD_EXTS.contains(&ext.as_str()) {
        Some(ImageKind::Standard)
    } else if RAW_EXTS.contains(&ext.as_str()) {
        Some(ImageKind::Raw)
    } else if HEIF_EXTS.contains(&ext.as_str()) {
        Some(ImageKind::Heif)
    } else {
        None
    }
}

pub fn is_supported_image(path: &Path) -> bool {
    classify_path(path).is_some()
}

/// Decodes any supported image format and applies EXIF orientation ONCE.
/// Note: `decode_raw` (LibRaw) already rotates RAW images upright via `sizes.flip`,
/// so we MUST NOT apply `apply_orientation` a second time on RAW images!
pub fn decode_image(path: &Path) -> Result<DynamicImage, String> {
    let kind = classify_path(path)
        .ok_or_else(|| format!("Định dạng ảnh chưa hỗ trợ: {}", path.display()))?;

    match kind {
        ImageKind::Standard => {
            let orientation = read_orientation(path);
            let img = image::open(path)
                .map_err(|e| format!("Không đọc được ảnh {}: {e}", path.display()))?;
            Ok(apply_orientation(img, orientation))
        }
        ImageKind::Raw => decode_raw(path),
        ImageKind::Heif => {
            Err("Định dạng HEIC/HEIF/AVIF sẽ được bật ở bước decoder plugin tiếp theo".to_string())
        }
    }
}

/// High-fidelity export decoder: matches Viewport's camera color profile & orientation 1:1.
pub fn decode_image_for_export(
    path: &Path,
    max_long_edge: Option<u32>,
) -> Result<DynamicImage, String> {
    let kind = classify_path(path)
        .ok_or_else(|| format!("Định dạng ảnh chưa hỗ trợ: {}", path.display()))?;

    match kind {
        ImageKind::Standard => {
            let orientation = read_orientation(path);
            let img = image::open(path)
                .map_err(|e| format!("Không đọc được ảnh {}: {e}", path.display()))?;
            Ok(apply_orientation(img, orientation))
        }
        ImageKind::Raw => decode_raw_for_export(path, max_long_edge),
        ImageKind::Heif => {
            Err("Định dạng HEIC/HEIF/AVIF sẽ được bật ở bước decoder plugin tiếp theo".to_string())
        }
    }
}

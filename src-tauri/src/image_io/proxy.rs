use image::codecs::jpeg::JpegEncoder;
use image::imageops::FilterType;
use image::DynamicImage;
use lru::LruCache;
use std::fs;
use std::num::NonZeroUsize;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::UNIX_EPOCH;

use super::decoder::{classify_path, decode_image, ImageKind};
use super::exif::{apply_orientation, read_orientation, read_orientation_from_bytes};
use super::raw::{extract_raw_embedded_preview, EmbeddedPreview};

pub const THUMB_MAX_DIM: u32 = 320;
pub const PROXY_MAX_DIM: u32 = 2048;

/// Lightweight two-level cache for 8GB RAM laptops:
/// - RAM LRU: 250 thumbs (~5MB) + 20 proxies (~14MB) -> total image RAM < 25MB
/// - Disk cache (thumbnails only): ~/.cache/lumalite/thumbs/<hash>.jpg (<1ms reload)
pub struct ImageCache {
    thumbs: Mutex<LruCache<String, Vec<u8>>>,
    proxies: Mutex<LruCache<String, Vec<u8>>>,
    thumb_disk_dir: Option<PathBuf>,
}

impl Default for ImageCache {
    fn default() -> Self {
        Self::new(None)
    }
}

impl ImageCache {
    pub fn new(cache_root: Option<PathBuf>) -> Self {
        let thumb_disk_dir = cache_root.map(|root| root.join("thumbs")).and_then(|dir| {
            fs::create_dir_all(&dir).ok()?;
            Some(dir)
        });
        Self {
            thumbs: Mutex::new(LruCache::new(NonZeroUsize::new(250).unwrap())),
            proxies: Mutex::new(LruCache::new(NonZeroUsize::new(20).unwrap())),
            thumb_disk_dir,
        }
    }

    fn thumb_cache_path(&self, path: &Path) -> Option<PathBuf> {
        let dir = self.thumb_disk_dir.as_ref()?;
        let meta = fs::metadata(path).ok()?;
        let len = meta.len();
        let mtime = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_secs())
            .unwrap_or(0);

        // Deterministic FNV-1a 64-bit hash (zero extra crate dependencies)
        let mut hash: u64 = 0xcbf29ce484222325;
        for b in path.to_string_lossy().as_bytes() {
            hash ^= *b as u64;
            hash = hash.wrapping_mul(0x100000001b3);
        }
        for b in len.to_le_bytes() {
            hash ^= b as u64;
            hash = hash.wrapping_mul(0x100000001b3);
        }
        for b in mtime.to_le_bytes() {
            hash ^= b as u64;
            hash = hash.wrapping_mul(0x100000001b3);
        }
        Some(dir.join(format!("{hash:016x}.jpg")))
    }

    pub fn get_or_build_thumbnail(&self, path: &Path) -> Result<Vec<u8>, String> {
        let key = path.to_string_lossy().into_owned();

        // L1: RAM LRU
        if let Ok(mut cache) = self.thumbs.lock() {
            if let Some(bytes) = cache.get(&key) {
                return Ok(bytes.clone());
            }
        }

        // L2: Disk cache (<1ms on SSD, avoids re-reading RAW files)
        let disk_path = self.thumb_cache_path(path);
        if let Some(ref dp) = disk_path {
            if let Ok(bytes) = fs::read(dp) {
                if bytes.len() > 256 {
                    if let Ok(mut cache) = self.thumbs.lock() {
                        cache.put(key, bytes.clone());
                    }
                    return Ok(bytes);
                }
            }
        }

        // L3: Build from RAW embedded preview or standard decoder
        let img = if classify_path(path) == Some(ImageKind::Raw) {
            match extract_raw_embedded_preview(path) {
                Ok(EmbeddedPreview::JpegBytes(bytes)) => {
                    let orient = read_orientation_from_bytes(&bytes)
                        .unwrap_or_else(|| read_orientation(path));
                    let decoded = image::load_from_memory(&bytes)
                        .map_err(|e| format!("Decode JPEG preview nhúng lỗi: {e}"))?;
                    apply_orientation(decoded, orient)
                }
                Ok(EmbeddedPreview::Bitmap(bmp)) => {
                    let orient = read_orientation(path);
                    apply_orientation(bmp, orient)
                }
                Err(_) => decode_image(path)?,
            }
        } else {
            decode_image(path)?
        };

        let thumb = resize_if_needed(img, THUMB_MAX_DIM, true);
        let bytes = encode_jpeg(&thumb, 76)?;

        // Write to disk cache (best-effort)
        if let Some(dp) = disk_path {
            let _ = fs::write(dp, &bytes);
        }

        if let Ok(mut cache) = self.thumbs.lock() {
            cache.put(key, bytes.clone());
        }
        Ok(bytes)
    }

    pub fn get_or_build_proxy(&self, path: &Path) -> Result<Vec<u8>, String> {
        let key = path.to_string_lossy().into_owned();
        if let Ok(mut cache) = self.proxies.lock() {
            if let Some(bytes) = cache.get(&key) {
                return Ok(bytes.clone());
            }
        }

        // Zero-reencode fast path for RAW embedded JPEG (~5-15ms/photo)
        if classify_path(path) == Some(ImageKind::Raw) {
            if let Ok(preview) = extract_raw_embedded_preview(path) {
                match preview {
                    EmbeddedPreview::JpegBytes(bytes) if bytes.len() >= 16_384 => {
                        if let Ok(mut cache) = self.proxies.lock() {
                            cache.put(key, bytes.clone());
                        }
                        return Ok(bytes);
                    }
                    EmbeddedPreview::Bitmap(bmp) if bmp.width().max(bmp.height()) >= 1024 => {
                        let orient = read_orientation(path);
                        let oriented = apply_orientation(bmp, orient);
                        let proxy = resize_if_needed(oriented, PROXY_MAX_DIM, false);
                        let bytes = encode_jpeg(&proxy, 93)?;
                        if let Ok(mut cache) = self.proxies.lock() {
                            cache.put(key, bytes.clone());
                        }
                        return Ok(bytes);
                    }
                    _ => {}
                }
            }
        }

        let img = decode_image(path)?;
        let proxy = resize_if_needed(img, PROXY_MAX_DIM, false);
        let bytes = encode_jpeg(&proxy, 93)?;

        if let Ok(mut cache) = self.proxies.lock() {
            cache.put(key, bytes.clone());
        }
        Ok(bytes)
    }
}

fn encode_jpeg(img: &DynamicImage, quality: u8) -> Result<Vec<u8>, String> {
    let rgb = img.to_rgb8();
    let mut out = Vec::new();
    let mut encoder = JpegEncoder::new_with_quality(&mut out, quality);
    encoder
        .encode_image(&rgb)
        .map_err(|e| format!("Encode JPEG preview lỗi: {e}"))?;
    Ok(out)
}

fn resize_if_needed(img: DynamicImage, max_dim: u32, fast: bool) -> DynamicImage {
    let (w, h) = (img.width(), img.height());
    if w <= max_dim && h <= max_dim {
        return img;
    }
    let filter = if fast {
        FilterType::Triangle
    } else {
        FilterType::Lanczos3
    };
    img.resize(max_dim, max_dim, filter)
}

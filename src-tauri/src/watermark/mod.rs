use image::imageops::FilterType;
use image::{DynamicImage, RgbaImage};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::Path;
use std::sync::Mutex;

/// One image slot in a multi-image event watermark/frame preset (up to 4 slots).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WatermarkSlot {
    pub id: String,
    pub enabled: bool,
    pub image_path: String,
    /// Grid cell 1..=12 (4 columns × 3 rows):
    ///  1  2  3  4
    ///  5  6  7  8
    ///  9 10 11 12
    pub cell: u8,
    /// Width percentage relative to output photo width (2..=100).
    pub size_pct: f32,
    /// Opacity 0..=100.
    pub opacity: f32,
    /// Horizontal margin percentage (0..=40).
    pub inset_h_pct: f32,
    /// Vertical margin percentage (0..=40).
    pub inset_v_pct: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WatermarkConfig {
    pub enabled: bool,
    pub slots: Vec<WatermarkSlot>,
}

/// Pre-decoded watermark PNGs + resized cache shared across a whole batch export.
/// Eliminates redundant PNG decodes and Lanczos3 resizes on 300+ photo batches (~95% faster).
pub struct PreparedWatermarks {
    enabled: bool,
    slots: Vec<(WatermarkSlot, DynamicImage)>,
    resized_cache: Mutex<HashMap<(usize, u32, u32), RgbaImage>>,
}

impl PreparedWatermarks {
    pub fn load(config: &WatermarkConfig) -> Self {
        let mut slots = Vec::new();
        if config.enabled {
            for slot in config.slots.iter().take(4) {
                if !slot.enabled || slot.image_path.trim().is_empty() || slot.opacity <= 0.5 {
                    continue;
                }
                if let Ok(img) = image::open(Path::new(&slot.image_path)) {
                    slots.push((slot.clone(), img));
                }
            }
        }
        Self {
            enabled: config.enabled && !slots.is_empty(),
            slots,
            resized_cache: Mutex::new(HashMap::new()),
        }
    }

    pub fn apply(&self, base: DynamicImage) -> DynamicImage {
        if !self.enabled {
            return base;
        }

        let mut canvas: RgbaImage = base.to_rgba8();
        let (bw, bh) = (canvas.width(), canvas.height());

        for (slot_idx, (slot, wm_img)) in self.slots.iter().enumerate() {
            let target_w = ((slot.size_pct.clamp(2.0, 100.0) / 100.0) * bw as f32)
                .round()
                .max(1.0) as u32;
            let aspect = wm_img.height().max(1) as f32 / wm_img.width().max(1) as f32;
            let target_h = (target_w as f32 * aspect).round().max(1.0) as u32;

            let cache_key = (slot_idx, target_w, target_h);
            let resized = {
                if let Ok(cache) = self.resized_cache.lock() {
                    cache.get(&cache_key).cloned()
                } else {
                    None
                }
            }
            .unwrap_or_else(|| {
                let r = wm_img
                    .resize_exact(target_w, target_h, FilterType::Lanczos3)
                    .to_rgba8();
                if let Ok(mut cache) = self.resized_cache.lock() {
                    if cache.len() < 16 {
                        cache.insert(cache_key, r.clone());
                    }
                }
                r
            });

            let (ox, oy) = cell_position(
                bw,
                bh,
                target_w,
                target_h,
                slot.cell,
                slot.inset_h_pct,
                slot.inset_v_pct,
            );
            let slot_alpha = (slot.opacity / 100.0).clamp(0.0, 1.0);

            for (lx, ly, src_px) in resized.enumerate_pixels() {
                let dx = ox + lx as i64;
                let dy = oy + ly as i64;
                if dx < 0 || dy < 0 || dx >= bw as i64 || dy >= bh as i64 {
                    continue;
                }
                let sa = (src_px[3] as f32 / 255.0) * slot_alpha;
                if sa <= 0.002 {
                    continue;
                }
                let dst = canvas.get_pixel_mut(dx as u32, dy as u32);
                let inv = 1.0 - sa;
                dst[0] = (src_px[0] as f32 * sa + dst[0] as f32 * inv).round() as u8;
                dst[1] = (src_px[1] as f32 * sa + dst[1] as f32 * inv).round() as u8;
                dst[2] = (src_px[2] as f32 * sa + dst[2] as f32 * inv).round() as u8;
                dst[3] = 255;
            }
        }

        DynamicImage::ImageRgba8(canvas)
    }
}

fn cell_position(
    base_w: u32,
    base_h: u32,
    wm_w: u32,
    wm_h: u32,
    cell: u8,
    inset_h_pct: f32,
    inset_v_pct: f32,
) -> (i64, i64) {
    let idx = cell.clamp(1, 12) - 1;
    let col = (idx % 4) as i64;
    let row = (idx / 4) as i64;

    let pad_x = ((inset_h_pct.clamp(0.0, 40.0) / 100.0) * base_w as f32).round() as i64;
    let pad_y = ((inset_v_pct.clamp(0.0, 40.0) / 100.0) * base_h as f32).round() as i64;
    let usable_w = (base_w as i64 - pad_x * 2).max(1);
    let usable_h = (base_h as i64 - pad_y * 2).max(1);

    let cell_w = usable_w as f32 / 4.0;
    let cell_h = usable_h as f32 / 3.0;
    let center_x = pad_x as f32 + cell_w * (col as f32 + 0.5);
    let center_y = pad_y as f32 + cell_h * (row as f32 + 0.5);

    let x = match col {
        0 => pad_x,
        3 => (base_w as i64 - pad_x - wm_w as i64).max(0),
        _ => (center_x - wm_w as f32 * 0.5).round() as i64,
    };
    let y = match row {
        0 => pad_y,
        2 => (base_h as i64 - pad_y - wm_h as i64).max(0),
        _ => (center_y - wm_h as f32 * 0.5).round() as i64,
    };

    (x, y)
}

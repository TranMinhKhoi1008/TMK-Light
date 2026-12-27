use serde::Serialize;
use std::fs;
use std::path::Path;

use super::schema::AdjustmentState;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CubeLutData {
    pub size: usize,
    /// Packed RGBA bytes laid out as a 2D strip (width = size*size, height = size).
    /// B changes slowest (y = b), G middle (row block), R fastest (x = b*size + r).
    pub rgba: Vec<u8>,
}

/// Reads header metadata from a `.cube` 3D LUT file.
pub fn parse_cube_metadata(path: &Path) -> Result<(String, AdjustmentState), String> {
    let src = fs::read_to_string(path)
        .map_err(|e| format!("Không đọc được file .cube {}: {e}", path.display()))?;

    let mut title: Option<String> = None;
    let mut size: Option<usize> = None;

    for line in src.lines().take(60) {
        let trimmed = line.trim();
        if let Some(rest) = trimmed.strip_prefix("TITLE") {
            let t = rest.trim().trim_matches('"').to_string();
            if !t.is_empty() {
                title = Some(t);
            }
        } else if let Some(rest) = trimmed.strip_prefix("LUT_3D_SIZE") {
            size = rest.trim().parse::<usize>().ok();
        }
    }

    if size.is_none() {
        return Err("File .cube thiếu LUT_3D_SIZE hợp lệ".to_string());
    }

    let name = title.unwrap_or_else(|| {
        path.file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("3D LUT")
            .to_string()
    });

    Ok((name, AdjustmentState::default()))
}

/// Parses full 3D LUT RGB triplets from a `.cube` file into a GPU-ready 2D atlas `(N*N × N RGBA8)`.
pub fn load_cube_lut(path: &Path) -> Result<CubeLutData, String> {
    let src = fs::read_to_string(path)
        .map_err(|e| format!("Không đọc được file .cube {}: {e}", path.display()))?;

    let mut size: usize = 0;
    let mut entries: Vec<[u8; 3]> = Vec::new();

    for raw_line in src.lines() {
        let line = raw_line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        if let Some(rest) = line.strip_prefix("LUT_3D_SIZE") {
            size = rest
                .trim()
                .parse::<usize>()
                .map_err(|_| "LUT_3D_SIZE không hợp lệ".to_string())?;
            if !(2..=65).contains(&size) {
                return Err(format!("Kích thước LUT_3D_SIZE={size} ngoài phạm vi hỗ trợ (2..65)"));
            }
            entries.reserve(size * size * size);
            continue;
        }
        if line.starts_with("TITLE")
            || line.starts_with("DOMAIN_MIN")
            || line.starts_with("DOMAIN_MAX")
            || line.starts_with("LUT_1D_SIZE")
        {
            continue;
        }

        let mut parts = line.split_whitespace();
        if let (Some(rs), Some(gs), Some(bs)) = (parts.next(), parts.next(), parts.next()) {
            if let (Ok(r), Ok(g), Ok(b)) = (rs.parse::<f32>(), gs.parse::<f32>(), bs.parse::<f32>())
            {
                entries.push([
                    (r.clamp(0.0, 1.0) * 255.0).round() as u8,
                    (g.clamp(0.0, 1.0) * 255.0).round() as u8,
                    (b.clamp(0.0, 1.0) * 255.0).round() as u8,
                ]);
            }
        }
    }

    if size == 0 || entries.len() < size * size * size {
        return Err(format!(
            "File .cube không đủ dữ liệu ({} / {} điểm)",
            entries.len(),
            size * size * size
        ));
    }

    // Standard .cube order: R fastest, G middle, B slowest.
    // Pack into 2D strip of width (size * size), height (size):
    //   pixel(x = b * size + r, y = g) = entries[b * size * size + g * size + r]
    let width = size * size;
    let height = size;
    let mut rgba = vec![255u8; width * height * 4];
    for b in 0..size {
        for g in 0..size {
            for r in 0..size {
                let src_idx = (b * size * size) + (g * size) + r;
                let dst_x = b * size + r;
                let dst_y = g;
                let dst_idx = (dst_y * width + dst_x) * 4;
                let rgb = entries[src_idx];
                rgba[dst_idx] = rgb[0];
                rgba[dst_idx + 1] = rgb[1];
                rgba[dst_idx + 2] = rgb[2];
                rgba[dst_idx + 3] = 255;
            }
        }
    }

    Ok(CubeLutData { size, rgba })
}

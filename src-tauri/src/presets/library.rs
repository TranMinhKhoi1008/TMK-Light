use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use super::cube_parser::parse_cube_metadata;
use super::lrtemplate_parser::parse_lrtemplate_preset;
use super::schema::{AdjustmentState, ImportedPreset};
use super::xmp_parser::parse_xmp_preset;

const PRESET_EXTS: &[&str] = &["xmp", "dng", "lrtemplate", "cube"];

pub fn is_preset_file(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|s| PRESET_EXTS.contains(&s.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

pub fn parse_preset_file(path: &Path, group: &str) -> Result<ImportedPreset, String> {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();

    let (name, adjustments) = match ext.as_str() {
        "xmp" | "dng" => parse_xmp_preset(path)?,
        "lrtemplate" => parse_lrtemplate_preset(path)?,
        "cube" => parse_cube_metadata(path)?,
        _ => return Err(format!("Định dạng preset chưa hỗ trợ: .{ext}")),
    };

    let source_path = path.to_string_lossy().into_owned();
    let id = format!("{:016x}", fnv1a(source_path.as_bytes()));

    Ok(ImportedPreset {
        id,
        name,
        format: ext,
        source_path,
        group: group.to_string(),
        adjustments,
    })
}

fn fnv1a(bytes: &[u8]) -> u64 {
    let mut h: u64 = 0xcbf29ce484222325;
    for b in bytes {
        h ^= *b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    h
}

fn hash_f32(h: &mut u64, v: f32) {
    // Round to 2 decimal places so floating-point formatting noise doesn't break dedup
    let q = (v * 100.0).round() as i32;
    for b in q.to_le_bytes() {
        *h ^= b as u64;
        *h = h.wrapping_mul(0x100000001b3);
    }
}

fn adjustment_fingerprint(a: &AdjustmentState) -> u64 {
    let mut h: u64 = 0xcbf29ce484222325;
    for v in [
        a.temp,
        a.tint,
        a.exposure,
        a.contrast,
        a.highlights,
        a.shadows,
        a.whites,
        a.blacks,
        a.texture,
        a.clarity,
        a.dehaze,
        a.vibrance,
        a.saturation,
        a.curve.parametric_highlights,
        a.curve.parametric_lights,
        a.curve.parametric_darks,
        a.curve.parametric_shadows,
        a.grading.shadows.hue,
        a.grading.shadows.sat,
        a.grading.shadows.lum,
        a.grading.midtones.hue,
        a.grading.midtones.sat,
        a.grading.midtones.lum,
        a.grading.highlights.hue,
        a.grading.highlights.sat,
        a.grading.highlights.lum,
        a.grading.global.hue,
        a.grading.global.sat,
        a.grading.global.lum,
        a.grading.blending,
        a.grading.balance,
        a.calibration.shadow_tint,
        a.calibration.red_hue,
        a.calibration.red_sat,
        a.calibration.green_hue,
        a.calibration.green_sat,
        a.calibration.blue_hue,
        a.calibration.blue_sat,
        a.detail.sharpen_amount,
        a.detail.sharpen_radius,
        a.detail.noise_luma,
        a.detail.noise_color,
        a.effects.vignette_amount,
        a.effects.vignette_midpoint,
        a.effects.vignette_roundness,
        a.effects.vignette_feather,
        a.effects.grain_amount,
        a.effects.grain_size,
        a.effects.grain_roughness,
        a.lut_amount.unwrap_or(100.0),
    ] {
        hash_f32(&mut h, v);
    }
    for ch in [
        &a.hsl.red,
        &a.hsl.orange,
        &a.hsl.yellow,
        &a.hsl.green,
        &a.hsl.aqua,
        &a.hsl.blue,
        &a.hsl.purple,
        &a.hsl.magenta,
    ] {
        hash_f32(&mut h, ch.hue);
        hash_f32(&mut h, ch.sat);
        hash_f32(&mut h, ch.lum);
    }
    for curve in [&a.curve.rgb, &a.curve.red, &a.curve.green, &a.curve.blue] {
        hash_f32(&mut h, curve.len() as f32);
        for pt in curve {
            hash_f32(&mut h, pt[0]);
            hash_f32(&mut h, pt[1]);
        }
    }
    if let Some(lp) = &a.lut_path {
        for b in lp.as_bytes() {
            h ^= *b as u64;
            h = h.wrapping_mul(0x100000001b3);
        }
    }
    h
}

/// Manages global preset storage (`app_data_dir/presets/`) and watched preset folders
/// so presets remain available across EVERY photo folder/catalog you open.
pub struct PresetLibrary {
    global_dir: PathBuf,
    bundled_dirs: Vec<PathBuf>,
    folders_config: PathBuf,
    watched_folders: Mutex<Vec<PathBuf>>,
}

impl PresetLibrary {
    pub fn new(app_data_dir: PathBuf, bundled_dirs: Vec<PathBuf>) -> Self {
        let global_dir = app_data_dir.join("presets");
        let _ = fs::create_dir_all(&global_dir);
        let folders_config = app_data_dir.join("preset_folders.json");

        let watched = fs::read_to_string(&folders_config)
            .ok()
            .and_then(|raw| serde_json::from_str::<Vec<String>>(&raw).ok())
            .map(|list| list.into_iter().map(PathBuf::from).collect())
            .unwrap_or_default();

        Self {
            global_dir,
            bundled_dirs,
            folders_config,
            watched_folders: Mutex::new(watched),
        }
    }

    fn persist_folders(&self, list: &[PathBuf]) {
        let strings: Vec<String> = list
            .iter()
            .map(|p| p.to_string_lossy().into_owned())
            .collect();
        if let Ok(json) = serde_json::to_string_pretty(&strings) {
            let _ = fs::write(&self.folders_config, json);
        }
    }

    pub fn global_dir_str(&self) -> String {
        self.global_dir.to_string_lossy().into_owned()
    }

    pub fn list_watched_folders(&self) -> Vec<String> {
        self.watched_folders
            .lock()
            .map(|list| {
                list.iter()
                    .map(|p| p.to_string_lossy().into_owned())
                    .collect()
            })
            .unwrap_or_default()
    }

    pub fn add_watched_folder(&self, folder_path: &str) -> Result<Vec<String>, String> {
        let path = PathBuf::from(folder_path);
        if !path.is_dir() {
            return Err(format!("Không phải thư mục hợp lệ: {folder_path}"));
        }
        let mut list = self
            .watched_folders
            .lock()
            .map_err(|_| "Lỗi khóa danh sách folder".to_string())?;
        if !list.iter().any(|p| p == &path) {
            list.push(path);
            self.persist_folders(&list);
        }
        Ok(list
            .iter()
            .map(|p| p.to_string_lossy().into_owned())
            .collect())
    }

    pub fn remove_watched_folder(&self, folder_path: &str) -> Vec<String> {
        let target = PathBuf::from(folder_path);
        if let Ok(mut list) = self.watched_folders.lock() {
            list.retain(|p| p != &target);
            self.persist_folders(&list);
            return list
                .iter()
                .map(|p| p.to_string_lossy().into_owned())
                .collect();
        }
        Vec::new()
    }

    /// Copies imported preset files into the global preset dir so they persist everywhere.
    pub fn import_files(&self, paths: &[String]) -> Result<Vec<ImportedPreset>, String> {
        let mut imported = Vec::new();
        for raw in paths {
            let src = PathBuf::from(raw);
            if !src.is_file() || !is_preset_file(&src) {
                continue;
            }
            let file_name = src
                .file_name()
                .ok_or_else(|| format!("Tên file không hợp lệ: {raw}"))?;
            let dst = self.global_dir.join(file_name);
            fs::copy(&src, &dst)
                .map_err(|e| format!("Không copy được preset {}: {e}", src.display()))?;
            if let Ok(preset) = parse_preset_file(&dst, "Thư viện") {
                imported.push(preset);
            }
        }
        Ok(imported)
    }

    pub fn delete_global_preset(&self, source_path: &str) -> Result<(), String> {
        let path = PathBuf::from(source_path);
        if path.starts_with(&self.global_dir) && path.is_file() {
            fs::remove_file(&path)
                .map_err(|e| format!("Không xóa được preset: {e}"))?;
        }
        Ok(())
    }

    fn scan_dir(dir: &Path, group: &str, xmp_only: bool, out: &mut Vec<ImportedPreset>) {
        let Ok(entries) = fs::read_dir(dir) else {
            return;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            if xmp_only {
                let is_xmp = path
                    .extension()
                    .and_then(|e| e.to_str())
                    .map(|s| s.eq_ignore_ascii_case("xmp"))
                    .unwrap_or(false);
                let is_tmk = path
                    .file_name()
                    .and_then(|n| n.to_str())
                    .map(|n| n.starts_with("TMK - "))
                    .unwrap_or(false);
                if !is_xmp || !is_tmk {
                    continue;
                }
            } else if !is_preset_file(&path) {
                continue;
            }
            if let Ok(preset) = parse_preset_file(&path, group) {
                out.push(preset);
            }
        }
    }

    pub fn list_all(&self) -> Vec<ImportedPreset> {
        let mut results = Vec::new();

        // 1. Bundled default presets shipped inside the app (strictly .xmp only, deduplicated)
        for dir in &self.bundled_dirs {
            if dir.is_dir() {
                Self::scan_dir(dir, "Mặc định", true, &mut results);
                if !results.is_empty() {
                    break;
                }
            }
        }

        // 2. Global user-imported presets
        Self::scan_dir(&self.global_dir, "Thư viện", false, &mut results);

        // 3. User-attached watched folders
        let watched: Vec<PathBuf> = self
            .watched_folders
            .lock()
            .map(|l| l.clone())
            .unwrap_or_default();
        for folder in watched {
            let group_name = folder
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("Folder chung")
                .to_string();
            Self::scan_dir(&folder, &group_name, false, &mut results);
        }

        results.sort_by(|a, b| {
            let group_rank = |g: &str| match g {
                "Mặc định" => 0,
                "Thư viện" => 1,
                _ => 2,
            };
            group_rank(&a.group)
                .cmp(&group_rank(&b.group))
                .then_with(|| a.group.cmp(&b.group))
                .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
        });
        // Global round-robin deduplication across ALL groups:
        // drop duplicates matching either normalized display name OR exact parsed color fingerprint.
        let mut seen_names = std::collections::HashSet::new();
        let mut seen_fingerprints = std::collections::HashSet::new();
        results.retain(|p| {
            let name_key = p.name.trim().to_lowercase();
            let fp = adjustment_fingerprint(&p.adjustments);
            let name_ok = seen_names.insert(name_key);
            let fp_ok = seen_fingerprints.insert(fp);
            name_ok && fp_ok
        });
        results
    }
}

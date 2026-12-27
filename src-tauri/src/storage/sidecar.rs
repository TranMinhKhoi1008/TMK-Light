use std::fs;
use std::path::{Path, PathBuf};

use crate::presets::schema::AdjustmentState;

fn sidecar_path_for(photo_path: &Path) -> PathBuf {
    let mut name = photo_path
        .file_name()
        .map(|n| n.to_os_string())
        .unwrap_or_default();
    name.push(".lumalite.json");
    photo_path.with_file_name(name)
}

pub fn save_sidecar(photo_path: &str, adj: &AdjustmentState) -> Result<(), String> {
    let path = sidecar_path_for(Path::new(photo_path));
    let json = serde_json::to_string_pretty(adj)
        .map_err(|e| format!("Serialize sidecar lỗi: {e}"))?;
    fs::write(&path, json)
        .map_err(|e| format!("Không ghi được sidecar {}: {e}", path.display()))
}

pub fn load_sidecar(photo_path: &str) -> Option<AdjustmentState> {
    let path = sidecar_path_for(Path::new(photo_path));
    let raw = fs::read_to_string(path).ok()?;
    serde_json::from_str(&raw).ok()
}

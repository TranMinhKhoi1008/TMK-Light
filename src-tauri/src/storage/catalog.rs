use std::fs;
use std::path::{Path, PathBuf};

/// Atomic catalog writer: writes to a `.tmp` file then renames over the target
/// so a sudden power cut or crash mid-write NEVER corrupts the saved catalog.
fn catalog_file_path(catalog_dir: &Path, photo_folder: &str) -> PathBuf {
    let mut hash: u64 = 0xcbf29ce484222325;
    for b in photo_folder.as_bytes() {
        hash ^= *b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    catalog_dir.join(format!("tmk_catalog_{hash:016x}.json"))
}

pub fn save_catalog_snapshot(
    catalog_dir: &str,
    photo_folder: &str,
    json_payload: &str,
) -> Result<String, String> {
    let dir = PathBuf::from(catalog_dir);
    fs::create_dir_all(&dir)
        .map_err(|e| format!("Không tạo được thư mục Catalog {}: {e}", dir.display()))?;

    let target = catalog_file_path(&dir, photo_folder);
    let tmp = target.with_extension("json.tmp");

    fs::write(&tmp, json_payload)
        .map_err(|e| format!("Không ghi được file tạm catalog: {e}"))?;
    fs::rename(&tmp, &target)
        .map_err(|e| format!("Không đổi tên atomic catalog: {e}"))?;

    Ok(target.to_string_lossy().into_owned())
}

pub fn load_catalog_snapshot(catalog_dir: &str, photo_folder: &str) -> Option<String> {
    let target = catalog_file_path(Path::new(catalog_dir), photo_folder);
    fs::read_to_string(target).ok()
}

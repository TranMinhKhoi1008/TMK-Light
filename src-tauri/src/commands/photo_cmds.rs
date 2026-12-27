use serde::Serialize;
use std::fs;
use std::path::PathBuf;
use std::sync::Arc;
use tauri::ipc::Response;
use tauri::State;

use crate::image_io::{classify_path, ImageCache, ImageKind};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PhotoEntry {
    pub path: String,
    pub file_name: String,
    pub extension: String,
    pub is_raw: bool,
    pub size_bytes: u64,
}

#[tauri::command]
pub async fn open_folder(folder_path: String) -> Result<Vec<PhotoEntry>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dir = PathBuf::from(&folder_path);
        if !dir.is_dir() {
            return Err(format!("Không phải thư mục hợp lệ: {folder_path}"));
        }

        let read_dir = fs::read_dir(&dir)
            .map_err(|e| format!("Không đọc được thư mục {folder_path}: {e}"))?;

        let mut entries = Vec::new();
        for item in read_dir.flatten() {
            let path = item.path();
            if !path.is_file() {
                continue;
            }
            let Some(kind) = classify_path(&path) else {
                continue;
            };
            let file_name = path
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or_default()
                .to_string();
            let extension = path
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or_default()
                .to_ascii_lowercase();
            let size_bytes = item.metadata().map(|m| m.len()).unwrap_or(0);

            entries.push(PhotoEntry {
                path: path.to_string_lossy().into_owned(),
                file_name,
                extension,
                is_raw: kind == ImageKind::Raw,
                size_bytes,
            });
        }

        entries.sort_by(|a, b| a.file_name.to_lowercase().cmp(&b.file_name.to_lowercase()));
        Ok(entries)
    })
    .await
    .map_err(|e| format!("Tác vụ mở thư mục lỗi: {e}"))?
}

#[tauri::command]
pub async fn load_thumbnail(
    path: String,
    cache: State<'_, Arc<ImageCache>>,
) -> Result<Response, String> {
    let cache = Arc::clone(cache.inner());
    let bytes = tauri::async_runtime::spawn_blocking(move || {
        let p = PathBuf::from(path);
        cache.get_or_build_thumbnail(&p)
    })
    .await
    .map_err(|e| format!("Tác vụ thumbnail lỗi: {e}"))??;
    Ok(Response::new(bytes))
}

#[tauri::command]
pub async fn load_proxy(
    path: String,
    cache: State<'_, Arc<ImageCache>>,
) -> Result<Response, String> {
    let cache = Arc::clone(cache.inner());
    let bytes = tauri::async_runtime::spawn_blocking(move || {
        let p = PathBuf::from(path);
        cache.get_or_build_proxy(&p)
    })
    .await
    .map_err(|e| format!("Tác vụ proxy lỗi: {e}"))??;
    Ok(Response::new(bytes))
}

#[tauri::command]
pub async fn delete_photo_files(paths: Vec<String>) -> Result<usize, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut deleted = 0usize;
        for raw in paths {
            let p = PathBuf::from(&raw);
            if p.is_file() {
                fs::remove_file(&p)
                    .map_err(|e| format!("Không xóa được {}: {e}", p.display()))?;
                deleted += 1;

                // Remove companion sidecar `.lumalite.json` if present
                let mut sc_name = p.file_name().map(|n| n.to_os_string()).unwrap_or_default();
                sc_name.push(".lumalite.json");
                let sc_path = p.with_file_name(sc_name);
                if sc_path.is_file() {
                    let _ = fs::remove_file(sc_path);
                }
            }
        }
        Ok(deleted)
    })
    .await
    .map_err(|e| format!("Tác vụ xóa file lỗi: {e}"))?
}

use std::sync::Arc;
use tauri::State;

use crate::presets::{ImportedPreset, PresetLibrary};

#[tauri::command]
pub async fn list_imported_presets(
    lib: State<'_, Arc<PresetLibrary>>,
) -> Result<Vec<ImportedPreset>, String> {
    let lib = Arc::clone(lib.inner());
    tauri::async_runtime::spawn_blocking(move || lib.list_all())
        .await
        .map_err(|e| format!("Quét thư viện preset lỗi: {e}"))
}

#[tauri::command]
pub async fn import_preset_files(
    paths: Vec<String>,
    lib: State<'_, Arc<PresetLibrary>>,
) -> Result<Vec<ImportedPreset>, String> {
    let lib = Arc::clone(lib.inner());
    tauri::async_runtime::spawn_blocking(move || lib.import_files(&paths))
        .await
        .map_err(|e| format!("Import preset lỗi: {e}"))?
}

#[tauri::command]
pub async fn delete_imported_preset(
    source_path: String,
    lib: State<'_, Arc<PresetLibrary>>,
) -> Result<(), String> {
    let lib = Arc::clone(lib.inner());
    tauri::async_runtime::spawn_blocking(move || lib.delete_global_preset(&source_path))
        .await
        .map_err(|e| format!("Xóa preset lỗi: {e}"))?
}

#[tauri::command]
pub fn list_watched_preset_folders(lib: State<'_, Arc<PresetLibrary>>) -> Vec<String> {
    lib.list_watched_folders()
}

#[tauri::command]
pub fn add_watched_preset_folder(
    folder_path: String,
    lib: State<'_, Arc<PresetLibrary>>,
) -> Result<Vec<String>, String> {
    lib.add_watched_folder(&folder_path)
}

#[tauri::command]
pub fn remove_watched_preset_folder(
    folder_path: String,
    lib: State<'_, Arc<PresetLibrary>>,
) -> Vec<String> {
    lib.remove_watched_folder(&folder_path)
}

#[tauri::command]
pub fn get_global_preset_dir(lib: State<'_, Arc<PresetLibrary>>) -> String {
    lib.global_dir_str()
}

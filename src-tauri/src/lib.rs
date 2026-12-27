pub mod color;
pub mod commands;
pub mod export;
pub mod image_io;
pub mod presets;
pub mod storage;
pub mod watermark;

use commands::export_cmds::{
    cancel_export, export_batch, load_catalog_snapshot, load_cube_lut, load_photo_sidecar,
    load_watermark_preview, save_catalog_snapshot, save_photo_sidecar, ExportCancelState,
};
use commands::photo_cmds::{delete_photo_files, load_proxy, load_thumbnail, open_folder};
use commands::preset_cmds::{
    add_watched_preset_folder, delete_imported_preset, get_global_preset_dir,
    import_preset_files, list_imported_presets, list_watched_preset_folders,
    remove_watched_preset_folder,
};
use image_io::ImageCache;
use presets::PresetLibrary;
use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::Arc;
use tauri::Manager;

#[tauri::command]
fn ping() -> &'static str {
    "pong"
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(ExportCancelState(Arc::new(AtomicBool::new(false))))
        .setup(|app| {
            let cache_dir = app.path().app_cache_dir().ok();
            app.manage(Arc::new(ImageCache::new(cache_dir)));

            let data_dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| PathBuf::from("."));

            let mut bundled_dirs = Vec::new();
            if let Ok(res_dir) = app.path().resource_dir() {
                bundled_dirs.push(res_dir.join("_up_").join("presets").join("default"));
                bundled_dirs.push(res_dir.join("presets").join("default"));
                bundled_dirs.push(res_dir.join("default"));
            }
            if let Ok(exe_path) = std::env::current_exe() {
                if let Some(exe_dir) = exe_path.parent() {
                    bundled_dirs.push(exe_dir.join("presets").join("default"));
                }
            }
            bundled_dirs.push(PathBuf::from("presets/default"));
            bundled_dirs.push(PathBuf::from("../presets/default"));
            bundled_dirs.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../presets/default"));

            app.manage(Arc::new(PresetLibrary::new(data_dir, bundled_dirs)));
            Ok(())
        })
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![
            ping,
            open_folder,
            load_thumbnail,
            load_proxy,
            delete_photo_files,
            list_imported_presets,
            import_preset_files,
            delete_imported_preset,
            list_watched_preset_folders,
            add_watched_preset_folder,
            remove_watched_preset_folder,
            get_global_preset_dir,
            export_batch,
            cancel_export,
            load_watermark_preview,
            load_cube_lut,
            save_photo_sidecar,
            load_photo_sidecar,
            save_catalog_snapshot,
            load_catalog_snapshot
        ])
        .run(tauri::generate_context!())
        .expect("error while running TMK Light");
}

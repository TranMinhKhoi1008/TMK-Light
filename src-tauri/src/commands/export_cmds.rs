use image::imageops::FilterType;
use image::ImageFormat;
use std::io::Cursor;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tauri::ipc::Response;
use tauri::{AppHandle, State};

use crate::export::{run_batch_export, ExportRequest, ExportSummary};
use crate::presets::cube_parser::{load_cube_lut as parse_cube_lut_data, CubeLutData};
use crate::presets::schema::AdjustmentState;
use crate::storage::{catalog, sidecar};

pub struct ExportCancelState(pub Arc<AtomicBool>);

#[tauri::command]
pub async fn export_batch(
    app: AppHandle,
    request: ExportRequest,
    cancel_state: State<'_, ExportCancelState>,
) -> Result<ExportSummary, String> {
    let flag = Arc::clone(&cancel_state.0);
    tauri::async_runtime::spawn_blocking(move || run_batch_export(&app, request, &flag))
        .await
        .map_err(|e| format!("Tác vụ export lỗi: {e}"))?
}

#[tauri::command]
pub fn cancel_export(cancel_state: State<'_, ExportCancelState>) {
    cancel_state.0.store(true, Ordering::SeqCst);
}

#[tauri::command]
pub async fn load_watermark_preview(path: String) -> Result<Response, String> {
    let bytes = tauri::async_runtime::spawn_blocking(move || -> Result<Vec<u8>, String> {
        let p = PathBuf::from(&path);
        let img = image::open(&p).map_err(|e| format!("Không đọc được ảnh watermark: {e}"))?;
        let scaled = if img.width() > 640 || img.height() > 640 {
            img.resize(640, 640, FilterType::Triangle)
        } else {
            img
        };
        let mut out = Cursor::new(Vec::new());
        scaled
            .write_to(&mut out, ImageFormat::Png)
            .map_err(|e| format!("Encode preview watermark lỗi: {e}"))?;
        Ok(out.into_inner())
    })
    .await
    .map_err(|e| format!("Tác vụ watermark preview lỗi: {e}"))??;
    Ok(Response::new(bytes))
}

#[tauri::command]
pub async fn load_cube_lut(path: String) -> Result<CubeLutData, String> {
    tauri::async_runtime::spawn_blocking(move || parse_cube_lut_data(&PathBuf::from(path)))
        .await
        .map_err(|e| format!("Nạp .cube LUT lỗi: {e}"))?
}

#[tauri::command]
pub async fn save_photo_sidecar(path: String, adjustments: AdjustmentState) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || sidecar::save_sidecar(&path, &adjustments))
        .await
        .map_err(|e| format!("Lưu sidecar lỗi: {e}"))?
}

#[tauri::command]
pub async fn load_photo_sidecar(path: String) -> Result<Option<AdjustmentState>, String> {
    tauri::async_runtime::spawn_blocking(move || sidecar::load_sidecar(&path))
        .await
        .map_err(|e| format!("Đọc sidecar lỗi: {e}"))
}

#[tauri::command]
pub async fn save_catalog_snapshot(
    catalog_dir: String,
    photo_folder: String,
    payload: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        catalog::save_catalog_snapshot(&catalog_dir, &photo_folder, &payload)
    })
    .await
    .map_err(|e| format!("Lưu catalog lỗi: {e}"))?
}

#[tauri::command]
pub async fn load_catalog_snapshot(
    catalog_dir: String,
    photo_folder: String,
) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        catalog::load_catalog_snapshot(&catalog_dir, &photo_folder)
    })
    .await
    .map_err(|e| format!("Đọc catalog lỗi: {e}"))
}

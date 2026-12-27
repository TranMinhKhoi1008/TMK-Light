import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type { AdjustmentState } from "../types/adjustments";
import type { PhotoEntry } from "../types/photo";
import type { ImportedPreset } from "../types/preset";
import type { WatermarkConfig } from "../types/watermark";

export async function pickPhotoFolder(): Promise<string | null> {
  const selected = await open({
    directory: true,
    multiple: false,
    title: "Chọn thư mục ảnh",
  });
  return typeof selected === "string" ? selected : null;
}

export async function pickPresetFiles(): Promise<string[]> {
  const selected = await open({
    directory: false,
    multiple: true,
    title: "Chọn file màu (.xmp, .dng, .lrtemplate, .cube)",
    filters: [
      {
        name: "Preset Files",
        extensions: ["xmp", "dng", "lrtemplate", "cube"],
      },
    ],
  });
  if (!selected) return [];
  return Array.isArray(selected) ? selected : [selected];
}

export async function pickPresetFolder(): Promise<string | null> {
  const selected = await open({
    directory: true,
    multiple: false,
    title: "Chọn thư mục Preset chung (Watched Folder)",
  });
  return typeof selected === "string" ? selected : null;
}

export async function openFolder(folderPath: string): Promise<PhotoEntry[]> {
  return invoke<PhotoEntry[]>("open_folder", { folderPath });
}

function bytesToObjectUrl(raw: ArrayBuffer | Uint8Array): string {
  const bytes = raw instanceof Uint8Array ? new Uint8Array(raw) : new Uint8Array(raw);
  const blob = new Blob([bytes], { type: "image/jpeg" });
  return URL.createObjectURL(blob);
}

export async function loadThumbnailUrl(path: string): Promise<string> {
  const raw = await invoke<ArrayBuffer>("load_thumbnail", { path });
  return bytesToObjectUrl(raw);
}

export async function loadProxyUrl(path: string): Promise<string> {
  const raw = await invoke<ArrayBuffer>("load_proxy", { path });
  return bytesToObjectUrl(raw);
}

export async function deletePhotoFiles(paths: string[]): Promise<number> {
  return invoke<number>("delete_photo_files", { paths });
}

// ---------- M3: Global Preset Library & Watched Folders ----------
export async function listImportedPresets(): Promise<ImportedPreset[]> {
  return invoke<ImportedPreset[]>("list_imported_presets");
}

export async function importPresetFiles(paths: string[]): Promise<ImportedPreset[]> {
  return invoke<ImportedPreset[]>("import_preset_files", { paths });
}

export async function deleteImportedPreset(sourcePath: string): Promise<void> {
  return invoke<void>("delete_imported_preset", { sourcePath });
}

export async function listWatchedPresetFolders(): Promise<string[]> {
  return invoke<string[]>("list_watched_preset_folders");
}

export async function addWatchedPresetFolder(folderPath: string): Promise<string[]> {
  return invoke<string[]>("add_watched_preset_folder", { folderPath });
}

export async function removeWatchedPresetFolder(folderPath: string): Promise<string[]> {
  return invoke<string[]>("remove_watched_preset_folder", { folderPath });
}

// ---------- M4: Export, Multi-Image Watermark & Sidecar ----------
export async function pickWatermarkImage(): Promise<string | null> {
  const selected = await open({
    directory: false,
    multiple: false,
    title: "Chọn ảnh Watermark / Logo / Khung (PNG nền trong suốt)",
    filters: [{ name: "Image", extensions: ["png", "webp", "jpg", "jpeg"] }],
  });
  return typeof selected === "string" ? selected : null;
}

export async function pickExportFolder(): Promise<string | null> {
  const selected = await open({
    directory: true,
    multiple: false,
    title: "Chọn thư mục xuất ảnh",
  });
  return typeof selected === "string" ? selected : null;
}

export async function loadWatermarkPreviewUrl(path: string): Promise<string> {
  const raw = await invoke<ArrayBuffer>("load_watermark_preview", { path });
  const bytes = raw instanceof Uint8Array ? new Uint8Array(raw) : new Uint8Array(raw);
  const blob = new Blob([bytes], { type: "image/png" });
  return URL.createObjectURL(blob);
}

export type ExportNamingMode =
  | "original"
  | "rename-seq"
  | "rename-seq-orig"
  | "rename-seq-of-total";

export interface ExportRequestPayload {
  items: Array<{ path: string; adjustments: AdjustmentState }>;
  outputDir: string;
  format: "jpeg" | "png" | "webp" | "tiff";
  quality: number;
  maxLongEdge: number | null;
  namingMode: ExportNamingMode;
  renamePrefix: string;
  watermark: WatermarkConfig;
}

export interface ExportSummaryResult {
  succeeded: number;
  failed: number;
  cancelled: boolean;
  errors: string[];
  outputDir: string;
}

export async function exportBatch(
  request: ExportRequestPayload
): Promise<ExportSummaryResult> {
  return invoke<ExportSummaryResult>("export_batch", { request });
}

export async function cancelExport(): Promise<void> {
  return invoke<void>("cancel_export");
}

export interface CubeLutData {
  size: number;
  rgba: number[];
}

export async function loadCubeLut(path: string): Promise<CubeLutData> {
  return invoke<CubeLutData>("load_cube_lut", { path });
}

export async function savePhotoSidecar(
  path: string,
  adjustments: AdjustmentState
): Promise<void> {
  return invoke<void>("save_photo_sidecar", { path, adjustments });
}

export async function loadPhotoSidecar(
  path: string
): Promise<AdjustmentState | null> {
  return invoke<AdjustmentState | null>("load_photo_sidecar", { path });
}

export async function pickCatalogFolder(): Promise<string | null> {
  const selected = await open({
    directory: true,
    multiple: false,
    title: "Chọn thư mục lưu Catalog tự động (cứ 10 ảnh lưu 1 lần)",
  });
  return typeof selected === "string" ? selected : null;
}

export async function saveCatalogSnapshot(
  catalogDir: string,
  photoFolder: string,
  payload: string
): Promise<string> {
  return invoke<string>("save_catalog_snapshot", { catalogDir, photoFolder, payload });
}

export async function loadCatalogSnapshot(
  catalogDir: string,
  photoFolder: string
): Promise<string | null> {
  return invoke<string | null>("load_catalog_snapshot", { catalogDir, photoFolder });
}

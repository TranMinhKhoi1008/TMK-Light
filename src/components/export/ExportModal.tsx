import { useEffect, useMemo, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { Download, FolderOutput, ImagePlus, Save, Trash2, X } from "lucide-react";
import {
  cancelExport,
  exportBatch,
  loadWatermarkPreviewUrl,
  pickExportFolder,
  pickWatermarkImage,
  type ExportNamingMode,
} from "../../lib/ipc";
import { captureViewportSnapshot } from "../canvas/Viewport";
import { proxyCache, thumbCache } from "../../lib/previewCache";
import { useEditStore } from "../../state/editStore";
import { usePhotoStore } from "../../state/photoStore";
import { useWatermarkStore } from "../../state/watermarkStore";
import { createDefaultAdjustments } from "../../types/adjustments";
import type { WatermarkSlot } from "../../types/watermark";

const DEFAULT_ADJ = createDefaultAdjustments();

export type ExportScope =
  | "active"
  | "selected"
  | "all"
  | "star-5"
  | "star-4"
  | "star-3"
  | "star-2"
  | "star-1"
  | "star-3plus";

interface ExportModalProps {
  open: boolean;
  initialScope?: ExportScope;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

function getSlotCssPosition(slot: WatermarkSlot): React.CSSProperties {
  const idx = Math.max(1, Math.min(12, slot.cell)) - 1;
  const col = idx % 4; // 0..3
  const row = Math.floor(idx / 4); // 0..2

  const xStyle: React.CSSProperties =
    col === 0
      ? { left: `${slot.insetHPct}%` }
      : col === 3
      ? { right: `${slot.insetHPct}%` }
      : {
          left: `${slot.insetHPct + ((100 - slot.insetHPct * 2) * (col + 0.5)) / 4}%`,
          transform: row === 1 ? "translate(-50%, -50%)" : "translateX(-50%)",
        };

  const yStyle: React.CSSProperties =
    row === 0
      ? { top: `${slot.insetVPct}%` }
      : row === 2
      ? { bottom: `${slot.insetVPct}%` }
      : {
          top: "50%",
          transform:
            col === 0 || col === 3 ? "translateY(-50%)" : "translate(-50%, -50%)",
        };

  return {
    position: "absolute",
    width: `${slot.sizePct}%`,
    opacity: slot.opacity / 100,
    pointerEvents: "none",
    ...xStyle,
    ...yStyle,
  };
}

export function ExportModal({ open, initialScope, onClose, onNotify }: ExportModalProps) {
  const photos = usePhotoStore((s) => s.photos);
  const activePath = usePhotoStore((s) => s.activePath);
  const selectedPaths = usePhotoStore((s) => s.selectedPaths);
  const ratings = usePhotoStore((s) => s.ratings);

  const wmConfig = useWatermarkStore((s) => s.config);
  const wmPresets = useWatermarkStore((s) => s.presets);
  const setWmEnabled = useWatermarkStore((s) => s.setEnabled);
  const updateSlot = useWatermarkStore((s) => s.updateSlot);
  const saveWmPreset = useWatermarkStore((s) => s.savePreset);
  const applyWmPreset = useWatermarkStore((s) => s.applyPreset);
  const deleteWmPreset = useWatermarkStore((s) => s.deletePreset);

  const [activeSlotIdx, setActiveSlotIdx] = useState(0);
  const [slotPreviews, setSlotPreviews] = useState<Record<string, string>>({});
  const [wmPresetName, setWmPresetName] = useState("");

  // Export settings
  const [scope, setScope] = useState<ExportScope>("selected");
  useEffect(() => {
    if (open && initialScope) {
      setScope(initialScope);
    }
  }, [open, initialScope]);
  const [format, setFormat] = useState<"jpeg" | "png" | "webp" | "tiff">("jpeg");
  const [quality, setQuality] = useState(92);
  const [maxLongEdge, setMaxLongEdge] = useState<number>(0);
  const [namingMode, setNamingMode] = useState<ExportNamingMode>("rename-seq");
  const [renamePrefix, setRenamePrefix] = useState("TMK");
  const [outputDir, setOutputDir] = useState<string>("");
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; file: string } | null>(
    null
  );

  // Load preview object URLs for each watermark slot image
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    for (const slot of wmConfig.slots) {
      if (!slot.imagePath || slotPreviews[slot.imagePath]) continue;
      loadWatermarkPreviewUrl(slot.imagePath)
        .then((url) => {
          if (cancelled) {
            URL.revokeObjectURL(url);
            return;
          }
          setSlotPreviews((prev) => ({ ...prev, [slot.imagePath]: url }));
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [open, wmConfig.slots, slotPreviews]);

  // Listen to backend export progress
  useEffect(() => {
    if (!open) return;
    const unlistenPromise = listen<{
      done: number;
      total: number;
      currentFile: string;
    }>("export://progress", (event) => {
      setProgress({
        done: event.payload.done,
        total: event.payload.total,
        file: event.payload.currentFile,
      });
    });
    return () => {
      unlistenPromise.then((fn) => fn());
    };
  }, [open]);

  const previewBaseUrl = useMemo(() => {
    if (!open || !activePath) return null;
    return (
      captureViewportSnapshot() ??
      proxyCache.get(activePath) ??
      thumbCache.get(activePath)
    );
  }, [activePath, open]);

  if (!open) return null;

  const activeSlot = wmConfig.slots[activeSlotIdx] ?? wmConfig.slots[0];

  const pathsByStar = (star: number) =>
    photos.filter((p) => (ratings[p.path] ?? 0) === star).map((p) => p.path);
  const paths3Plus = photos.filter((p) => (ratings[p.path] ?? 0) >= 3).map((p) => p.path);

  const targetPaths =
    scope === "active"
      ? activePath
        ? [activePath]
        : []
      : scope === "selected"
      ? selectedPaths
      : scope === "star-5"
      ? pathsByStar(5)
      : scope === "star-4"
      ? pathsByStar(4)
      : scope === "star-3"
      ? pathsByStar(3)
      : scope === "star-2"
      ? pathsByStar(2)
      : scope === "star-1"
      ? pathsByStar(1)
      : scope === "star-3plus"
      ? paths3Plus
      : photos.map((p) => p.path);

  const handleRunExport = async () => {
    if (targetPaths.length === 0) {
      onNotify("Chưa có ảnh nào để xuất");
      return;
    }
    let dir = outputDir;
    if (!dir) {
      const picked = await pickExportFolder();
      if (!picked) return;
      dir = picked;
      setOutputDir(picked);
    }

    const editMap = useEditStore.getState().byPath;
    setExporting(true);
    setProgress({ done: 0, total: targetPaths.length, file: "Đang chuẩn bị..." });
    try {
      const summary = await exportBatch({
        items: targetPaths.map((p) => ({
          path: p,
          adjustments: editMap[p] ?? DEFAULT_ADJ,
        })),
        outputDir: dir,
        format,
        quality,
        maxLongEdge: maxLongEdge > 0 ? maxLongEdge : null,
        namingMode,
        renamePrefix,
        watermark: wmConfig,
      });
      setExporting(false);
      setProgress(null);
      onNotify(
        summary.cancelled
          ? `Đã hủy xuất (hoàn tất ${summary.succeeded}/${targetPaths.length} ảnh)`
          : summary.failed === 0
          ? `Đã xuất xong ${summary.succeeded} ảnh!`
          : `Xuất ${summary.succeeded} OK, ${summary.failed} lỗi`
      );
      if (!summary.cancelled && summary.failed === 0) onClose();
    } catch (err) {
      setExporting(false);
      setProgress(null);
      onNotify(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="modal-backdrop" onClick={() => !exporting && onClose()}>
      <div className="export-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="export-header">
          <h3>Xuất ảnh & Khung Watermark sự kiện (4 ảnh × 12 ô)</h3>
          <button
            type="button"
            className="icon-btn"
            disabled={exporting}
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        <div className="export-body">
          {/* Left: Live Watermark Preview + 4×3 (12-cell) Overlay */}
          <div className="export-preview-col">
            <div className="export-preview-stage">
              {previewBaseUrl ? (
                <div className="export-preview-frame">
                  <img
                    src={previewBaseUrl}
                    alt="Preview"
                    className="export-preview-photo"
                    draggable={false}
                  />
                  {/* Subtle 12-cell guide grid while editing watermark */}
                  {wmConfig.enabled && (
                    <div className="wm-guide-grid">
                      {Array.from({ length: 12 }, (_, i) => (
                        <div key={i} className="wm-guide-cell">
                          {i + 1}
                        </div>
                      ))}
                    </div>
                  )}
                  {/* Render all enabled watermark slots (up to 4) */}
                  {wmConfig.enabled &&
                    wmConfig.slots.map((slot) => {
                      if (!slot.enabled || !slot.imagePath) return null;
                      const url = slotPreviews[slot.imagePath];
                      if (!url) return null;
                      return (
                        <img
                          key={slot.id}
                          src={url}
                          alt=""
                          style={getSlotCssPosition(slot)}
                          draggable={false}
                        />
                      );
                    })}
                </div>
              ) : (
                <span className="panel-empty">Chọn 1 ảnh để xem trước Watermark</span>
              )}
            </div>
            <p className="panel-hint">
              Mọi vị trí & kích thước đều tính theo <strong>%</strong> → xuất ảnh 1000px hay 6000px đều giống hệt preview.
            </p>
          </div>

          {/* Right: Watermark (4 slots / 12 cells) + Export settings */}
          <div className="export-controls-col">
            {/* Watermark Enable */}
            <label className="modal-check" style={{ padding: "8px 10px" }}>
              <input
                type="checkbox"
                checked={wmConfig.enabled}
                onChange={(e) => setWmEnabled(e.target.checked)}
              />
              <div>
                <strong>Gắn Watermark / Khung sự kiện</strong>
                <span>Hỗ trợ tối đa 4 ảnh PNG cùng lúc trên lưới 12 ô (4×3)</span>
              </div>
            </label>

            {wmConfig.enabled && (
              <div className="wm-editor-box">
                {/* 4 Slot Tabs */}
                <div className="segmented-tabs">
                  {wmConfig.slots.map((slot, i) => (
                    <button
                      key={slot.id}
                      type="button"
                      className={`seg-btn ${activeSlotIdx === i ? "is-active" : ""}`}
                      onClick={() => setActiveSlotIdx(i)}
                    >
                      Ảnh {i + 1} {slot.enabled && slot.imagePath ? "●" : ""}
                    </button>
                  ))}
                </div>

                {/* Slot Controls */}
                <div className="wm-slot-row">
                  <label className="wm-toggle">
                    <input
                      type="checkbox"
                      checked={activeSlot.enabled}
                      onChange={(e) => updateSlot(activeSlotIdx, { enabled: e.target.checked })}
                    />
                    <span>Bật ô này</span>
                  </label>
                  <button
                    type="button"
                    className="btn-add-preset"
                    onClick={async () => {
                      const path = await pickWatermarkImage();
                      if (path) {
                        updateSlot(activeSlotIdx, { imagePath: path, enabled: true });
                      }
                    }}
                  >
                    <ImagePlus size={12} />
                    <span>{activeSlot.imagePath ? "Đổi ảnh" : "Chọn ảnh PNG"}</span>
                  </button>
                  {activeSlot.imagePath && (
                    <button
                      type="button"
                      className="icon-btn is-danger"
                      title="Xóa ảnh khỏi ô này"
                      onClick={() => updateSlot(activeSlotIdx, { imagePath: "" })}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>

                {activeSlot.imagePath && (
                  <p className="wm-file-label" title={activeSlot.imagePath}>
                    {activeSlot.imagePath.split("/").pop()}
                  </p>
                )}

                {/* Interactive 12-Cell Grid (4 cols × 3 rows) */}
                <div className="wm-grid-picker">
                  {Array.from({ length: 12 }, (_, i) => {
                    const cellNum = i + 1;
                    const isActive = activeSlot.cell === cellNum;
                    return (
                      <button
                        key={cellNum}
                        type="button"
                        className={`wm-cell-btn ${isActive ? "is-active" : ""}`}
                        onClick={() => updateSlot(activeSlotIdx, { cell: cellNum })}
                      >
                        {cellNum}
                      </button>
                    );
                  })}
                </div>

                {/* Size / Opacity / Inset sliders (%) */}
                <div className="wm-sliders">
                  <div className="slider-row">
                    <div className="slider-header">
                      <span className="slider-label">Kích thước (Size)</span>
                      <span className="slider-value">{Math.round(activeSlot.sizePct)}%</span>
                    </div>
                    <input
                      type="range"
                      className="lr-slider"
                      min={2}
                      max={100}
                      value={activeSlot.sizePct}
                      onChange={(e) =>
                        updateSlot(activeSlotIdx, { sizePct: parseFloat(e.target.value) })
                      }
                    />
                  </div>
                  <div className="slider-row">
                    <div className="slider-header">
                      <span className="slider-label">Độ mờ (Opacity)</span>
                      <span className="slider-value">{Math.round(activeSlot.opacity)}%</span>
                    </div>
                    <input
                      type="range"
                      className="lr-slider"
                      min={0}
                      max={100}
                      value={activeSlot.opacity}
                      onChange={(e) =>
                        updateSlot(activeSlotIdx, { opacity: parseFloat(e.target.value) })
                      }
                    />
                  </div>
                  <div className="btn-row">
                    <div className="slider-row" style={{ flex: 1 }}>
                      <div className="slider-header">
                        <span className="slider-label">Lề ngang</span>
                        <span className="slider-value">{activeSlot.insetHPct}%</span>
                      </div>
                      <input
                        type="range"
                        className="lr-slider"
                        min={0}
                        max={40}
                        value={activeSlot.insetHPct}
                        onChange={(e) =>
                          updateSlot(activeSlotIdx, { insetHPct: parseFloat(e.target.value) })
                        }
                      />
                    </div>
                    <div className="slider-row" style={{ flex: 1 }}>
                      <div className="slider-header">
                        <span className="slider-label">Lề dọc</span>
                        <span className="slider-value">{activeSlot.insetVPct}%</span>
                      </div>
                      <input
                        type="range"
                        className="lr-slider"
                        min={0}
                        max={40}
                        value={activeSlot.insetVPct}
                        onChange={(e) =>
                          updateSlot(activeSlotIdx, { insetVPct: parseFloat(e.target.value) })
                        }
                      />
                    </div>
                  </div>
                </div>

                {/* Save / Reuse Event Watermark Presets */}
                <div className="wm-preset-bar">
                  <input
                    type="text"
                    className="wm-preset-input"
                    placeholder="Tên mẫu khung sự kiện..."
                    value={wmPresetName}
                    onChange={(e) => setWmPresetName(e.target.value)}
                  />
                  <button
                    type="button"
                    className="chip-btn"
                    style={{ flex: "none" }}
                    onClick={() => {
                      saveWmPreset(wmPresetName);
                      setWmPresetName("");
                      onNotify("Đã lưu mẫu Watermark sự kiện");
                    }}
                  >
                    <Save size={12} /> Lưu mẫu
                  </button>
                </div>

                {wmPresets.length > 0 && (
                  <div className="watched-list" style={{ marginBottom: 0 }}>
                    {wmPresets.map((p) => (
                      <div key={p.id} className="watched-pill">
                        <button
                          type="button"
                          className="watched-apply"
                          onClick={() => applyWmPreset(p.id)}
                        >
                          {p.name}
                        </button>
                        <button
                          type="button"
                          className="watched-remove"
                          onClick={() => deleteWmPreset(p.id)}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="panel-divider" />

            {/* Batch Export Options */}
            <div className="export-opts-grid">
              <label className="export-field">
                <span>Phạm vi xuất</span>
                <select
                  className="export-select"
                  value={scope}
                  onChange={(e) => setScope(e.target.value as ExportScope)}
                >
                  <option value="active">Ảnh hiện tại (1)</option>
                  <option value="selected">Ảnh đang chọn ({selectedPaths.length})</option>
                  <option value="all">Toàn bộ thư mục ({photos.length})</option>
                  <option value="star-5">Ảnh gắn 5★ ({pathsByStar(5).length})</option>
                  <option value="star-4">Ảnh gắn 4★ ({pathsByStar(4).length})</option>
                  <option value="star-3">Ảnh gắn 3★ ({pathsByStar(3).length})</option>
                  <option value="star-2">Ảnh gắn 2★ ({pathsByStar(2).length})</option>
                  <option value="star-1">Ảnh gắn 1★ ({pathsByStar(1).length})</option>
                  <option value="star-3plus">Ảnh từ 3★ trở lên ({paths3Plus.length})</option>
                </select>
              </label>

              <label className="export-field">
                <span>Định dạng</span>
                <select
                  className="export-select"
                  value={format}
                  onChange={(e) => setFormat(e.target.value as "jpeg" | "png" | "webp" | "tiff")}
                >
                  <option value="jpeg">JPEG</option>
                  <option value="png">PNG</option>
                  <option value="webp">WebP</option>
                  <option value="tiff">TIFF</option>
                </select>
              </label>

              <label className="export-field">
                <span>Chất lượng ({quality}%)</span>
                <input
                  type="range"
                  className="lr-slider"
                  min={50}
                  max={100}
                  value={quality}
                  onChange={(e) => setQuality(parseInt(e.target.value, 10))}
                />
              </label>

              <label className="export-field">
                <span>Cạnh dài tối đa</span>
                <select
                  className="export-select"
                  value={maxLongEdge}
                  onChange={(e) => setMaxLongEdge(parseInt(e.target.value, 10))}
                >
                  <option value={0}>Giữ nguyên gốc</option>
                  <option value={2048}>2048 px (Web/MXH)</option>
                  <option value={3000}>3000 px</option>
                  <option value={4000}>4000 px (In ấn)</option>
                </select>
              </label>

              <label className="export-field">
                <span>Quy tắc đặt tên file</span>
                <select
                  className="export-select"
                  value={namingMode}
                  onChange={(e) => setNamingMode(e.target.value as ExportNamingMode)}
                >
                  <option value="original">1. Giữ tên gốc</option>
                  <option value="rename-seq">2. Đổi tên + số thứ tự (TMK-01)</option>
                  <option value="rename-seq-orig">3. Đổi tên + STT + tên gốc</option>
                  <option value="rename-seq-of-total">4. Đổi tên + STT + (01 of N)</option>
                </select>
              </label>

              {namingMode !== "original" ? (
                <label className="export-field">
                  <span>Tên mới (tiền tố)</span>
                  <input
                    type="text"
                    className="export-select"
                    value={renamePrefix}
                    placeholder="TMK"
                    onChange={(e) => setRenamePrefix(e.target.value)}
                  />
                </label>
              ) : (
                <div className="export-field">
                  <span>Tên gốc</span>
                  <span className="export-filename-preview">Giữ nguyên tên ảnh ban đầu</span>
                </div>
              )}

              <div className="export-field" style={{ gridColumn: "1 / -1" }}>
                <span>Xem trước tên file xuất</span>
                <div className="export-filename-preview">
                  {(() => {
                    const total = Math.max(1, targetPaths.length);
                    const digits = Math.max(2, String(total).length);
                    const seq = String(1).padStart(digits, "0");
                    const pfx = renamePrefix.trim() || "TMK";
                    const sampleOrig = (
                      targetPaths[0]?.split("/").pop()?.replace(/\.[^.]+$/, "") || "IMG_5926"
                    );
                    const ext = format === "jpeg" ? "jpg" : format;
                    if (namingMode === "rename-seq") return `${pfx}-${seq}.${ext}`;
                    if (namingMode === "rename-seq-orig") return `${pfx}-${seq}-${sampleOrig}.${ext}`;
                    if (namingMode === "rename-seq-of-total")
                      return `${pfx}-${seq} (${seq} of ${total}).${ext}`;
                    return `${sampleOrig}.${ext}`;
                  })()}
                </div>
              </div>

              <div className="export-field" style={{ gridColumn: "1 / -1" }}>
                <span>Thư mục lưu</span>
                <button
                  type="button"
                  className="chip-btn"
                  onClick={async () => {
                    const picked = await pickExportFolder();
                    if (picked) setOutputDir(picked);
                  }}
                >
                  <FolderOutput size={12} />
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {outputDir || "Chọn thư mục lưu..."}
                  </span>
                </button>
              </div>
            </div>

            {progress && (
              <div className="export-progress">
                <div className="export-progress-bar">
                  <div
                    className="export-progress-fill"
                    style={{ width: `${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%` }}
                  />
                </div>
                <span>
                  {progress.done}/{progress.total} • {progress.file}
                </span>
              </div>
            )}

            <div className="modal-actions">
              {exporting ? (
                <button
                  type="button"
                  className="chip-btn modal-btn"
                  style={{ borderColor: "var(--danger)", color: "var(--danger)" }}
                  onClick={() => {
                    cancelExport().catch(() => {});
                    onNotify("Đang dừng xuất sau ảnh hiện tại...");
                  }}
                >
                  Hủy xuất
                </button>
              ) : (
                <button
                  type="button"
                  className="chip-btn modal-btn"
                  onClick={onClose}
                >
                  Đóng
                </button>
              )}
              <button
                type="button"
                className="btn-primary modal-btn"
                disabled={exporting || targetPaths.length === 0}
                onClick={handleRunExport}
              >
                <Download size={14} />
                <span>
                  {exporting ? "Đang xuất..." : `Xuất ${targetPaths.length} ảnh`}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

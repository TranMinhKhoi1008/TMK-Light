import { useCallback, useEffect, useState } from "react";
import { Check, FolderPlus, Pencil, Plus, RefreshCw, Star, Trash2, Upload, X } from "lucide-react";
import { scaleAdjustmentsByAmount } from "../../lib/colorMath";
import {
  addWatchedPresetFolder,
  deleteImportedPreset,
  importPresetFiles,
  listImportedPresets,
  listWatchedPresetFolders,
  pickPresetFiles,
  pickPresetFolder,
  removeWatchedPresetFolder,
} from "../../lib/ipc";
import { useEditStore } from "../../state/editStore";
import { usePhotoStore } from "../../state/photoStore";
import { MAX_SAVED_PRESETS, usePresetStore } from "../../state/presetStore";
import {
  cloneAdjustments,
  createDefaultAdjustments,
  type AdjustmentState,
} from "../../types/adjustments";
import type { ImportedPreset } from "../../types/preset";

const DEFAULT_ADJ = createDefaultAdjustments();
const CUSTOM_NAMES_KEY = "lumalite_preset_custom_names_v1";
const HIDDEN_PRESETS_KEY = "lumalite_hidden_presets_v1";
const FAVORITE_PRESETS_KEY = "lumalite_favorite_presets_v1";
const MAX_FAVORITE_PRESETS = 10;

function loadFavorites(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITE_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveFavorites(ids: string[]) {
  try {
    localStorage.setItem(FAVORITE_PRESETS_KEY, JSON.stringify(ids));
  } catch {
    // ignore
  }
}

function loadHiddenPresets(): string[] {
  try {
    const raw = localStorage.getItem(HIDDEN_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveHiddenPresets(ids: string[]) {
  try {
    localStorage.setItem(HIDDEN_PRESETS_KEY, JSON.stringify(ids));
  } catch {
    // ignore
  }
}

function loadCustomNames(): Record<string, string> {
  try {
    const raw = localStorage.getItem(CUSTOM_NAMES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveCustomNames(map: Record<string, string>) {
  try {
    localStorage.setItem(CUSTOM_NAMES_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

function displayPresetName(item: ImportedPreset, customNames: Record<string, string>): string {
  const custom = customNames[item.id]?.trim();
  if (custom) return custom;
  const fromMeta = item.name?.trim();
  if (fromMeta) return fromMeta;
  const file = item.sourcePath.split("/").pop() || "Preset";
  return file.replace(/\.[^.]+$/, "") || "Preset";
}

interface PresetSidebarProps {
  onNotify: (msg: string) => void;
}

export function PresetSidebar({ onNotify }: PresetSidebarProps) {
  const presets = usePresetStore((s) => s.presets);
  const addPreset = usePresetStore((s) => s.addPreset);
  const renamePreset = usePresetStore((s) => s.renamePreset);
  const deletePreset = usePresetStore((s) => s.deletePreset);

  const activePath = usePhotoStore((s) => s.activePath);
  const selectedPaths = usePhotoStore((s) => s.selectedPaths);
  const updateManyAdjustments = useEditStore((s) => s.updateManyAdjustments);
  const beginDrag = useEditStore((s) => s.beginDrag);
  const endDrag = useEditStore((s) => s.endDrag);

  const [modalOpen, setModalOpen] = useState(false);
  const [presetName, setPresetName] = useState("");
  const [modalError, setModalError] = useState<string | null>(null);

  const [imported, setImported] = useState<ImportedPreset[]>([]);
  const [watchedFolders, setWatchedFolders] = useState<string[]>([]);
  const [customNames, setCustomNames] = useState<Record<string, string>>(loadCustomNames);
  const [hiddenIds, setHiddenIds] = useState<string[]>(loadHiddenPresets);
  const [favoriteIds, setFavoriteIds] = useState<string[]>(loadFavorites);
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
  const [editing, setEditing] = useState<{
    kind: "ref" | "imported";
    id: string;
    value: string;
  } | null>(null);

  const [activePreset, setActivePreset] = useState<{
    id: string;
    name: string;
    base: AdjustmentState;
    lutPath?: string | null;
  } | null>(null);
  const [amountPct, setAmountPct] = useState(100);

  const refreshLibrary = useCallback(async () => {
    try {
      const [list, folders] = await Promise.all([
        listImportedPresets(),
        listWatchedPresetFolders(),
      ]);
      setImported(list);
      setWatchedFolders(folders);
    } catch {
      // Ignore silent refresh error on startup
    }
  }, []);

  useEffect(() => {
    refreshLibrary();
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        refreshLibrary();
      }
    }, 8000);
    return () => window.clearInterval(id);
  }, [refreshLibrary]);

  const visibleImported = imported.filter((item) => !hiddenIds.includes(item.id));
  const totalCount = presets.length + visibleImported.length;
  const isFull = presets.length >= MAX_SAVED_PRESETS;

  const favSet = new Set(favoriteIds);
  const favoriteCount =
    presets.filter((p) => favSet.has(p.id)).length +
    visibleImported.filter((p) => favSet.has(p.id)).length;

  const toggleFavorite = (id: string, label: string) => {
    const exists = favSet.has(id);
    if (!exists && favoriteCount >= MAX_FAVORITE_PRESETS) {
      onNotify(`Tối đa ${MAX_FAVORITE_PRESETS} preset hay dùng — hãy bỏ sao 1 cái trước`);
      return;
    }
    const next = exists ? favoriteIds.filter((x) => x !== id) : [...favoriteIds, id];
    setFavoriteIds(next);
    saveFavorites(next);
    onNotify(
      exists
        ? `Đã bỏ "${label}" khỏi Preset hay dùng`
        : `Đã ghim ★ "${label}" vào Preset hay dùng (${favoriteCount + 1}/${MAX_FAVORITE_PRESETS})`
    );
  };

  const favoriteRefPresets = presets.filter((p) => favSet.has(p.id));
  const favoriteImportedPresets = visibleImported.filter((item) => favSet.has(item.id));
  const regularRefPresets = presets.filter((p) => !favSet.has(p.id));
  const regularImportedPresets = visibleImported.filter((item) => !favSet.has(item.id));

  const hideDefaultPreset = (id: string, label: string) => {
    if (hiddenIds.includes(id)) return;
    const next = [...hiddenIds, id];
    setHiddenIds(next);
    saveHiddenPresets(next);
    onNotify(`Đã xóa preset "${label}"`);
  };

  const restoreHiddenPresets = () => {
    setHiddenIds([]);
    saveHiddenPresets([]);
    onNotify("Đã khôi phục lại các preset mặc định đã xóa");
  };

  const commitRename = () => {
    if (!editing) return;
    const clean = editing.value.trim();
    if (!clean) {
      setEditing(null);
      return;
    }
    if (editing.kind === "ref") {
      renamePreset(editing.id, clean);
    } else {
      const next = { ...customNames, [editing.id]: clean };
      setCustomNames(next);
      saveCustomNames(next);
    }
    setEditing(null);
    onNotify(`Đã đổi tên preset thành "${clean}"`);
  };

  const openAddModal = () => {
    if (!activePath) {
      onNotify("Hãy chọn 1 ảnh trước khi lưu Preset");
      return;
    }
    if (isFull) {
      onNotify(`Đã đạt tối đa ${MAX_SAVED_PRESETS} preset tham chiếu — hãy xóa bớt`);
      return;
    }
    setPresetName(`Preset ${presets.length + 1}`);
    setModalError(null);
    setModalOpen(true);
  };

  const confirmSave = () => {
    if (!activePath) return;
    const adj = useEditStore.getState().byPath[activePath] ?? DEFAULT_ADJ;
    const res = addPreset(presetName, adj);
    if (!res.ok) {
      setModalError(res.error ?? "Không lưu được preset");
      return;
    }
    setModalOpen(false);
    onNotify(`Đã lưu Preset "${presetName.trim() || `Preset ${presets.length + 1}`}"`);
  };

  const applyWithAmount = (
    name: string,
    baseAdj: AdjustmentState,
    amount: number,
    recordHistory: boolean,
    lutPath?: string | null
  ) => {
    const targets = selectedPaths.length > 0 ? selectedPaths : activePath ? [activePath] : [];
    if (targets.length === 0) {
      onNotify("Hãy chọn ảnh để áp dụng Preset");
      return;
    }
    const scaled = scaleAdjustmentsByAmount(baseAdj, amount);
    updateManyAdjustments(
      targets,
      (prev) => {
        const next = cloneAdjustments(scaled);
        next.transform = prev.transform;
        if (lutPath !== undefined) {
          next.lutPath = lutPath;
          next.lutAmount = amount;
        }
        return next;
      },
      recordHistory
    );
    if (recordHistory) {
      onNotify(
        targets.length === 1
          ? `Đã áp "${name}" (${amount}%)`
          : `Đã áp "${name}" (${amount}%) lên ${targets.length} ảnh`
      );
    }
  };

  const handleSelectPreset = (
    id: string,
    name: string,
    baseAdj: AdjustmentState,
    lutPath?: string | null
  ) => {
    setActivePreset({ id, name, base: cloneAdjustments(baseAdj), lutPath });
    setAmountPct(100);
    applyWithAmount(name, baseAdj, 100, true, lutPath);
  };

  const handleImportFiles = async () => {
    const files = await pickPresetFiles();
    if (files.length === 0) return;
    try {
      const added = await importPresetFiles(files);
      await refreshLibrary();
      onNotify(`Đã thêm ${added.length} file màu vào Presets`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err));
    }
  };

  const handleAddWatchedFolder = async () => {
    const folder = await pickPresetFolder();
    if (!folder) return;
    try {
      await addWatchedPresetFolder(folder);
      await refreshLibrary();
      onNotify("Đã gắn folder Preset chung (tự nhận file mới)");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <>
      <aside className="sidebar-presets">
        <div className="presets-header">
          <span className="presets-title">Presets ({totalCount})</span>
          <div style={{ display: "flex", gap: 3 }}>
            <button
              type="button"
              className={`icon-btn preset-star-filter ${showFavoritesOnly ? "is-favorite" : ""}`}
              title={
                showFavoritesOnly
                  ? "Đang lọc preset gắn sao — bấm để xem tất cả"
                  : `Chỉ xem preset đã gắn sao (${favoriteCount})`
              }
              onClick={() => setShowFavoritesOnly((v) => !v)}
            >
              <Star size={12} fill={showFavoritesOnly ? "currentColor" : "none"} />
            </button>
            <button
              type="button"
              className="icon-btn"
              title="Quét lại thư viện & folder chung"
              onClick={async () => {
                await refreshLibrary();
                onNotify("Đã quét lại danh sách Presets");
              }}
            >
              <RefreshCw size={12} />
            </button>
            <button
              type="button"
              className="icon-btn"
              title="Chọn folder Preset chung (Watched Folder)"
              onClick={handleAddWatchedFolder}
            >
              <FolderPlus size={13} />
            </button>
          </div>
        </div>

        <div className="btn-row" style={{ marginBottom: 10 }}>
          <button
            type="button"
            className="btn-add-preset"
            style={{ flex: 1, justifyContent: "center", padding: "5px 6px" }}
            onClick={openAddModal}
            title={`Lưu thông số hiện tại làm Preset tham chiếu (${presets.length}/${MAX_SAVED_PRESETS})`}
          >
            <Plus size={13} />
            <span>Lưu ({presets.length}/{MAX_SAVED_PRESETS})</span>
          </button>
          <button
            type="button"
            className="chip-btn"
            style={{ flex: 1, padding: "5px 6px" }}
            title="Nhập file màu .xmp / .dng / .lrtemplate / .cube"
            onClick={handleImportFiles}
          >
            <Upload size={12} />
            <span>Import</span>
          </button>
        </div>

        {watchedFolders.length > 0 && (
          <div className="watched-list">
            {watchedFolders.map((folder) => {
              const short = folder.split("/").filter(Boolean).pop() || folder;
              return (
                <div key={folder} className="watched-pill" title={folder}>
                  <span>{short}</span>
                  <button
                    type="button"
                    className="watched-remove"
                    onClick={async () => {
                      await removeWatchedPresetFolder(folder);
                      await refreshLibrary();
                    }}
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {hiddenIds.length > 0 && (
          <div style={{ marginBottom: 8, textAlign: "right" }}>
            <button
              type="button"
              className="watched-apply"
              style={{ fontSize: 10.5 }}
              onClick={restoreHiddenPresets}
            >
              Khôi phục {hiddenIds.length} preset đã xóa
            </button>
          </div>
        )}

        {/* Dedicated "Preset hay dùng" tab/section (max 10) */}
        <div className="fav-presets-card">
          <div className="fav-presets-header">
            <span className="fav-presets-title">
              <Star size={11} fill="#facc15" color="#facc15" />
              Preset hay dùng
            </span>
            <span className="fav-presets-count">
              {favoriteCount}/{MAX_FAVORITE_PRESETS}
            </span>
          </div>
          {favoriteCount === 0 ? (
            <p className="fav-presets-empty">
              Bấm ☆ ở bất kỳ preset nào để ghim lên đây (tối đa {MAX_FAVORITE_PRESETS}).
            </p>
          ) : (
            <div className="preset-list">
              {favoriteRefPresets.map((preset) => {
                const isActive = activePreset?.id === preset.id;
                return (
                  <div
                    key={`fav-${preset.id}`}
                    className={`preset-item is-favorite ${isActive ? "is-active" : ""}`}
                  >
                    <button
                      type="button"
                      className="icon-btn preset-del-btn preset-star-btn is-favorite"
                      title="Bỏ khỏi Preset hay dùng"
                      onClick={() => toggleFavorite(preset.id, preset.name)}
                    >
                      <Star size={11} fill="currentColor" />
                    </button>
                    <button
                      type="button"
                      className="preset-apply-btn"
                      onClick={() => handleSelectPreset(preset.id, preset.name, preset.adjustments)}
                      title={`Áp "${preset.name}"`}
                    >
                      <span className="preset-name">{preset.name}</span>
                      <span className="preset-ext">REF</span>
                    </button>
                  </div>
                );
              })}
              {favoriteImportedPresets.map((item) => {
                const label = displayPresetName(item, customNames);
                const isActive = activePreset?.id === item.id;
                return (
                  <div
                    key={`fav-${item.id}`}
                    className={`preset-item is-favorite ${isActive ? "is-active" : ""}`}
                  >
                    <button
                      type="button"
                      className="icon-btn preset-del-btn preset-star-btn is-favorite"
                      title="Bỏ khỏi Preset hay dùng"
                      onClick={() => toggleFavorite(item.id, label)}
                    >
                      <Star size={11} fill="currentColor" />
                    </button>
                    <button
                      type="button"
                      className="preset-apply-btn"
                      onClick={() =>
                        handleSelectPreset(
                          item.id,
                          label,
                          item.adjustments,
                          item.format === "cube" ? item.sourcePath : null
                        )
                      }
                      title={`${label} (${item.format.toUpperCase()})`}
                    >
                      <span className="preset-name">{label}</span>
                      <span className="preset-ext">{item.format}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {!showFavoritesOnly && (
          <div className="all-presets-label">
            Tất cả Preset ({regularRefPresets.length + regularImportedPresets.length})
          </div>
        )}

        {totalCount === 0 ? (
          <p className="panel-empty" style={{ padding: "8px 2px", fontSize: 11 }}>
            Bấm <strong>Lưu</strong> để tạo preset tham chiếu hoặc <strong>Import</strong> file <strong>.xmp / .dng / .lrtemplate / .cube</strong>.
          </p>
        ) : showFavoritesOnly ? null : (
          <div className="preset-list">
            {regularRefPresets.map((preset) => {
              const isEditing = editing?.kind === "ref" && editing.id === preset.id;
              const isActive = activePreset?.id === preset.id;
              const isFav = favSet.has(preset.id);
              return (
                <div
                  key={preset.id}
                  className={`preset-item ${isActive ? "is-active" : ""} ${isFav ? "is-favorite" : ""}`}
                >
                  {isEditing ? (
                    <>
                      <input
                        type="text"
                        className="wm-preset-input"
                        value={editing.value}
                        autoFocus
                        onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") commitRename();
                          if (e.key === "Escape") setEditing(null);
                        }}
                      />
                      <button type="button" className="icon-btn preset-del-btn" onClick={commitRename}>
                        <Check size={12} />
                      </button>
                      <button type="button" className="icon-btn preset-del-btn" onClick={() => setEditing(null)}>
                        <X size={12} />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className={`icon-btn preset-del-btn preset-star-btn ${isFav ? "is-favorite" : ""}`}
                        title={isFav ? "Bỏ gắn sao" : "Gắn sao vào Preset hay dùng"}
                        onClick={() => toggleFavorite(preset.id, preset.name)}
                      >
                        <Star size={11} fill={isFav ? "currentColor" : "none"} />
                      </button>
                      <button
                        type="button"
                        className="preset-apply-btn"
                        onClick={() => handleSelectPreset(preset.id, preset.name, preset.adjustments)}
                        title={`Áp thông số tham chiếu "${preset.name}"`}
                      >
                        <span className="preset-name">{preset.name}</span>
                        <span className="preset-ext">REF</span>
                      </button>
                      <button
                        type="button"
                        className="icon-btn preset-del-btn"
                        title="Đổi tên preset"
                        onClick={() => setEditing({ kind: "ref", id: preset.id, value: preset.name })}
                      >
                        <Pencil size={11} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn is-danger preset-del-btn"
                        title="Xóa preset"
                        onClick={() => {
                          deletePreset(preset.id);
                          onNotify(`Đã xóa Preset "${preset.name}"`);
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </>
                  )}
                </div>
              );
            })}

            {regularImportedPresets.map((item) => {
              const label = displayPresetName(item, customNames);
              const isEditing = editing?.kind === "imported" && editing.id === item.id;
              const isActive = activePreset?.id === item.id;
              const isFav = favSet.has(item.id);
              return (
                <div
                  key={item.id}
                  className={`preset-item ${isActive ? "is-active" : ""} ${isFav ? "is-favorite" : ""}`}
                >
                  {isEditing ? (
                    <>
                      <input
                        type="text"
                        className="wm-preset-input"
                        value={editing.value}
                        autoFocus
                        onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") commitRename();
                          if (e.key === "Escape") setEditing(null);
                        }}
                      />
                      <button type="button" className="icon-btn preset-del-btn" onClick={commitRename}>
                        <Check size={12} />
                      </button>
                      <button type="button" className="icon-btn preset-del-btn" onClick={() => setEditing(null)}>
                        <X size={12} />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className={`icon-btn preset-del-btn preset-star-btn ${isFav ? "is-favorite" : ""}`}
                        title={isFav ? "Bỏ gắn sao" : "Gắn sao yêu thích (ghim lên đầu)"}
                        onClick={() => toggleFavorite(item.id, label)}
                      >
                        <Star size={11} fill={isFav ? "currentColor" : "none"} />
                      </button>
                      <button
                        type="button"
                        className="preset-apply-btn"
                        onClick={() =>
                          handleSelectPreset(
                            item.id,
                            label,
                            item.adjustments,
                            item.format === "cube" ? item.sourcePath : null
                          )
                        }
                        title={`${label} (${item.format.toUpperCase()} • ${item.group})`}
                      >
                        <span className="preset-name">{label}</span>
                        <span className="preset-ext">{item.format}</span>
                      </button>
                      <button
                        type="button"
                        className="icon-btn preset-del-btn"
                        title="Đổi tên hiển thị preset"
                        onClick={() => setEditing({ kind: "imported", id: item.id, value: label })}
                      >
                        <Pencil size={11} />
                      </button>
                      {item.group === "Thư viện" ? (
                        <button
                          type="button"
                          className="icon-btn is-danger preset-del-btn"
                          title="Xóa khỏi thư viện"
                          onClick={async () => {
                            await deleteImportedPreset(item.sourcePath);
                            await refreshLibrary();
                            onNotify(`Đã xóa preset "${label}"`);
                          }}
                        >
                          <Trash2 size={12} />
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="icon-btn is-danger preset-del-btn"
                          title="Xóa preset mặc định khỏi app"
                          onClick={() => hideDefaultPreset(item.id, label)}
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {activePreset && (
          <div className="preset-amount-box">
            <div className="slider-header">
              <span className="slider-label">Amount: {activePreset.name}</span>
              <span className="slider-value">{amountPct}%</span>
            </div>
            <input
              type="range"
              className="lr-slider"
              min={0}
              max={200}
              step={1}
              value={amountPct}
              onPointerDown={() => activePath && beginDrag(activePath)}
              onPointerUp={() => activePath && endDrag(activePath)}
              onPointerCancel={() => activePath && endDrag(activePath)}
              onChange={(e) => {
                const v = parseInt(e.target.value, 10);
                setAmountPct(v);
                applyWithAmount(
                  activePreset.name,
                  activePreset.base,
                  v,
                  false,
                  activePreset.lutPath
                );
              }}
            />
          </div>
        )}
      </aside>

      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 className="modal-title">Xác nhận thêm Preset</h3>
            <p className="modal-desc">
              Bộ thông số chỉnh màu hiện tại sẽ được <strong>lưu cố định vào file cài đặt trên máy</strong>. Sau này mỗi khi mở lại app, preset này sẽ luôn xuất hiện sẵn ở danh sách bên trái để bạn dùng làm thông số tham chiếu.
              <br />
              <span className="modal-limit">
                Giới hạn tham chiếu: tối đa {MAX_SAVED_PRESETS} preset ({presets.length}/{MAX_SAVED_PRESETS} đã dùng).
              </span>
            </p>

            <label className="modal-field">
              <span>Tên Preset</span>
              <input
                type="text"
                className="modal-input"
                value={presetName}
                maxLength={32}
                autoFocus
                onChange={(e) => setPresetName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") confirmSave();
                  if (e.key === "Escape") setModalOpen(false);
                }}
              />
            </label>

            {modalError && <p className="panel-error">{modalError}</p>}

            <div className="modal-actions">
              <button
                type="button"
                className="chip-btn modal-btn"
                onClick={() => setModalOpen(false)}
              >
                Hủy
              </button>
              <button
                type="button"
                className="btn-primary modal-btn"
                onClick={confirmSave}
              >
                Xác nhận lưu Preset
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

import { useCallback, useEffect, useRef, useState } from "react";
import { Database, Download, FolderOpen } from "lucide-react";
import { Viewport } from "../components/canvas/Viewport";
import { ExportModal, type ExportScope } from "../components/export/ExportModal";
import { Filmstrip } from "../components/filmstrip/Filmstrip";
import { Inspector } from "../components/panels/Inspector";
import { DeletePhotoModal } from "../components/presets/DeletePhotoModal";
import { PasteOptionsModal } from "../components/presets/PasteOptionsModal";
import { PresetSidebar } from "../components/presets/PresetSidebar";
import {
  loadCatalogSnapshot,
  loadPhotoSidecar,
  pickCatalogFolder,
  pickPhotoFolder,
  saveCatalogSnapshot,
  savePhotoSidecar,
} from "../lib/ipc";
import { getActiveSlider } from "../lib/sliderFocus";
import { useEditStore } from "../state/editStore";
import { usePhotoStore } from "../state/photoStore";
import type { AdjustmentState } from "../types/adjustments";

const CATALOG_DIR_KEY = "lumalite_catalog_dir_v1";
const CATALOG_AUTOSAVE_EVERY = 10;
const LAYOUT_SIZES_KEY = "lumalite_layout_sizes_v1";

interface LayoutSizes {
  leftWidth: number;
  rightWidth: number;
  filmHeight: number;
}

const DEFAULT_LAYOUT: LayoutSizes = {
  leftWidth: 256,
  rightWidth: 312,
  filmHeight: 158,
};

function loadLayoutSizes(): LayoutSizes {
  try {
    const raw = localStorage.getItem(LAYOUT_SIZES_KEY);
    if (!raw) return DEFAULT_LAYOUT;
    const p = JSON.parse(raw) as Partial<LayoutSizes>;
    return {
      leftWidth: Math.max(190, Math.min(440, p.leftWidth ?? DEFAULT_LAYOUT.leftWidth)),
      rightWidth: Math.max(250, Math.min(460, p.rightWidth ?? DEFAULT_LAYOUT.rightWidth)),
      filmHeight: Math.max(122, Math.min(280, p.filmHeight ?? DEFAULT_LAYOUT.filmHeight)),
    };
  } catch {
    return DEFAULT_LAYOUT;
  }
}

function saveLayoutSizes(sizes: LayoutSizes) {
  try {
    localStorage.setItem(LAYOUT_SIZES_KEY, JSON.stringify(sizes));
  } catch {
    // ignore
  }
}

function isTextTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === "TEXTAREA" || el.tagName === "SELECT") return true;
  if (el.tagName === "INPUT") {
    const type = ((el as HTMLInputElement).type || "text").toLowerCase();
    return type !== "range" && type !== "button" && type !== "checkbox" && type !== "radio";
  }
  return false;
}

export default function App() {
  const loadFolder = usePhotoStore((s) => s.loadFolder);
  const folderPath = usePhotoStore((s) => s.folderPath);
  const photos = usePhotoStore((s) => s.photos);
  const selectedPaths = usePhotoStore((s) => s.selectedPaths);

  const [toast, setToast] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportInitialScope, setExportInitialScope] = useState<ExportScope | undefined>(undefined);
  const [deleteTargets, setDeleteTargets] = useState<string[] | null>(null);
  const [layout, setLayout] = useState<LayoutSizes>(loadLayoutSizes);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const [catalogDir, setCatalogDir] = useState<string>(() => {
    try {
      return localStorage.getItem(CATALOG_DIR_KEY) || "";
    } catch {
      return "";
    }
  });
  const [pendingCatalogCount, setPendingCatalogCount] = useState(0);

  const exportOpenRef = useRef(exportOpen);
  exportOpenRef.current = exportOpen;
  const deleteOpenRef = useRef(false);
  deleteOpenRef.current = deleteTargets !== null;
  const catalogDirRef = useRef(catalogDir);
  catalogDirRef.current = catalogDir;
  const dirtyPhotosRef = useRef<Set<string>>(new Set());
  const sidecarTimersRef = useRef<Map<string, number>>(new Map());
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setToast(null);
    }, 1700);
  }, []);

  const flushCatalogSnapshot = useCallback(
    async (silent = false) => {
      const dir = catalogDirRef.current;
      const photoFolder = usePhotoStore.getState().folderPath;
      if (!dir || !photoFolder) return;
      const byPath = useEditStore.getState().byPath;
      const count = Object.keys(byPath).length;
      if (count === 0) return;
      try {
        await saveCatalogSnapshot(
          dir,
          photoFolder,
          JSON.stringify({ version: 1, savedAt: Date.now(), photoFolder, byPath })
        );
        dirtyPhotosRef.current.clear();
        setPendingCatalogCount(0);
        if (!silent) {
          showToast(`Đã lưu Catalog an toàn (${count} ảnh)`);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err));
      }
    },
    [showToast]
  );

  // Auto-save individual sidecars (1000ms debounce) & atomic Catalog snapshot every 10 retouched photos
  useEffect(() => {
    const unsub = useEditStore.subscribe((state, prevState) => {
      if (state.byPath === prevState.byPath) return;

      const changedPaths: string[] = [];
      for (const [path, adj] of Object.entries(state.byPath)) {
        if (prevState.byPath[path] !== adj) {
          changedPaths.push(path);
        }
      }
      if (changedPaths.length === 0) return;

      for (const p of changedPaths) {
        // 1. Debounced non-destructive sidecar save per photo
        const prevTimer = sidecarTimersRef.current.get(p);
        if (prevTimer !== undefined) window.clearTimeout(prevTimer);
        const timer = window.setTimeout(() => {
          sidecarTimersRef.current.delete(p);
          const latest = useEditStore.getState().byPath[p];
          if (latest) {
            savePhotoSidecar(p, latest).catch(() => {});
          }
        }, 1000);
        sidecarTimersRef.current.set(p, timer);

        // 2. Track distinct retouched photos for Catalog autosave (every 10 photos)
        dirtyPhotosRef.current.add(p);
      }

      const dirtyCount = dirtyPhotosRef.current.size;
      setPendingCatalogCount(dirtyCount);
      if (catalogDirRef.current && dirtyCount >= CATALOG_AUTOSAVE_EVERY) {
        flushCatalogSnapshot(false);
      }
    });
    return unsub;
  }, [flushCatalogSnapshot]);

  // Auto-restore edits from Catalog + sidecars whenever a photo folder is opened
  useEffect(() => {
    if (!folderPath || photos.length === 0) return;
    let cancelled = false;

    (async () => {
      let restoredCount = 0;
      const merged: Record<string, AdjustmentState> = {};

      // Priority 1: Catalog snapshot
      if (catalogDirRef.current) {
        try {
          const raw = await loadCatalogSnapshot(catalogDirRef.current, folderPath);
          if (raw) {
            const parsed = JSON.parse(raw) as { byPath?: Record<string, AdjustmentState> };
            if (parsed.byPath) {
              Object.assign(merged, parsed.byPath);
              restoredCount = Object.keys(parsed.byPath).length;
            }
          }
        } catch {
          // ignore unreadable catalog
        }
      }

      // Priority 2: Individual sidecars (if missing from catalog)
      const checkSubset = photos.slice(0, 60);
      for (const photo of checkSubset) {
        if (cancelled) return;
        if (merged[photo.path]) continue;
        try {
          const sc = await loadPhotoSidecar(photo.path);
          if (sc) {
            merged[photo.path] = sc;
            restoredCount += 1;
          }
        } catch {
          // ignore
        }
      }

      if (cancelled || restoredCount === 0) return;
      useEditStore.setState((s) => ({
        byPath: { ...merged, ...s.byPath },
      }));
      showToast(`Đã khôi phục thông số ${restoredCount} ảnh đã chỉnh`);
    })();

    return () => {
      cancelled = true;
    };
  }, [folderPath, photos, showToast]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      for (const t of sidecarTimersRef.current.values()) window.clearTimeout(t);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Lock background shortcuts while ExportModal or DeletePhotoModal is open
      if (exportOpenRef.current || deleteOpenRef.current) {
        if (e.key === "Escape") {
          setExportOpen(false);
        }
        return;
      }

      if (isTextTypingTarget(e.target)) return;

      const photoState = usePhotoStore.getState();
      const editState = useEditStore.getState();
      const activePath = photoState.activePath;
      const selected = photoState.selectedPaths;

      if (e.ctrlKey || e.metaKey) {
        if (e.code === "KeyZ" && activePath) {
          e.preventDefault();
          e.stopPropagation();
          if (e.shiftKey) {
            editState.redo(activePath);
            showToast("Đã Redo");
          } else {
            editState.undo(activePath);
            showToast("Đã Undo");
          }
          return;
        }
        if (e.code === "KeyY" && activePath) {
          e.preventDefault();
          e.stopPropagation();
          editState.redo(activePath);
          showToast("Đã Redo");
          return;
        }
        if (e.code === "KeyC" && activePath) {
          e.preventDefault();
          e.stopPropagation();
          editState.copySettings(activePath);
          showToast("Đã copy thông số màu");
          return;
        }
        if (e.code === "KeyE" && photoState.photos.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          setExportOpen(true);
          return;
        }
        if (e.code === "KeyA" && photoState.photos.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          photoState.selectAll();
          showToast(`Đã chọn tất cả ${photoState.photos.length} ảnh`);
          return;
        }
        if (e.code === "KeyV") {
          if (editState.pendingPasteTargets) return;
          if (!editState.clipboard) {
            showToast("Chưa copy thông số (bấm Ctrl+C trước)");
            return;
          }
          const targets = selected.length > 0 ? selected : activePath ? [activePath] : [];
          if (targets.length === 0) return;
          e.preventDefault();
          e.stopPropagation();
          const result = editState.requestPaste(targets);
          if (result === "immediate") {
            showToast(
              targets.length === 1
                ? "Đã dán thông số lên ảnh hiện tại"
                : `Đã dán thông số lên ${targets.length} ảnh`
            );
          }
          return;
        }
      }

      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        const slider = getActiveSlider();
        if (slider && activePath) {
          e.preventDefault();
          e.stopPropagation();
          slider.nudge(e.key === "ArrowUp" ? 1 : -1, e.shiftKey);
          return;
        }
        e.preventDefault();
        photoState.stepPhoto(e.key === "ArrowDown" ? 1 : -1, e.shiftKey);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        photoState.stepPhoto(1, e.shiftKey);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        photoState.stepPhoto(-1, e.shiftKey);
      } else if (e.key === "Home") {
        e.preventDefault();
        photoState.jumpToPhoto("first");
      } else if (e.key === "End") {
        e.preventDefault();
        photoState.jumpToPhoto("last");
      } else if (e.code === "Backslash" || e.key === "\\") {
        if (e.repeat) return;
        e.preventDefault();
        editState.setBeforeAfterMode(
          editState.beforeAfterMode === "hold" ? "none" : "hold"
        );
      } else if (e.code === "KeyR" && activePath) {
        e.preventDefault();
        editState.setShowCropMode(!editState.showCropMode);
      } else if (
        (e.key === "Enter" || e.key === "Escape") &&
        editState.showCropMode
      ) {
        e.preventDefault();
        editState.setShowCropMode(false);
      } else if (e.key === "Delete") {
        const targets = selected.length > 0 ? selected : activePath ? [activePath] : [];
        if (targets.length > 0) {
          e.preventDefault();
          setDeleteTargets(targets);
        }
      } else if (e.code === "KeyJ") {
        e.preventDefault();
        editState.toggleHighlightClip();
        editState.toggleShadowClip();
      } else if (
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        activePath &&
        /^[0-5]$/.test(e.key)
      ) {
        e.preventDefault();
        const star = parseInt(e.key, 10);
        const targets = selected.length > 0 ? selected : [activePath];
        photoState.setRating(targets, star);
        showToast(
          star === 0
            ? `Đã bỏ đánh giá sao (${targets.length} ảnh)`
            : `Đã đánh dấu ${star}★ cho ${targets.length} ảnh`
        );
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [showToast]);

  const handleOpenFolder = async () => {
    const folder = await pickPhotoFolder();
    if (folder) {
      dirtyPhotosRef.current.clear();
      setPendingCatalogCount(0);
      await loadFolder(folder);
    }
  };

  const handlePickCatalog = async () => {
    const picked = await pickCatalogFolder();
    if (!picked) return;
    setCatalogDir(picked);
    catalogDirRef.current = picked;
    try {
      localStorage.setItem(CATALOG_DIR_KEY, picked);
    } catch {
      // ignore
    }
    if (Object.keys(useEditStore.getState().byPath).length > 0 && folderPath) {
      await flushCatalogSnapshot(false);
    } else {
      showToast("Đã gắn thư mục Catalog tự lưu (mỗi 10 ảnh)");
    }
  };

  const startResize = useCallback(
    (which: "left" | "right" | "bottom", e: React.PointerEvent) => {
      e.preventDefault();
      const startX = e.clientX;
      const startY = e.clientY;
      const start = { ...layoutRef.current };
      const cursor = which === "bottom" ? "row-resize" : "col-resize";
      document.body.style.cursor = cursor;

      const onMove = (ev: PointerEvent) => {
        const next: LayoutSizes = { ...start };
        if (which === "left") {
          next.leftWidth = Math.max(190, Math.min(440, start.leftWidth + (ev.clientX - startX)));
        } else if (which === "right") {
          next.rightWidth = Math.max(250, Math.min(460, start.rightWidth - (ev.clientX - startX)));
        } else {
          next.filmHeight = Math.max(122, Math.min(280, start.filmHeight - (ev.clientY - startY)));
        }
        setLayout(next);
      };

      const onUp = () => {
        document.body.style.cursor = "";
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        saveLayoutSizes(layoutRef.current);
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    []
  );

  const openExportWithScope = useCallback((scope?: ExportScope) => {
    setExportInitialScope(scope);
    setExportOpen(true);
  }, []);

  return (
    <div
      className="app-shell"
      style={
        {
          "--left-w": `${layout.leftWidth}px`,
          "--right-w": `${layout.rightWidth}px`,
          "--film-h": `${layout.filmHeight}px`,
        } as React.CSSProperties
      }
    >
      <header className="topbar">
        <div className="topbar-left">
          <strong>TMK Light</strong>
          <button className="btn-primary" onClick={handleOpenFolder} type="button">
            <FolderOpen size={14} />
            <span>Mở thư mục ảnh</span>
          </button>
          <button
            className={`chip-btn ${catalogDir ? "is-active" : ""}`}
            style={{ flex: "none", padding: "5px 10px" }}
            onClick={handlePickCatalog}
            title={
              catalogDir
                ? `Catalog tự lưu mỗi 10 ảnh: ${catalogDir}`
                : "Chọn thư mục lưu Catalog chống mất dữ liệu khi cúp điện / crash"
            }
            type="button"
          >
            <Database size={13} />
            <span>
              {catalogDir
                ? `Catalog (${pendingCatalogCount}/${CATALOG_AUTOSAVE_EVERY})`
                : "Chọn Catalog"}
            </span>
          </button>
          <button
            className="chip-btn"
            style={{ flex: "none", padding: "5px 10px" }}
            disabled={photos.length === 0}
            onClick={() => setExportOpen(true)}
            title="Xuất ảnh & Watermark sự kiện (Ctrl+E)"
            type="button"
          >
            <Download size={13} />
            <span>Export</span>
          </button>
        </div>
        <div className="topbar-right">
          {photos.length > 0 && (
            <span className="badge">
              {selectedPaths.length}/{photos.length} ảnh
            </span>
          )}
          <span className="badge">V1.0 — Core Develop</span>
        </div>
      </header>

      <PresetSidebar onNotify={showToast} />
      <div
        className="resizer-col resizer-left"
        style={{ left: `${layout.leftWidth}px`, bottom: `${layout.filmHeight}px` }}
        title="Kéo sang trái/phải để chỉnh độ rộng cột Preset"
        onPointerDown={(e) => startResize("left", e)}
      />

      <div className="viewport-wrapper">
        <Viewport />
        {toast && <div className="app-toast">{toast}</div>}
      </div>

      <div
        className="resizer-col resizer-right"
        style={{ right: `${layout.rightWidth}px`, bottom: `${layout.filmHeight}px` }}
        title="Kéo sang trái/phải để chỉnh độ rộng bảng thông số"
        onPointerDown={(e) => startResize("right", e)}
      />
      <Inspector onRequestDelete={(paths) => setDeleteTargets(paths)} />

      <div
        className="resizer-row resizer-bottom"
        style={{ bottom: `${layout.filmHeight}px` }}
        title="Kéo lên/xuống để chỉnh chiều cao dải ảnh"
        onPointerDown={(e) => startResize("bottom", e)}
      />
      <Filmstrip
        onNotify={showToast}
        onQuickExportStar={(star) =>
          openExportWithScope(`star-${star}` as ExportScope)
        }
      />

      <DeletePhotoModal
        targets={deleteTargets}
        onClose={() => setDeleteTargets(null)}
        onNotify={showToast}
      />
      <PasteOptionsModal onNotify={showToast} />
      <ExportModal
        open={exportOpen}
        initialScope={exportInitialScope}
        onClose={() => {
          setExportOpen(false);
          setExportInitialScope(undefined);
        }}
        onNotify={showToast}
      />
    </div>
  );
}

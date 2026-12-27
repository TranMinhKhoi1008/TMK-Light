import { Copy, ClipboardPaste, Crop, Eye, Redo2, RotateCcw, SplitSquareHorizontal, Trash2, Undo2 } from "lucide-react";
import { setHoveringInspector } from "../../lib/sliderFocus";
import { useEditStore } from "../../state/editStore";
import { usePhotoStore } from "../../state/photoStore";
import { createDefaultAdjustments } from "../../types/adjustments";
import { BasicPanel } from "./BasicPanel";
import { CalibrationPanel } from "./CalibrationPanel";
import { ColorGradingPanel } from "./ColorGradingPanel";
import { CropPanel } from "./CropPanel";
import { DetailEffectsPanel } from "./DetailEffectsPanel";
import { HistogramPanel } from "./HistogramPanel";
import { HslPanel } from "./HslPanel";
import { ToneCurvePanel } from "./ToneCurvePanel";

const DEFAULT_ADJ = createDefaultAdjustments();

export function Inspector({ onRequestDelete }: { onRequestDelete?: (paths: string[]) => void }) {
  const activePath = usePhotoStore((s) => s.activePath);
  const selectedPaths = usePhotoStore((s) => s.selectedPaths);
  const error = usePhotoStore((s) => s.error);

  const adj = useEditStore((s) => (activePath ? s.byPath[activePath] ?? DEFAULT_ADJ : DEFAULT_ADJ));
  const hasClipboard = useEditStore((s) => s.clipboard !== null);
  const beforeAfterMode = useEditStore((s) => s.beforeAfterMode);
  const setBeforeAfterMode = useEditStore((s) => s.setBeforeAfterMode);
  const showCropMode = useEditStore((s) => s.showCropMode);
  const setShowCropMode = useEditStore((s) => s.setShowCropMode);
  const undo = useEditStore((s) => s.undo);
  const redo = useEditStore((s) => s.redo);
  const resetAll = useEditStore((s) => s.resetAll);
  const copySettings = useEditStore((s) => s.copySettings);
  const requestPaste = useEditStore((s) => s.requestPaste);

  const canUndo = useEditStore((s) =>
    activePath ? (s.historyByPath[activePath]?.past.length ?? 0) > 0 : false
  );
  const canRedo = useEditStore((s) =>
    activePath ? (s.historyByPath[activePath]?.future.length ?? 0) > 0 : false
  );

  return (
    <aside
      className="sidebar-inspector"
      onPointerEnter={() => setHoveringInspector(true)}
      onPointerLeave={() => setHoveringInspector(false)}
    >
      <HistogramPanel />

      <div className="inspector-toolbar">
        <button
          type="button"
          className="icon-btn"
          title="Undo (Ctrl+Z)"
          disabled={!activePath || !canUndo}
          onClick={() => activePath && undo(activePath)}
        >
          <Undo2 size={14} />
        </button>
        <button
          type="button"
          className="icon-btn"
          title="Redo (Ctrl+Shift+Z)"
          disabled={!activePath || !canRedo}
          onClick={() => activePath && redo(activePath)}
        >
          <Redo2 size={14} />
        </button>
        <button
          type="button"
          className={`icon-btn ${showCropMode ? "is-active" : ""}`}
          title="Cắt khung trực quan (R)"
          disabled={!activePath}
          onClick={() => setShowCropMode(!showCropMode)}
        >
          <Crop size={14} />
        </button>
        <button
          type="button"
          className={`icon-btn ${beforeAfterMode === "hold" ? "is-active" : ""}`}
          title="Xem ảnh gốc Trước / Sau (phím \)"
          disabled={!activePath}
          onClick={() =>
            setBeforeAfterMode(beforeAfterMode === "hold" ? "none" : "hold")
          }
        >
          <Eye size={14} />
        </button>
        <button
          type="button"
          className={`icon-btn ${beforeAfterMode === "split" ? "is-active" : ""}`}
          title="So sánh Trước / Sau (Split View)"
          disabled={!activePath}
          onClick={() =>
            setBeforeAfterMode(beforeAfterMode === "split" ? "none" : "split")
          }
        >
          <SplitSquareHorizontal size={14} />
        </button>
        <button
          type="button"
          className="icon-btn"
          title="Copy thông số (Ctrl+C)"
          disabled={!activePath}
          onClick={() => activePath && copySettings(activePath)}
        >
          <Copy size={14} />
        </button>
        <button
          type="button"
          className="icon-btn"
          title={`Paste / Sync lên ${selectedPaths.length} ảnh (Ctrl+V)`}
          disabled={!hasClipboard || selectedPaths.length === 0}
          onClick={() => requestPaste(selectedPaths)}
        >
          <ClipboardPaste size={14} />
        </button>
        <button
          type="button"
          className="icon-btn is-danger"
          title="Reset toàn bộ ảnh"
          disabled={!activePath}
          onClick={() => activePath && resetAll(activePath)}
        >
          <RotateCcw size={14} />
        </button>
        <button
          type="button"
          className="icon-btn is-danger"
          title={`Xóa ${selectedPaths.length > 1 ? `${selectedPaths.length} ảnh` : "ảnh"} (Delete)`}
          disabled={!activePath && selectedPaths.length === 0}
          onClick={() => {
            const targets = selectedPaths.length > 0 ? selectedPaths : activePath ? [activePath] : [];
            if (targets.length > 0) onRequestDelete?.(targets);
          }}
        >
          <Trash2 size={14} />
        </button>
      </div>

      {error && <p className="panel-error">{error}</p>}

      {!activePath ? (
        <p className="panel-empty">Chọn 1 ảnh để bắt đầu chỉnh màu</p>
      ) : (
        <div className="inspector-sections">
          <BasicPanel path={activePath} adj={adj} />
          <ToneCurvePanel path={activePath} adj={adj} />
          <HslPanel path={activePath} adj={adj} />
          <ColorGradingPanel path={activePath} adj={adj} />
          <CalibrationPanel path={activePath} adj={adj} />
          <DetailEffectsPanel path={activePath} adj={adj} />
          <CropPanel path={activePath} adj={adj} />
        </div>
      )}
    </aside>
  );
}

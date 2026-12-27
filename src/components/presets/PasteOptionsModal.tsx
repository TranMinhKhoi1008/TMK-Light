import { useEffect, useState } from "react";
import { useEditStore } from "../../state/editStore";

interface PasteOptionsModalProps {
  onNotify: (msg: string) => void;
}

export function PasteOptionsModal({ onNotify }: PasteOptionsModalProps) {
  const targets = useEditStore((s) => s.pendingPasteTargets);
  const pasteSettings = useEditStore((s) => s.pasteSettings);
  const cancelPendingPaste = useEditStore((s) => s.cancelPendingPaste);

  const [includeColor, setIncludeColor] = useState(true);
  const [includeTransform, setIncludeTransform] = useState(false);

  // Reset safe defaults every time modal opens (Color ON, Crop OFF to avoid accidental batch cropping)
  useEffect(() => {
    if (targets) {
      setIncludeColor(true);
      setIncludeTransform(false);
    }
  }, [targets]);

  useEffect(() => {
    if (!targets) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        cancelPendingPaste();
      } else if (e.key === "Enter" && (includeColor || includeTransform)) {
        e.preventDefault();
        const count = targets.length;
        pasteSettings(targets, { includeColor, includeTransform });
        const parts = [
          includeColor ? "màu" : "",
          includeTransform ? "crop/xoay" : "",
        ].filter(Boolean);
        onNotify(`Đã áp (${parts.join(" + ")}) lên ${count} ảnh`);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [targets, includeColor, includeTransform, pasteSettings, cancelPendingPaste, onNotify]);

  if (!targets) return null;

  const handleConfirm = () => {
    const count = targets.length;
    pasteSettings(targets, { includeColor, includeTransform });
    const parts = [
      includeColor ? "màu" : "",
      includeTransform ? "crop/xoay" : "",
    ].filter(Boolean);
    onNotify(`Đã áp (${parts.join(" + ")}) lên ${count} ảnh`);
  };

  return (
    <div className="modal-backdrop" onClick={cancelPendingPaste}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <h3 className="modal-title">Dán thông số lên {targets.length} ảnh</h3>
        <p className="modal-desc">
          Bạn đang áp thông số hàng loạt cho hơn 4 ảnh. Hãy chọn phần bạn muốn đồng bộ:
        </p>

        <label className="modal-check">
          <input
            type="checkbox"
            checked={includeColor}
            onChange={(e) => setIncludeColor(e.target.checked)}
          />
          <div>
            <strong>Áp dụng màu sắc & chỉnh sáng</strong>
            <span>Basic, Tone Curve, HSL, Color Grading, Calibration, Detail, Effects</span>
          </div>
        </label>

        <label className="modal-check">
          <input
            type="checkbox"
            checked={includeTransform}
            onChange={(e) => setIncludeTransform(e.target.checked)}
          />
          <div>
            <strong>Áp dụng luôn khung Crop & Transform</strong>
            <span>Khung cắt, xoay 90°, lật ảnh, Straighten (bỏ chọn nếu chỉ muốn đồng bộ màu)</span>
          </div>
        </label>

        <div className="modal-actions">
          <button
            type="button"
            className="chip-btn modal-btn"
            onClick={cancelPendingPaste}
          >
            Hủy (Esc)
          </button>
          <button
            type="button"
            className="btn-primary modal-btn"
            disabled={!includeColor && !includeTransform}
            onClick={handleConfirm}
          >
            Áp dụng ({targets.length} ảnh)
          </button>
        </div>
      </div>
    </div>
  );
}

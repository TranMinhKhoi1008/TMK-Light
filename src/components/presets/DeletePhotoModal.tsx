import { useCallback, useEffect, useState } from "react";
import { CornerDownLeft, Trash2 } from "lucide-react";
import { deletePhotoFiles } from "../../lib/ipc";
import { usePhotoStore } from "../../state/photoStore";

interface DeletePhotoModalProps {
  targets: string[] | null;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export function DeletePhotoModal({ targets, onClose, onNotify }: DeletePhotoModalProps) {
  const removePhotosFromApp = usePhotoStore((s) => s.removePhotosFromApp);
  const [busy, setBusy] = useState(false);
  const [selectedOption, setSelectedOption] = useState<1 | 2>(1);

  // Reset to safe Option 1 each time the modal opens for a new target list
  useEffect(() => {
    if (targets && targets.length > 0) {
      setSelectedOption(1);
    }
  }, [targets]);

  const count = targets?.length ?? 0;

  const handleRemoveFromApp = useCallback(() => {
    if (!targets || targets.length === 0 || busy) return;
    removePhotosFromApp(targets);
    onNotify(`Đã gỡ ${targets.length} ảnh khỏi app (file gốc vẫn còn nguyên)`);
    onClose();
  }, [targets, busy, removePhotosFromApp, onNotify, onClose]);

  const handleDeleteFromDisk = useCallback(async () => {
    if (!targets || targets.length === 0 || busy) return;
    setBusy(true);
    try {
      const deleted = await deletePhotoFiles(targets);
      removePhotosFromApp(targets);
      onNotify(`Đã xóa vĩnh viễn ${deleted} file khỏi thư mục`);
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }, [targets, busy, removePhotosFromApp, onNotify, onClose]);

  useEffect(() => {
    if (!targets || targets.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (busy) return;

      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }

      if (e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "Tab") {
        e.preventDefault();
        e.stopPropagation();
        setSelectedOption((prev) => (prev === 1 ? 2 : 1));
        return;
      }

      if (e.key === "1") {
        e.preventDefault();
        e.stopPropagation();
        setSelectedOption(1);
        return;
      }

      if (e.key === "2") {
        e.preventDefault();
        e.stopPropagation();
        setSelectedOption(2);
        return;
      }

      if (e.key === "Enter") {
        if (e.repeat) return;
        e.preventDefault();
        e.stopPropagation();
        if (selectedOption === 1) {
          handleRemoveFromApp();
        } else {
          void handleDeleteFromDisk();
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [targets, busy, selectedOption, onClose, handleRemoveFromApp, handleDeleteFromDisk]);

  if (!targets || count === 0) return null;

  const label = count === 1 ? targets[0].split("/").pop() || "1 ảnh" : `${count} ảnh đã chọn`;

  return (
    <div className="modal-backdrop" onClick={() => !busy && onClose()}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <h3 className="modal-title" style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Trash2 size={20} color="#ef4444" />
          <span>Xóa ảnh: {label}</span>
        </h3>
        <p className="modal-desc" style={{ marginBottom: 4 }}>
          Chọn cách xử lý đối với {count === 1 ? "bức ảnh này" : `${count} bức ảnh đang chọn`}:
        </p>
        <p className="delete-kbd-hint">
          Phím tắt: <strong>↑ / ↓</strong> đổi phương án • <strong>Enter</strong> xác nhận ngay • <strong>Esc</strong> hủy
        </p>

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <button
            type="button"
            className={`chip-btn modal-btn delete-opt-btn is-safe ${
              selectedOption === 1 ? "is-selected" : ""
            }`}
            disabled={busy}
            onMouseEnter={() => setSelectedOption(1)}
            onClick={handleRemoveFromApp}
          >
            <div style={{ textAlign: "left", flex: 1 }}>
              <strong style={{ display: "block", fontSize: 14.5, color: "#fff" }}>
                1. Xóa ảnh khỏi app (An toàn)
              </strong>
              <span style={{ fontSize: 12.5, color: "#a1a1aa" }}>
                Chỉ bỏ khỏi danh sách Filmstrip hiện tại — file gốc trên ổ cứng vẫn giữ nguyên.
              </span>
            </div>
            {selectedOption === 1 && (
              <span className="delete-enter-badge">
                <CornerDownLeft size={12} /> Enter
              </span>
            )}
          </button>

          <button
            type="button"
            className={`chip-btn modal-btn delete-opt-btn is-danger-opt ${
              selectedOption === 2 ? "is-selected" : ""
            }`}
            disabled={busy}
            onMouseEnter={() => setSelectedOption(2)}
            onClick={handleDeleteFromDisk}
          >
            <div style={{ textAlign: "left", flex: 1 }}>
              <strong style={{ display: "block", fontSize: 14.5, color: "#fca5a5" }}>
                2. Xóa ảnh khỏi thư mục luôn (Không thể hoàn tác)
              </strong>
              <span style={{ fontSize: 12.5, color: "#fca5a5", opacity: 0.85 }}>
                Xóa thẳng file gốc khỏi ổ cứng (+ file sidecar .lumalite.json nếu có).
              </span>
            </div>
            {selectedOption === 2 && (
              <span className="delete-enter-badge is-danger">
                <CornerDownLeft size={12} /> Enter
              </span>
            )}
          </button>
        </div>

        <div className="modal-actions">
          <button
            type="button"
            className="chip-btn modal-btn"
            disabled={busy}
            onClick={onClose}
          >
            Hủy (Esc)
          </button>
        </div>
      </div>
    </div>
  );
}

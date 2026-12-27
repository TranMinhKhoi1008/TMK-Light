# src/state

Quản lý trạng thái non-destructive của frontend (Zustand).

## File dự kiến
- `editStore.ts` — `AdjustmentState` cho ảnh đang mở, hàm `resetSection`, `resetAll`, `applyPreset(preset, amount)`.
- `historyStore.ts` — Undo / Redo stack (gom nhóm khi đang kéo slider để không spam history).
- `clipboardStore.ts` — Copy / Paste / Sync thông số cho 1 hoặc nhiều ảnh trong Filmstrip.
- `photoStore.ts` — Danh sách ảnh trong thư mục đang mở, ảnh đang chọn, trạng thái sidecar.
- `presetStore.ts` — Thư viện preset toàn cục, nhóm preset, watched folder status, auto-apply default preset.

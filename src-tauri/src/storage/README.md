# src-tauri/src/storage

Lưu trữ non-destructive & cấu hình app.

## File dự kiến
- `mod.rs`
- `sidecar.rs` — Đọc/ghi file `.lumalite.json` (không bao giờ sửa ảnh gốc).
- `settings.rs` — Đọc/ghi `settings.json` (watched preset folders, default auto-apply preset id, export defaults).
- `watermarks.rs` — Lưu/đọc danh sách Watermark presets.

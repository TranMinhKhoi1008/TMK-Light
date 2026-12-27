# src-tauri/src/export

Batch Export worker pool (`rayon`) chạy nền, xuất 1 hoặc hàng loạt ảnh full-resolution không treo UI.

## File dự kiến
- `mod.rs`
- `worker.rs` — Queue song song + cancellation flag (`AtomicBool`) + phát event progress `export://progress`.
- `encoder.rs` — Xuất `JPEG`, `PNG`, `WebP`, `TIFF`, áp quality nén, resize cạnh dài, giữ/xóa EXIF.

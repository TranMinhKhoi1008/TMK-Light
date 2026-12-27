# 06 — Lộ Trình Triển Khai (M0 → M5)

| Milestone | Mục tiêu | Tiêu chí hoàn thành (Done khi...) |
| --- | --- | --- |
| **M0** | Môi trường & Scaffold Tauri v2 + React/TS | `npm run tauri dev` mở cửa sổ app trống, `cargo check` sạch |
| **M1** | Image I/O + Filmstrip | Mở folder chứa JPG/PNG/WebP/HEIC/RAW, hiện dải ảnh mượt, xoay đúng EXIF, proxy ≤ 2048px |
| **M2** | GPU Shader Pipeline + Full Chỉnh Màu | Kéo toàn bộ thanh Basic/Curve/HSL/4-wheel Grading/Calibration/Detail/Effects ở 60fps, có Histogram, Before/After, Undo/Redo, Crop/Rotate |
| **M3** | Preset Engine + Watched Folder | Import `.dng/.xmp/.lrtemplate/.cube`, tự nhận file mới thả vào folder chung, thanh Amount 0–200%, Lưu mặc định, Copy/Paste/Sync cả loạt |
| **M4** | Watermark Lightroom & Batch Export | Tạo/lưu watermark Text/PNG theo `%`, xem preview trực tiếp, xuất hàng loạt JPG/PNG/WebP/TIFF đa luồng, giữ/xóa EXIF, lưu sidecar `.json` |
| **M5** | Đóng gói 3 hệ điều hành | Build Linux `.AppImage`/`.deb` chạy ổn trên máy 8GB RAM + workflow GitHub Actions build Windows/macOS |

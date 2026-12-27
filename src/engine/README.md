# src/engine

Core GPU rendering engine (WebGL2 linear float `RGBA16F` pipeline) đảm bảo kéo slider mượt 60fps trên ảnh proxy ≤ 2048px.

## File dự kiến
- `pipeline.ts` — Quản lý framebuffer ping-pong, chạy đúng thứ tự 16 bước trong `docs/01-ARCHITECTURE.md`.
- `lut.ts` — Nạp dữ liệu `.cube` 3D LUT lên GPU 3D texture (hoặc atlas 2D fallback).
- `histogram.ts` — Tính Histogram RGB/Luma nhanh từ canvas đã render.
- `proxyCache.ts` — LRU cache cho texture GPU theo RAM giới hạn (máy 8GB).

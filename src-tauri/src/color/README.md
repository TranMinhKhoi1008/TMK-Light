# src-tauri/src/color

Quản lý không gian màu & pipeline màu CPU/export khớp 1-1 với WebGL2 shaders trong `src/engine/shaders/`.

## File dự kiến
- `mod.rs`
- `colorspace.rs` — Chuyển đổi Linear RGB ↔ sRGB / Display P3 / Adobe RGB.
- `pipeline.rs` — Áp dụng `AdjustmentState` đầy đủ (Basic, Calibration, Presence, Tone Curve, HSL, Color Grading, 3D LUT, Detail, Effects) lên buffer ảnh `f32` full-resolution khi Export.

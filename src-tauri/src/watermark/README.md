# src-tauri/src/watermark

Renderer Watermark tương thích **Lightroom Classic** tính theo **tỷ lệ `%`** (không dùng pixel cứng).

## File dự kiến
- `mod.rs`
- `schema.rs` — Struct `WatermarkPreset` khớp `docs/04-WATERMARK-AND-EXPORT.md`.
- `text_renderer.rs` — Render chữ (`font`, `bold/italic`, `color`, `align`, `shadow`) bằng `ab_glyph` / `cosmic-text`.
- `graphic_renderer.rs` — Resize & composite logo PNG nền trong suốt (`Proportional` / `Fit` / `Fill`, `Opacity`, `Inset`, `Anchor 3×3`).

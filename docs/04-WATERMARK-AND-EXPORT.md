# 04 — Watermark (Chuẩn Lightroom) & Batch Export

## 1. Schema Watermark Preset (tính theo tỷ lệ `%`)
Để ảnh xuất ra `1000px` hay `6000px` đều trông **y hệt** bản preview:
- `type`: `'text' | 'graphic'`
- `text` (khi `type === 'text'`):
  - `content`: string
  - `fontFamily`: string
  - `fontStyle`: `'normal' | 'bold' | 'italic' | 'bold-italic'`
  - `align`: `'left' | 'center' | 'right'`
  - `color`: `#RRGGBB`
  - `shadow`: `{ enabled: boolean, opacity: 0..100, offsetPct: 0..10, radiusPct: 0..10, angleDeg: 0..360 }`
- `graphic` (khi `type === 'graphic'`):
  - `logoPath`: string (PNG nền trong suốt)
- `effects`:
  - `opacity`: `0..100`
  - `sizeMode`: `'proportional' | 'fit' | 'fill'`
  - `sizePct`: `1..100` (dùng khi `sizeMode === 'proportional'`)
  - `insetHPct`: `0..50` (lề ngang theo `%` chiều rộng ảnh)
  - `insetVPct`: `0..50` (lề dọc theo `%` chiều cao ảnh)
  - `anchor`: `'top-left' | 'top-center' | 'top-right' | 'center-left' | 'center' | 'center-right' | 'bottom-left' | 'bottom-center' | 'bottom-right'`

## 2. Batch Export Options
- **Định dạng:** `JPEG` | `PNG` | `WebP` | `TIFF`
- **Chất lượng nén:** `1..100` (áp dụng cho JPEG/WebP)
- **Resize:** Không resize | Cạnh dài tối đa (`px`) | Chiều rộng / Chiều cao
- **Không gian màu xuất:** `sRGB` | `Display P3` | `Adobe RGB`
- **Metadata EXIF:** Giữ lại (`true`) hoặc Xóa sạch (`false`)
- **Watermark:** Không gắn hoặc chọn 1 Watermark preset đã lưu
- **Xử lý song song:** Worker pool `rayon` bên Rust; gửi progress `{ done, total, currentFile, error? }` về UI; hỗ trợ nút **Hủy (Cancel)**.

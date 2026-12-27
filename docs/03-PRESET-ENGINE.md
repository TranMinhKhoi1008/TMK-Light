# 03 — Engine Preset & Watched Folder

## 1. Thư viện Preset Toàn Cục (Global Library)
Preset **không gắn chết vào từng folder ảnh**. Khi user thêm 1 file màu, mọi thư mục ảnh / phiên làm việc mới mở đều tự nhận diện thấy preset đó.

- **Bundled presets:** `presets/default/` (đóng gói kèm app khi build).
- **User preset dir (mặc định trên máy):** thư mục config/data chuẩn của OS (do Tauri `app_data_dir` cấp), ví dụ:
  - Linux: `~/.local/share/lumalite/presets/`
  - Windows: `%APPDATA%\lumalite\presets\`
  - macOS: `~/Library/Application Support/lumalite/presets/`
- **Watched Folders (nhiều folder tùy chọn):** user có thể trỏ thêm 1 folder chung để khách thả file màu vào. Rust `notify` theo dõi thay đổi (`Create`, `Modify`, `Remove`) và phát event `presets://updated` về UI.

## 2. Định dạng file màu hỗ trợ
1. **`.xmp`** — Đọc trực tiếp thẻ XML `crs:*` (nhanh, chuẩn Lightroom Classic).
2. **`.dng`** — Quét TIFF/EXIF tag `700` (XMP packet) bên trong file `.dng` để bóc thẻ `crs:*`. Không cần decode toàn bộ pixel ảnh RAW khi nạp preset nên rất nhanh.
3. **`.lrtemplate`** — Parse cú pháp Lua table đơn giản của Lightroom cũ (mapping về cùng `AdjustmentState`).
4. **`.cube` (3D LUT)** — Parse kích thước N (`17`, `33`, `65`...) và nạp vào GPU 3D texture (hoặc atlas 2D nếu WebGL1/fallback).

## 3. Luồng "Tự cân lại & Lưu mặc định"
1. User bấm 1 preset → toàn bộ thanh trượt nhảy theo preset (có thể kéo `Amount 0–200%`).
2. User tự cân lại vài thanh trượt.
3. Bấm **Lưu preset / Lưu mặc định**:
   - Đặt tên + chọn nhóm (Folder preset).
   - Lưu thành file JSON/XMP trong `User preset dir`.
   - Tùy chọn **Đặt làm mặc định (Auto-apply)**: tự áp cho ảnh mới mở khi ảnh đó chưa có chỉnh sửa sidecar.

## 4. Copy / Paste (Sync) Preset cho toàn bộ ảnh
- `Ctrl+C` (Copy Settings) / `Ctrl+Shift+C` (chọn nhóm thông số cần copy).
- `Ctrl+V` (Paste Settings) lên 1 ảnh hoặc **Sync** lên tất cả ảnh đang chọn trong Filmstrip.

# 00 — Đặc Tả Sản Phẩm V1 (Đã Chốt)

## 1. Mục tiêu
Xây dựng app chỉnh ảnh desktop dạng clone rút gọn của **Lightroom Classic (Develop module)**:
- **Nhẹ, mượt 60fps** khi kéo thanh trượt nhờ xử lý GPU.
- **Chạy trực tiếp dạng app cài** trên **Linux, Windows, macOS**.
- **Full định dạng file ảnh:** Ảnh thường (`JPG/JPEG, PNG, WebP, TIFF, BMP, HEIC/HEIF, AVIF`) và ảnh gốc máy ảnh (`RAW: .DNG, .ARW, .CR2, .CR3, .NEF, .RAF, .ORF, .RW2, .PEF...`).

## 2. Tính năng V1 (IN-SCOPE)

### A. Chỉnh màu chuyên sâu (Full Lightroom Develop)
- **Basic / Light:** White Balance (Temp, Tint), Exposure, Contrast, Highlights, Shadows, Whites, Blacks, Texture, Clarity, Dehaze, Vibrance, Saturation.
- **Tone Curve:** Parametric (Highlights, Lights, Darks, Shadows) + Point Curve (RGB, Red, Green, Blue).
- **HSL / Color Mixer:** 8 dải màu (Red, Orange, Yellow, Green, Aqua, Blue, Purple, Magenta) × (Hue, Saturation, Luminance).
- **Color Grading (4 vòng tròn màu):** Shadows, Midtones, Highlights, Global (Hue, Saturation, Luminance) + Blending & Balance.
- **Calibration:** Shadow Tint, Red/Green/Blue Primary (Hue, Saturation).
- **Detail & Effects:** Sharpening, Noise Reduction (Luminance & Color), Vignette, Grain.
- **Histogram & Clipping:** Histogram RGB/Luma trực tiếp, bật/tắt cảnh báo cháy sáng / bết tối.

### B. Preset / File màu (`.dng`, `.xmp`, `.lrtemplate`, `.cube`)
- Có **bộ preset cài sẵn** mặc định khi mở app.
- Nút **Add / Import Preset** → lưu vào thư viện chung của app; **mọi thư mục ảnh / catalog mới mở lên đều tự nhận diện thấy preset đó**.
- **Watched Folder (thư mục preset chung):** khách chỉ cần ném file màu vào folder chung là app tự quét và hiện lên danh sách.
- **Thanh trượt Amount (0% – 200%)** điều chỉnh độ mạnh/nhẹ của preset.
- **Tự cân lại & Lưu mặc định vào hệ thống:** sau khi kéo chỉnh thêm, lưu thành preset hệ thống (có thể chọn Auto-apply cho ảnh mới).
- **Copy / Paste (Sync)** preset hoặc thông số chỉnh cho toàn bộ ảnh đang chọn.

### C. Thao tác & Công cụ chỉnh ảnh
- **Filmstrip** bên dưới để duyệt nhanh cả thư mục ảnh, chọn 1 hoặc nhiều ảnh.
- **Undo / Redo** (lịch sử thao tác).
- **Reset từng mục / Reset toàn bộ**.
- **Before / After:** bấm giữ phím xem nhanh + thanh kéo Split View chia đôi màn hình.
- **Crop / Rotate / Flip / Straighten.**
- **Non-destructive:** lưu trạng thái chỉnh bằng sidecar/JSON cache, không ghi đè ảnh gốc.

### D. Watermark chuẩn Lightroom Classic
- Hỗ trợ 2 chế độ: **Text (chữ)** hoặc **Graphic (ảnh logo PNG nền trong suốt)**.
- Tùy chỉnh Text: nội dung, font, style (bold/italic), căn lề, màu, đổ bóng (**Shadow:** Opacity, Offset, Radius, Angle).
- Hiệu ứng: **Opacity (0–100%)**, **Size** (Proportional / Fit / Fill), **Inset** (Horizontal / Vertical), **Anchor** (lưới 9 vị trí 3×3).
- Lưu được **nhiều mẫu Watermark preset** và có **preview trực tiếp** khi xuất ảnh.

### E. Batch Export
- Xuất 1 ảnh hoặc hàng loạt ảnh.
- Chọn định dạng: `JPEG`, `PNG`, `WebP`, `TIFF`.
- Chọn chất lượng nén (%), resize theo cạnh dài tối đa.
- Tùy chọn giữ hoặc xóa **EXIF metadata**.
- Gắn Watermark preset khi xuất.

## 3. Ngoài phạm vi V1 (OUT-OF-SCOPE)
- Cloud Sync / đồng bộ tài khoản.
- Map (GPS), Book, Slideshow, Print, Web.
- Hệ thống Catalog SQLite khổng lồ như Lightroom Classic.
- **Masking cục bộ** (Linear Gradient, Radial Gradient, Brush, AI Select Subject/Sky) → **chuyển sang V2**.

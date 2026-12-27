# 01 — Kiến Trúc Tổng Thể

## 1. Sơ đồ khối

```text
┌─────────────────────────────────────────────────────────────────┐
│                   Frontend (React + TypeScript)                 │
│  ┌──────────────┐  ┌──────────────────┐  ┌───────────────────┐  │
│  │ UI Panels    │  │ Zustand Store    │  │ WebGL2 Engine     │  │
│  │ Presets      │◄─┤ Adjustments      ├─►│ Float Linear Pipe │  │
│  │ Filmstrip    │  │ Undo/Redo        │  │ Proxy ≤ 2048px    │  │
│  │ Export/WM    │  │ Clipboard/Sync   │  │ 60fps Canvas      │  │
│  └──────┬───────┘  └──────────────────┘  └───────────────────┘  │
└─────────┼───────────────────────────────────────────────────────┘
          │ Tauri IPC (commands + events)
┌─────────▼───────────────────────────────────────────────────────┐
│                      Backend (Tauri v2 / Rust)                  │
│  ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌──────────────┐  │
│  │ image_io   │ │ presets    │ │ watermark  │ │ export       │  │
│  │ RAW + std  │ │ XMP/DNG    │ │ % Text/PNG │ │ rayon pool   │  │
│  │ Proxy/Thumb│ │ LUT + Watch│ │ LR-compat  │ │ Full-res out │  │
│  └────────────┘ └────────────┘ └────────────┘ └──────────────┘  │
│  ┌────────────┐ ┌────────────┐                                  │
│  │ color      │ │ storage    │                                  │
│  │ Linear/ICC │ │ sidecar    │                                  │
│  └────────────┘ └────────────┘                                  │
└─────────────────────────────────────────────────────────────────┘
```

## 2. Thứ tự pipeline xử lý màu (phải GIỐNG NHAU giữa GPU Preview và CPU/GPU Export)
1. Decode ảnh gốc → **Linear RGB float (`f32` / `RGBA16F`)**
2. Áp dụng EXIF Orientation + Crop / Rotate / Flip / Straighten
3. **White Balance** (Temp / Tint)
4. **Exposure** (stop-based: `2^ev`)
5. **Calibration** (Shadow Tint, Red/Green/Blue Primary)
6. **Basic Tone:** Highlights, Shadows, Whites, Blacks, Contrast
7. **Texture / Clarity / Dehaze** (local contrast pass)
8. **Vibrance / Saturation**
9. **Tone Curve** (Parametric + Point Curve RGB & R/G/B)
10. **HSL / Color Mixer** (8 dải màu)
11. **Color Grading** (Shadows / Midtones / Highlights / Global + Blending & Balance)
12. **3D LUT (nếu preset `.cube` được áp)** + **Preset Amount (0–200%)**
13. **Detail:** Sharpening + Noise Reduction
14. **Effects:** Vignette + Grain
15. Convert Linear → Output Color Space (`sRGB` / `Display P3` / `Adobe RGB`)
16. **Watermark** (tính theo `%` kích thước ảnh xuất — chỉ áp dụng khi Preview Watermark hoặc Export)

## 3. Chiến lược hiệu năng (đặc biệt cho máy 8GB RAM)
- **Proxy preview:** Khi mở ảnh, Rust tạo bản thumbnail (`~320px`) cho Filmstrip và bản proxy (`≤ 2048px`) cho Canvas chỉnh sửa.
- **LRU cache:** Giới hạn bộ nhớ giữ tối đa vài ảnh proxy đã giải mã trên RAM; ảnh khác load khi người dùng chọn.
- **Batch Export song song:** Dùng worker pool (`rayon`) chạy nền và bắn event progress về UI để không bao giờ treo giao diện.
- **Tách luồng `.dng`:**
  - Kéo/mở vào khu vực *Mở thư mục ảnh* → đọc pixel RAW (`image_io`).
  - Nút *Add Preset* hoặc thả vào *Watched Preset Folder* → đọc thẻ XMP `crs:` (`presets`).

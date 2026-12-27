# TMK Light

**TMK Light** là ứng dụng chỉnh ảnh desktop **nhẹ, mượt GPU (WebGL2 32-bit Linear)** lấy cảm hứng từ lõi **Develop của Lightroom Classic** — tập trung tối đa vào tốc độ chọn lọc, kéo màu, đồng bộ preset hàng loạt, đóng khung Watermark sự kiện và xuất ảnh chất lượng cao trên **Linux, Windows và macOS**.

- **Phiên bản:** `0.1.0`
- **Nguyên tắc:** **Non-destructive tuyệt đối** — không bao giờ ghi đè ảnh gốc.
- **Tối ưu phần cứng:** Chạy mượt ngay cả trên máy **RAM 8GB** với thư mục **300–1000+ ảnh RAW**.

---

## 1. Tính năng nổi bật

- **Đọc đa định dạng ảnh:** `JPG`, `PNG`, `WebP`, `TIFF`, `BMP` và ảnh `RAW` (`.CR2`, `.CR3`, `.ARW`, `.NEF`, `.DNG`, `.RAF`, `.ORF`, `.RW2`, `.PEF`, `.SRW`, `.RWL` qua **LibRaw**).
- **Lõi màu 32-bit IEC sRGB ↔ Linear chuẩn Lightroom Classic:**
  - `Basic`: Temp, Tint, Exposure, Contrast, Highlights, Shadows, Whites, Blacks, Texture, Clarity, Dehaze, Vibrance, Saturation.
  - `Tone Curve`: Parametric (Shadows/Darks/Lights/Highlights) + Point Curve (`RGB / R / G / B`).
  - `HSL / Color Mixer`: 8 dải màu (`Hue / Sat / Lum`).
  - `Color Grading`: 4 vòng màu (`Shadows / Midtones / Highlights / Global` + `Blending / Balance`).
  - `Calibration`, `Detail` (Sharpen, Noise Reduction Luma/Color), `Effects` (Vignette, Grain).
  - `Crop & Transform`: Kéo cắt trực quan 8 điểm, khóa tỉ lệ thật (`Tự do / 1:1 / 4:5 / 3:2 / 4:3 / 16:9`), xoay `±90°`, lật ngang/dọc, `Straighten (-45°..+45°)`.
- **Biểu đồ Histogram thời gian thực (WebGL2 Offscreen FBO):**
  - Không đơ, không bẹp đỉnh ở ảnh nắng ngoài trời; hiển thị `TB sáng % • Bết tối % • Cháy sáng %`.
  - **Kéo chuột ngang trực tiếp** trên 5 vùng (`Blacks · Shadows · Exposure · Highlights · Whites`), nhấp đúp để reset vùng.
- **Hệ thống Preset toàn cục (30 preset `TMK - ...` tích hợp sẵn):**
  - Hỗ trợ nhập `.xmp`, `.dng` (lấy thông số màu, không giải mã pixel), `.lrtemplate`, và **3D LUT `.cube`**.
  - Thanh trượt **`Amount (0–200%)`**, gắn **Folder chung** (tự nhận file mới mỗi `8 giây`).
  - Khu vực **`★ Preset hay dùng (tối đa 10)`** ghim cố định trên đầu, đổi tên / ẩn preset mặc định ngay trong app.
  - Chống trùng toàn cục tự động theo tên và dấu vân tay thông số màu.
- **Lọc ảnh & Đánh giá sao (`1–5★`):**
  - Gắn sao trực tiếp trên Filmstrip, lọc nhanh `5★ / 4★ / 3★ / 2★ / 1★`, bấm **`Xuất X★`** để xuất ngay nhóm ảnh đã chọn.
  - Con lăn chuột dọc tự cuộn ngang mượt trên dải Filmstrip.
  - Xóa ảnh 2 chế độ an toàn (**gỡ khỏi app** hoặc **xóa vĩnh viễn khỏi ổ cứng**).
- **Watermark sự kiện đa lớp & Batch Export:**
  - Ghép tối đa **4 ảnh PNG cùng lúc** trên **lưới 12 ô (`4×3`)**, tính kích thước/lề theo **`%`** (khớp Preview 100% ở mọi độ phân giải).
  - Xuất hàng loạt (`JPEG / PNG / WebP / TIFF`), 4 chế độ đặt tên file (`Giữ tên gốc`, `TMK-01`, `TMK-01-TenGoc`, `TMK-01 (01 of 18)`), hủy xuất tức thì, đồng bộ màu **GPU ↔ CPU > 99.9%**.
- **An toàn dữ liệu (Sidecar & Catalog Autosave):**
  - Tự động lưu file sidecar `.lumalite.json` non-destructive và chụp ảnh **Catalog atomic** mỗi **10 ảnh** đã chỉnh (chống mất bài khi cúp điện / crash).
- **Giao diện kéo giãn linh hoạt:** Kéo rìa trái (**Presets**), rìa phải (**Inspector**) và rìa dưới (**Filmstrip**) tùy ý; app tự nhớ bố cục.

---

## 2. Phím tắt làm việc nhanh

| Phím tắt | Chức năng |
|---|---|
| `←` / `→` / `Home` / `End` | Chuyển ảnh trước / sau / đầu / cuối |
| `↑` / `↓` *(khi rê chuột ở bảng chỉnh phải)* | Tăng / giảm nhẹ thông số đang trỏ (`Shift` = `2×`) |
| `1` – `5` / `0` | Đánh dấu `1–5★` cho ảnh / bỏ sao |
| `Delete` → `↑ / ↓` → `Enter` | Mở hộp xóa ảnh, chọn phương án 1 (an toàn) hoặc 2 (ổ cứng), xác nhận ngay |
| `\` | Bật / tắt xem ảnh gốc Trước / Sau |
| `R` / `Enter` / `Esc` | Mở / hoàn tất / thoát chế độ cắt khung `Crop` |
| `J` | Bật / tắt cảnh báo cháy sáng (đỏ) & bết tối (xanh) |
| `Ctrl + Z` / `Ctrl + Shift + Z` (`Ctrl + Y`) | Undo / Redo |
| `Ctrl + C` / `Ctrl + A` / `Ctrl + V` | Copy thông số màu / chọn toàn bộ ảnh / dán *(từ > 4 ảnh sẽ hỏi riêng Màu & Crop)* |
| `Ctrl + E` | Mở hộp **Export & Watermark sự kiện** |
| **Nhấp đúp vào ảnh** | Đưa mức Zoom/Pan về `100%` |
| **Con lăn chuột trên Filmstrip** | Cuộn ngang dải ảnh |

---

## 3. Hướng dẫn cài đặt cho người dùng

### Linux (Ubuntu / Debian / CaramOS / Linux Mint)
Cài đặt bằng file `.deb`:
```bash
sudo dpkg -i "TMK Light_0.1.0_amd64.deb"
```
*(Khi cập nhật từ bản cũ: `sudo rm -rf "/usr/lib/TMK Light/_up_/presets/default" && sudo dpkg -i "TMK Light_0.1.0_amd64.deb"`)*

Mở ứng dụng từ Menu ứng dụng (**TMK Light**) hoặc chạy:
```bash
/usr/bin/lumalite
```

### Windows (10 / 11 — 64-bit)
1. Tải file cài đặt **`TMK Light_0.1.0_x64-setup.exe`** *(hoặc `.msi`)* từ trang Releases.
2. Chạy file cài đặt và làm theo hướng dẫn (ứng dụng sử dụng WebView2 có sẵn trên Windows 10/11).

### macOS (Apple Silicon M1/M2/M3/M4 & Intel)
1. Tải file **`TMK Light_0.1.0_aarch64.dmg`** *(Apple Silicon)* hoặc **`TMK Light_0.1.0_x64.dmg`** *(Intel)* từ trang Releases.
2. Mở file `.dmg` và kéo **TMK Light** vào thư mục **Applications**.
3. Nếu macOS báo cảnh báo ứng dụng chưa notarized (lần mở đầu): nhấp chuột phải vào **TMK Light** → **Open** → **Open**.

---

## 4. Hướng dẫn build & đóng gói 3 nền tảng (Dành cho lập trình viên)

### Chạy môi trường dev
```bash
npm install
npm run typecheck
cargo check --manifest-path src-tauri/Cargo.toml
npm run tauri dev
```

### Đóng gói trên máy hiện tại (Linux)
```bash
CARGO_BUILD_JOBS=2 npm run tauri build -- --bundles deb
```
File đầu ra nằm tại:
`src-tauri/target/release/bundle/deb/TMK Light_0.1.0_amd64.deb`

### Đóng gói tự động cả Linux, Windows & macOS qua GitHub Actions
Dự án đã tích hợp sẵn workflow tại [`.github/workflows/release.yml`](.github/workflows/release.yml).
1. Đưa mã nguồn lên GitHub repository.
2. Tạo tag phiên bản và push:
   ```bash
   git tag v0.1.0
   git push origin v0.1.0
   ```
3. GitHub Actions sẽ tự động build song song trên **Ubuntu** (`.deb` / `.AppImage`), **Windows** (`.exe` / `.msi`), và **macOS** (`.dmg` cho cả Apple Silicon `M-series` và `Intel`).

*(Lưu ý: Vì lý do kỹ thuật của Tauri v2, bản cài **macOS `.dmg`** bắt buộc phải build trên macOS/Xcode runner và **Windows `.exe`/`.msi`** nên build trên Windows runner — không thể đóng gói trực tiếp file cài Windows/macOS trên máy Linux thuần.)*

---

## 5. Bản quyền thư viện bên thứ ba
Xem chi tiết báo cáo kiểm tra bản quyền (`0` gói `GPL/AGPL/SSPL`) tại [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

- **LibRaw** (`LGPL-2.1`): liên kết động (`libraw`).
- Toàn bộ dependency npm & Rust khác: `MIT`, `Apache-2.0`, `BSD-2/3-Clause`, `ISC`, `MPL-2.0`.

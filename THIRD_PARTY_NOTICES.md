# THIRD_PARTY_NOTICES.md — Kiểm Tra Bản Quyền & Giấy Phép Thư Viện

> Cập nhật tự động ngày `2026-12-23` trên toàn bộ **77 npm packages**, **408 Rust crates**, và thư viện hệ thống **LibRaw**.

## 1. Kết luận tổng quan
- **KHÔNG có** bất kỳ package/crate nào dùng giấy phép **GPL / AGPL / SSPL** hay proprietary lây nhiễm.
- **Đủ điều kiện phát hành thương mại / đóng mã nguồn**, với 2 lưu ý tuân thủ chuẩn bên dưới (`LibRaw LGPL-2.1` và `MPL-2.0`).

## 2. Frontend (`package-lock.json` — 77 packages)
- **Giấy phép:** `MIT` (62), `ISC` (6), `MIT OR Apache-2.0` (5), `Apache-2.0` (2), `BSD-3-Clause` (1), `CC-BY-4.0` (1 — dữ liệu `caniuse-lite`, chỉ cần ghi nguồn).
- **Ghi chú:** 5 file `package.json` con trong `nanoid`, `rollup`, `vite` không lặp lại trường `license`; package gốc đều là `MIT`.
- **Vi phạm / GPL / AGPL:** `0`.

## 3. Backend Rust (`src-tauri/Cargo.lock` — 408 crates)
- **Giấy phép permissive (402 crates):** `MIT`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC`, `Zlib`, `Unlicense`, `Unicode-3.0`, `CC0-1.0`.
- **Weak copyleft `MPL-2.0` (5 crates — do Tauri kéo vào):**
  - `cssparser`, `cssparser-macros`, `dtoa-short`, `option-ext`, `selectors`
  - **Tuân thủ:** Hoàn toàn hợp lệ khi phát hành app đóng mã nguồn miễn là **không sửa trực tiếp mã nguồn** của 5 crate này (nếu sửa thì chỉ cần công khai phần sửa của chính crate đó).
- **Vi phạm / GPL / AGPL:** `0`.

## 4. Thư viện C hệ thống: `LibRaw` (`0.21.2`)
- **Giấy phép:** `LGPL-2.1 OR CDDL-1.0` (`https://www.libraw.org/`).
- **Lưu ý tuân thủ bắt buộc khi phân phối app:**
  - **PHẢI liên kết động** (`libraw.so` / `libraw.dll` / `libraw.dylib`) — đúng với cấu hình `cargo:rustc-link-lib=raw` hiện tại trong `src-tauri/build.rs`.
  - **KHÔNG liên kết tĩnh** nếu muốn giữ mã nguồn app đóng.
  - Kèm thông báo ghi công `LibRaw` + link mã nguồn gốc trong mục `About / Credits` hoặc đi kèm file này khi phát hành.

## 5. Sở hữu trí tuệ, Thương hiệu & Bằng sáng chế
- **Định dạng `.dng` và metadata XMP `crs:`:** Đều dựa trên đặc tả công khai miễn phí bản quyền của Adobe (open specs). App chỉ **đọc metadata thông số**, không sao chép mã nguồn hay profile độc quyền của Adobe.
- **Thương hiệu:** Không dùng tên/logo "Lightroom", "Adobe" trong bản phát hành chính thức.
- **Codec `HEIC/HEVC (H.265)`:** Đang **chưa tích hợp** — nếu sau này đóng gói thương mại cần cân nhắc kỹ bằng sáng chế HEVC; `JPEG / PNG / WebP / TIFF / BMP` và `RAW` (qua `LibRaw`) hiện tại đều sạch.

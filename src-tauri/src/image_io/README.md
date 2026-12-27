# src-tauri/src/image_io

Đọc **full định dạng ảnh** (cả ảnh thường và RAW), xoay đúng EXIF Orientation, sinh thumbnail (`~320px`) và proxy (`≤ 2048px`) nhanh và nhẹ RAM.

## Định dạng mục tiêu
- Ảnh thường: `JPG/JPEG`, `PNG`, `WebP`, `TIFF`, `BMP`, `HEIC/HEIF`, `AVIF` (`image` crate + `libheif-rs` tận dụng `libheif-dev` có sẵn trên máy).
- Ảnh RAW: `.DNG`, `.ARW`, `.CR2`, `.CR3`, `.NEF`, `.RAF`, `.ORF`, `.RW2`, `.PEF` (`LibRaw` FFI / `libraw-rs` hoặc `rawloader`).

## File dự kiến
- `mod.rs`
- `decoder.rs` — Tự chọn decoder theo phần mở rộng / magic bytes.
- `raw.rs` — Wrapper đọc RAW ở 16-bit linear RGB.
- `exif.rs` — Đọc Orientation, metadata cơ bản, và sao chép/strip EXIF khi export.
- `proxy.rs` — Downscale sinh thumbnail & proxy + LRU disk/memory cache.

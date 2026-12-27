# src-tauri/src/presets

Quản lý thư viện Preset toàn cục, parser file màu từ trên mạng, và Watched Folder tự động nhận diện file mới.

## File dự kiến
- `mod.rs`
- `xmp_parser.rs` — Đọc thẻ `crs:*` từ file `.xmp` và từ TIFF/EXIF tag `700` bên trong file `.dng` (không decode pixel RAW).
- `lrtemplate_parser.rs` — Parse file `.lrtemplate` cũ của Lightroom.
- `cube_parser.rs` — Parse 3D LUT `.cube` (17/33/65).
- `library.rs` — Gom bundled presets (`presets/default/`) + user presets (`app_data_dir/presets/`) + watched folders.
- `watcher.rs` — Theo dõi folder preset chung bằng crate `notify`, phát event `presets://updated`.

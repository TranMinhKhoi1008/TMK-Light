# src-tauri/src/commands

Tauri IPC command handlers (giao tiếp Frontend ↔ Rust backend). Mỏng, chỉ validate input rồi gọi sang các module `image_io`, `presets`, `watermark`, `export`, `storage`.

## File dự kiến
- `mod.rs`
- `photo_cmds.rs` — `open_folder`, `load_thumbnail`, `load_proxy`
- `preset_cmds.rs` — `list_presets`, `import_preset`, `save_preset`, `set_default_preset`, `add_watched_folder`
- `export_cmds.rs` — `export_batch`, `cancel_export`, `list_watermarks`, `save_watermark`
- `storage_cmds.rs` — `load_sidecar`, `save_sidecar`, `load_settings`, `save_settings`

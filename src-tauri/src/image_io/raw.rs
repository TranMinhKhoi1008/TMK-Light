use image::{DynamicImage, RgbImage};
use std::path::Path;

use super::exif::{apply_orientation, read_orientation, read_orientation_from_bytes};

#[cfg(has_libraw)]
mod ffi {
    use std::ffi::{c_char, c_float, c_int, c_uint, c_void};

    pub const LIBRAW_IMAGE_JPEG: c_int = 1;
    pub const LIBRAW_IMAGE_BITMAP: c_int = 2;

    #[repr(C)]
    pub struct LibRawProcessedImage {
        pub image_type: c_int,
        pub height: u16,
        pub width: u16,
        pub colors: u16,
        pub bits: u16,
        pub data_size: c_uint,
        pub data: [u8; 1],
    }

    extern "C" {
        pub fn libraw_init(flags: c_uint) -> *mut c_void;
        pub fn libraw_open_file(lr: *mut c_void, file_name: *const c_char) -> c_int;
        pub fn libraw_unpack(lr: *mut c_void) -> c_int;
        pub fn libraw_unpack_thumb(lr: *mut c_void) -> c_int;
        pub fn libraw_adjust_sizes_info_only(lr: *mut c_void) -> c_int;
        pub fn libraw_get_iwidth(lr: *mut c_void) -> c_int;
        pub fn libraw_get_iheight(lr: *mut c_void) -> c_int;
        pub fn libraw_get_cam_mul(lr: *mut c_void, index: c_int) -> c_float;
        pub fn libraw_set_user_mul(lr: *mut c_void, index: c_int, val: c_float);
        pub fn libraw_set_output_color(lr: *mut c_void, value: c_int);
        pub fn libraw_set_output_bps(lr: *mut c_void, value: c_int);
        pub fn libraw_set_gamma(lr: *mut c_void, index: c_int, value: c_float);
        pub fn libraw_dcraw_process(lr: *mut c_void) -> c_int;
        pub fn libraw_dcraw_make_mem_image(
            lr: *mut c_void,
            errc: *mut c_int,
        ) -> *mut LibRawProcessedImage;
        pub fn libraw_dcraw_make_mem_thumb(
            lr: *mut c_void,
            errc: *mut c_int,
        ) -> *mut LibRawProcessedImage;
        pub fn libraw_dcraw_clear_mem(img: *mut LibRawProcessedImage);
        pub fn libraw_close(lr: *mut c_void);
    }
}

pub enum EmbeddedPreview {
    JpegBytes(Vec<u8>),
    Bitmap(DynamicImage),
}

#[cfg(has_libraw)]
fn processed_to_dynamic(info: &ffi::LibRawProcessedImage) -> Result<DynamicImage, String> {
    let w = info.width as u32;
    let h = info.height as u32;
    let colors = info.colors as usize;
    let bits = info.bits;
    let raw_bytes = unsafe { std::slice::from_raw_parts(info.data.as_ptr(), info.data_size as usize) };

    if bits == 8 && colors == 3 {
        let rgb = RgbImage::from_raw(w, h, raw_bytes.to_vec())
            .ok_or_else(|| "Buffer RGB8 RAW sai kích thước".to_string())?;
        Ok(DynamicImage::ImageRgb8(rgb))
    } else if bits == 16 && colors == 3 {
        let mut buf = Vec::with_capacity((w * h * 3) as usize);
        for chunk in raw_bytes.chunks_exact(2) {
            let v = u16::from_ne_bytes([chunk[0], chunk[1]]);
            buf.push((v >> 8) as u8);
        }
        let rgb = RgbImage::from_raw(w, h, buf)
            .ok_or_else(|| "Buffer RGB16 RAW sai kích thước".to_string())?;
        Ok(DynamicImage::ImageRgb8(rgb))
    } else {
        Err(format!("Chưa hỗ trợ RAW output bits={bits}, colors={colors}"))
    }
}

/// Zero-reencode fast path: extracts the embedded JPEG bytes or bitmap preview inside a RAW file.
/// Returning raw JPEG bytes directly avoids decode+resize+reencode (~20-50x faster proxy loading).
pub fn extract_raw_embedded_preview(path: &Path) -> Result<EmbeddedPreview, String> {
    #[cfg(has_libraw)]
    {
        use std::ffi::CString;

        let path_str = path
            .to_str()
            .ok_or_else(|| "Đường dẫn RAW không hợp lệ (UTF-8)".to_string())?;
        let c_path =
            CString::new(path_str).map_err(|_| "Đường dẫn RAW chứa ký tự null".to_string())?;

        unsafe {
            let lr = ffi::libraw_init(0);
            if lr.is_null() {
                return Err("Không khởi tạo được LibRaw".to_string());
            }

            let res = (|| -> Result<EmbeddedPreview, String> {
                if ffi::libraw_open_file(lr, c_path.as_ptr()) != 0 {
                    return Err("LibRaw không mở được file RAW".to_string());
                }
                if ffi::libraw_unpack_thumb(lr) != 0 {
                    return Err("RAW không có ảnh preview nhúng".to_string());
                }

                let mut errc: std::ffi::c_int = 0;
                let mem = ffi::libraw_dcraw_make_mem_thumb(lr, &mut errc);
                if mem.is_null() || errc != 0 {
                    return Err(format!("LibRaw không xuất được preview nhúng (code {errc})"));
                }

                let out = {
                    let info = &*mem;
                    if info.image_type == ffi::LIBRAW_IMAGE_JPEG {
                        let bytes =
                            std::slice::from_raw_parts(info.data.as_ptr(), info.data_size as usize);
                        Ok(EmbeddedPreview::JpegBytes(bytes.to_vec()))
                    } else if info.image_type == ffi::LIBRAW_IMAGE_BITMAP {
                        processed_to_dynamic(info).map(EmbeddedPreview::Bitmap)
                    } else {
                        Err("Định dạng preview nhúng chưa hỗ trợ".to_string())
                    }
                };

                ffi::libraw_dcraw_clear_mem(mem);
                out
            })();

            ffi::libraw_close(lr);
            res
        }
    }

    #[cfg(not(has_libraw))]
    {
        let _ = path;
        Err("Bản build này chưa liên kết LibRaw".to_string())
    }
}

/// Full RAW decode (demosaicing) with As-Shot Camera White Balance and sRGB transfer curve.
/// NOTE: LibRaw's `libraw_dcraw_process` ALREADY rotates the output upright according to EXIF
/// (`params.user_flip = -1` by default), so callers MUST NOT apply EXIF orientation a second time!
pub fn decode_raw(path: &Path) -> Result<DynamicImage, String> {
    #[cfg(has_libraw)]
    {
        use std::ffi::CString;

        let path_str = path
            .to_str()
            .ok_or_else(|| "Đường dẫn RAW không hợp lệ (UTF-8)".to_string())?;
        let c_path =
            CString::new(path_str).map_err(|_| "Đường dẫn RAW chứa ký tự null".to_string())?;

        unsafe {
            let lr = ffi::libraw_init(0);
            if lr.is_null() {
                return Err("Không khởi tạo được LibRaw".to_string());
            }

            let res = (|| -> Result<DynamicImage, String> {
                if ffi::libraw_open_file(lr, c_path.as_ptr()) != 0 {
                    return Err("LibRaw không mở được file RAW".to_string());
                }

                // Apply As-Shot Camera White Balance (prevents muddy yellow/green D65 mismatch!)
                let m0 = ffi::libraw_get_cam_mul(lr, 0);
                let m1 = ffi::libraw_get_cam_mul(lr, 1);
                let m2 = ffi::libraw_get_cam_mul(lr, 2);
                let m3 = ffi::libraw_get_cam_mul(lr, 3);
                if m0 > 0.0 && m1 > 0.0 && m2 > 0.0 {
                    ffi::libraw_set_user_mul(lr, 0, m0);
                    ffi::libraw_set_user_mul(lr, 1, m1);
                    ffi::libraw_set_user_mul(lr, 2, m2);
                    ffi::libraw_set_user_mul(lr, 3, if m3 > 0.0 { m3 } else { m1 });
                }

                // Standard sRGB color space (1) + 8-bit + standard sRGB gamma (1/2.4, 12.92)
                ffi::libraw_set_output_color(lr, 1);
                ffi::libraw_set_output_bps(lr, 8);
                ffi::libraw_set_gamma(lr, 0, 1.0 / 2.4);
                ffi::libraw_set_gamma(lr, 1, 12.92);

                if ffi::libraw_unpack(lr) != 0 {
                    return Err("LibRaw không unpack được dữ liệu RAW".to_string());
                }
                if ffi::libraw_dcraw_process(lr) != 0 {
                    return Err("LibRaw xử lý RAW thất bại".to_string());
                }

                let mut errc: std::ffi::c_int = 0;
                let mem = ffi::libraw_dcraw_make_mem_image(lr, &mut errc);
                if mem.is_null() || errc != 0 {
                    return Err(format!("LibRaw xuất ảnh bộ nhớ lỗi (code {errc})"));
                }

                let out = {
                    let info = &*mem;
                    if info.image_type != ffi::LIBRAW_IMAGE_BITMAP {
                        Err("LibRaw trả về định dạng chưa hỗ trợ".to_string())
                    } else {
                        processed_to_dynamic(info)
                    }
                };

                ffi::libraw_dcraw_clear_mem(mem);
                out
            })();

            ffi::libraw_close(lr);
            res
        }
    }

    #[cfg(not(has_libraw))]
    {
        let _ = path;
        Err("Bản build này chưa liên kết LibRaw để giải mã file RAW".to_string())
    }
}

/// Reads the RAW sensor's true oriented long edge (`max(iwidth, iheight)`) without unpacking pixels.
fn read_raw_sensor_long_edge(path: &Path) -> Option<u32> {
    #[cfg(has_libraw)]
    {
        use std::ffi::CString;
        let c_path = CString::new(path.to_str()?).ok()?;
        unsafe {
            let lr = ffi::libraw_init(0);
            if lr.is_null() {
                return None;
            }
            let out = if ffi::libraw_open_file(lr, c_path.as_ptr()) == 0 {
                let _ = ffi::libraw_adjust_sizes_info_only(lr);
                let w = ffi::libraw_get_iwidth(lr).max(0) as u32;
                let h = ffi::libraw_get_iheight(lr).max(0) as u32;
                let m = w.max(h);
                if m > 0 { Some(m) } else { None }
            } else {
                None
            };
            ffi::libraw_close(lr);
            out
        }
    }
    #[cfg(not(has_libraw))]
    {
        let _ = path;
        None
    }
}

/// Decodes a RAW file for Export so that it matches the Viewport preview 1:1 in both color AND orientation:
/// - If the camera embedded a full/high-res JPEG (>= 80% of sensor long edge, e.g. 6000x4000 on Canon CR2/CR3,
///   Nikon NEF, Fuji RAF, or >= requested `max_long_edge`), decode that exact camera-rendered JPEG and orient it
///   ONCE using its own EXIF tag (identical to `<img src="blob:...">` in the Viewport!).
/// - Otherwise fall back to `decode_raw` (with As-Shot Camera WB + sRGB gamma, already oriented upright by LibRaw).
pub fn decode_raw_for_export(path: &Path, max_long_edge: Option<u32>) -> Result<DynamicImage, String> {
    if let Ok(preview) = extract_raw_embedded_preview(path) {
        match preview {
            EmbeddedPreview::JpegBytes(bytes) if bytes.len() >= 16_384 => {
                if let Ok(decoded) = image::load_from_memory(&bytes) {
                    let orient = read_orientation_from_bytes(&bytes)
                        .unwrap_or_else(|| read_orientation(path));
                    let oriented = apply_orientation(decoded, orient);
                    let emb_long = oriented.width().max(oriented.height());
                    let sensor_long = read_raw_sensor_long_edge(path).unwrap_or(emb_long);
                    let target_ok = match max_long_edge {
                        Some(req) if req > 0 => emb_long >= req,
                        _ => emb_long * 100 >= sensor_long * 80,
                    };
                    if target_ok {
                        return Ok(oriented);
                    }
                }
            }
            EmbeddedPreview::Bitmap(bmp) => {
                let orient = read_orientation(path);
                let oriented = apply_orientation(bmp, orient);
                let emb_long = oriented.width().max(oriented.height());
                let sensor_long = read_raw_sensor_long_edge(path).unwrap_or(emb_long);
                let target_ok = match max_long_edge {
                    Some(req) if req > 0 => emb_long >= req,
                    _ => emb_long * 100 >= sensor_long * 80,
                };
                if target_ok {
                    return Ok(oriented);
                }
            }
            _ => {}
        }
    }

    decode_raw(path)
}

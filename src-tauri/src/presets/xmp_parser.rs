use std::fs;
use std::path::Path;

use super::schema::AdjustmentState;

/// Extracts the XMP packet (`<x:xmpmeta ... </x:xmpmeta>`) from a `.xmp` text file
/// or embedded inside a binary `.dng` RAW preset WITHOUT decoding any pixels.
pub fn extract_xmp_packet(path: &Path) -> Result<String, String> {
    let bytes = fs::read(path).map_err(|e| format!("Không đọc được file preset {}: {e}", path.display()))?;
    let start_tag = b"<x:xmpmeta";
    let end_tag = b"</x:xmpmeta>";

    if let Some(start) = find_subslice(&bytes, start_tag) {
        if let Some(rel_end) = find_subslice(&bytes[start..], end_tag) {
            let end = start + rel_end + end_tag.len();
            return Ok(String::from_utf8_lossy(&bytes[start..end]).into_owned());
        }
    }

    // Fallback for plain XMP files that omit <x:xmpmeta> wrapper
    let text = String::from_utf8_lossy(&bytes);
    if text.contains("crs:") {
        Ok(text.into_owned())
    } else {
        Err("File không chứa metadata màu XMP (crs:)".to_string())
    }
}

fn find_subslice(haystack: &[u8], needle: &[u8]) -> Option<usize> {
    haystack.windows(needle.len()).position(|w| w == needle)
}

fn parse_attr_f32(xml: &str, key: &str) -> Option<f32> {
    // Matches `crs:Key="12.34"` or `crs:Key="+12.34"`
    let needle = format!("crs:{key}=\"");
    let start = xml.find(&needle)? + needle.len();
    let end = xml[start..].find('"')? + start;
    xml[start..end].trim().trim_start_matches('+').parse::<f32>().ok()
}

fn parse_attr_str(xml: &str, key: &str) -> Option<String> {
    let needle = format!("crs:{key}=\"");
    let start = xml.find(&needle)? + needle.len();
    let end = xml[start..].find('"')? + start;
    Some(xml[start..end].trim().to_string())
}

fn parse_curve_seq(xml: &str, tag: &str) -> Option<Vec<[f32; 2]>> {
    let open = format!("<crs:{tag}");
    let start = xml.find(&open)?;
    let close = format!("</crs:{tag}>");
    let end = xml[start..].find(&close)? + start;
    let block = &xml[start..end];

    let mut pts = Vec::new();
    let mut cursor = 0;
    while let Some(li_s) = block[cursor..].find("<rdf:li>") {
        let val_start = cursor + li_s + "<rdf:li>".len();
        let Some(li_e) = block[val_start..].find("</rdf:li>") else {
            break;
        };
        let raw = block[val_start..val_start + li_e].trim();
        let mut parts = raw.split(',').map(|p| p.trim().parse::<f32>().ok());
        if let (Some(Some(x)), Some(Some(y))) = (parts.next(), parts.next()) {
            pts.push([x.clamp(0.0, 255.0), y.clamp(0.0, 255.0)]);
        }
        cursor = val_start + li_e + "</rdf:li>".len();
    }

    if pts.len() >= 2 {
        Some(pts)
    } else {
        None
    }
}

pub fn parse_xmp_preset(path: &Path) -> Result<(String, AdjustmentState), String> {
    let xml = extract_xmp_packet(path)?;
    let mut adj = AdjustmentState::default();

    // Temperature: prefer IncrementalTemperature (-100..100), else map Kelvin (2000..50000 centered ~5500)
    if let Some(inc_t) = parse_attr_f32(&xml, "IncrementalTemperature") {
        adj.temp = inc_t.clamp(-100.0, 100.0);
    } else if let Some(kelvin) = parse_attr_f32(&xml, "Temperature") {
        adj.temp = ((kelvin - 5500.0) / 45.0).clamp(-100.0, 100.0);
    }

    if let Some(inc_tint) = parse_attr_f32(&xml, "IncrementalTint") {
        adj.tint = inc_tint.clamp(-150.0, 150.0);
    } else if let Some(v) = parse_attr_f32(&xml, "Tint") {
        adj.tint = v.clamp(-150.0, 150.0);
    }

    if let Some(v) = parse_attr_f32(&xml, "Exposure2012") {
        adj.exposure = v.clamp(-5.0, 5.0);
    }
    if let Some(v) = parse_attr_f32(&xml, "Contrast2012") {
        adj.contrast = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_attr_f32(&xml, "Highlights2012") {
        adj.highlights = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_attr_f32(&xml, "Shadows2012") {
        adj.shadows = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_attr_f32(&xml, "Whites2012") {
        adj.whites = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_attr_f32(&xml, "Blacks2012") {
        adj.blacks = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_attr_f32(&xml, "Texture") {
        adj.texture = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_attr_f32(&xml, "Clarity2012") {
        adj.clarity = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_attr_f32(&xml, "Dehaze") {
        adj.dehaze = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_attr_f32(&xml, "Vibrance") {
        adj.vibrance = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_attr_f32(&xml, "Saturation") {
        adj.saturation = v.clamp(-100.0, 100.0);
    }

    // Parametric Curve
    if let Some(v) = parse_attr_f32(&xml, "ParametricHighlights") {
        adj.curve.parametric_highlights = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_attr_f32(&xml, "ParametricLights") {
        adj.curve.parametric_lights = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_attr_f32(&xml, "ParametricDarks") {
        adj.curve.parametric_darks = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_attr_f32(&xml, "ParametricShadows") {
        adj.curve.parametric_shadows = v.clamp(-100.0, 100.0);
    }

    // Point Curves
    if let Some(pts) = parse_curve_seq(&xml, "ToneCurvePV2012") {
        adj.curve.rgb = pts;
    }
    if let Some(pts) = parse_curve_seq(&xml, "ToneCurvePV2012Red") {
        adj.curve.red = pts;
    }
    if let Some(pts) = parse_curve_seq(&xml, "ToneCurvePV2012Green") {
        adj.curve.green = pts;
    }
    if let Some(pts) = parse_curve_seq(&xml, "ToneCurvePV2012Blue") {
        adj.curve.blue = pts;
    }

    // HSL 8 bands
    macro_rules! read_hsl {
        ($field:ident, $name:expr) => {
            if let Some(v) = parse_attr_f32(&xml, concat!("HueAdjustment", $name)) {
                adj.hsl.$field.hue = v.clamp(-100.0, 100.0);
            }
            if let Some(v) = parse_attr_f32(&xml, concat!("SaturationAdjustment", $name)) {
                adj.hsl.$field.sat = v.clamp(-100.0, 100.0);
            }
            if let Some(v) = parse_attr_f32(&xml, concat!("LuminanceAdjustment", $name)) {
                adj.hsl.$field.lum = v.clamp(-100.0, 100.0);
            }
        };
    }
    read_hsl!(red, "Red");
    read_hsl!(orange, "Orange");
    read_hsl!(yellow, "Yellow");
    read_hsl!(green, "Green");
    read_hsl!(aqua, "Aqua");
    read_hsl!(blue, "Blue");
    read_hsl!(purple, "Purple");
    read_hsl!(magenta, "Magenta");

    // Color Grading 4-way (with SplitToning fallback for older presets)
    adj.grading.shadows.hue = parse_attr_f32(&xml, "ColorGradeShadowHue")
        .or_else(|| parse_attr_f32(&xml, "SplitToningShadowHue"))
        .unwrap_or(0.0)
        .clamp(0.0, 360.0);
    adj.grading.shadows.sat = parse_attr_f32(&xml, "ColorGradeShadowSat")
        .or_else(|| parse_attr_f32(&xml, "SplitToningShadowSaturation"))
        .unwrap_or(0.0)
        .clamp(0.0, 100.0);
    adj.grading.shadows.lum = parse_attr_f32(&xml, "ColorGradeShadowLum")
        .unwrap_or(0.0)
        .clamp(-100.0, 100.0);

    adj.grading.midtones.hue = parse_attr_f32(&xml, "ColorGradeMidtoneHue")
        .unwrap_or(0.0)
        .clamp(0.0, 360.0);
    adj.grading.midtones.sat = parse_attr_f32(&xml, "ColorGradeMidtoneSat")
        .unwrap_or(0.0)
        .clamp(0.0, 100.0);
    adj.grading.midtones.lum = parse_attr_f32(&xml, "ColorGradeMidtoneLum")
        .unwrap_or(0.0)
        .clamp(-100.0, 100.0);

    adj.grading.highlights.hue = parse_attr_f32(&xml, "ColorGradeHighlightHue")
        .or_else(|| parse_attr_f32(&xml, "SplitToningHighlightHue"))
        .unwrap_or(0.0)
        .clamp(0.0, 360.0);
    adj.grading.highlights.sat = parse_attr_f32(&xml, "ColorGradeHighlightSat")
        .or_else(|| parse_attr_f32(&xml, "SplitToningHighlightSaturation"))
        .unwrap_or(0.0)
        .clamp(0.0, 100.0);
    adj.grading.highlights.lum = parse_attr_f32(&xml, "ColorGradeHighlightLum")
        .unwrap_or(0.0)
        .clamp(-100.0, 100.0);

    adj.grading.global.hue = parse_attr_f32(&xml, "ColorGradeGlobalHue")
        .unwrap_or(0.0)
        .clamp(0.0, 360.0);
    adj.grading.global.sat = parse_attr_f32(&xml, "ColorGradeGlobalSat")
        .unwrap_or(0.0)
        .clamp(0.0, 100.0);
    adj.grading.global.lum = parse_attr_f32(&xml, "ColorGradeGlobalLum")
        .unwrap_or(0.0)
        .clamp(-100.0, 100.0);

    if let Some(v) = parse_attr_f32(&xml, "ColorGradeBlending") {
        adj.grading.blending = v.clamp(0.0, 100.0);
    }
    if let Some(v) = parse_attr_f32(&xml, "SplitToningBalance") {
        adj.grading.balance = v.clamp(-100.0, 100.0);
    }

    // Calibration
    if let Some(v) = parse_attr_f32(&xml, "ShadowTint") {
        adj.calibration.shadow_tint = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_attr_f32(&xml, "RedHue") {
        adj.calibration.red_hue = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_attr_f32(&xml, "RedSaturation") {
        adj.calibration.red_sat = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_attr_f32(&xml, "GreenHue") {
        adj.calibration.green_hue = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_attr_f32(&xml, "GreenSaturation") {
        adj.calibration.green_sat = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_attr_f32(&xml, "BlueHue") {
        adj.calibration.blue_hue = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_attr_f32(&xml, "BlueSaturation") {
        adj.calibration.blue_sat = v.clamp(-100.0, 100.0);
    }

    // Detail & Effects
    if let Some(v) = parse_attr_f32(&xml, "Sharpness") {
        adj.detail.sharpen_amount = v.clamp(0.0, 150.0);
    }
    if let Some(v) = parse_attr_f32(&xml, "SharpenRadius") {
        adj.detail.sharpen_radius = v.clamp(0.5, 3.0);
    }
    if let Some(v) = parse_attr_f32(&xml, "LuminanceSmoothing") {
        adj.detail.noise_luma = v.clamp(0.0, 100.0);
    }
    if let Some(v) = parse_attr_f32(&xml, "ColorNoiseReduction") {
        adj.detail.noise_color = v.clamp(0.0, 100.0);
    }
    if let Some(v) = parse_attr_f32(&xml, "PostCropVignetteAmount") {
        adj.effects.vignette_amount = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_attr_f32(&xml, "PostCropVignetteMidpoint") {
        adj.effects.vignette_midpoint = v.clamp(0.0, 100.0);
    }
    if let Some(v) = parse_attr_f32(&xml, "PostCropVignetteRoundness") {
        adj.effects.vignette_roundness = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_attr_f32(&xml, "PostCropVignetteFeather") {
        adj.effects.vignette_feather = v.clamp(0.0, 100.0);
    }
    if let Some(v) = parse_attr_f32(&xml, "GrainAmount") {
        adj.effects.grain_amount = v.clamp(0.0, 100.0);
    }
    if let Some(v) = parse_attr_f32(&xml, "GrainSize") {
        adj.effects.grain_size = v.clamp(0.0, 100.0);
    }
    if let Some(v) = parse_attr_f32(&xml, "GrainRoughness") {
        adj.effects.grain_roughness = v.clamp(0.0, 100.0);
    }

    let name = parse_attr_str(&xml, "Name")
        .filter(|s| !s.trim().is_empty())
        .or_else(|| {
            path.file_stem()
                .and_then(|s| s.to_str())
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
        })
        .unwrap_or_else(|| "Preset".to_string());

    Ok((name, adj))
}

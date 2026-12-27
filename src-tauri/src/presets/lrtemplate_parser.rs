use std::fs;
use std::path::Path;

use super::schema::AdjustmentState;

fn parse_lua_f32(src: &str, key: &str) -> Option<f32> {
    // Matches `Key = 12.34,` inside legacy Lightroom .lrtemplate files
    let needle = format!("{key} =");
    let start = src.find(&needle)? + needle.len();
    let rest = src[start..].trim_start();
    let end = rest
        .find(|c: char| !(c.is_ascii_digit() || c == '.' || c == '-' || c == '+'))
        .unwrap_or(rest.len());
    rest[..end].parse::<f32>().ok()
}

pub fn parse_lrtemplate_preset(path: &Path) -> Result<(String, AdjustmentState), String> {
    let src = fs::read_to_string(path)
        .map_err(|e| format!("Không đọc được file .lrtemplate {}: {e}", path.display()))?;
    let mut adj = AdjustmentState::default();

    if let Some(v) = parse_lua_f32(&src, "Exposure2012") {
        adj.exposure = v.clamp(-5.0, 5.0);
    }
    if let Some(v) = parse_lua_f32(&src, "Contrast2012") {
        adj.contrast = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_lua_f32(&src, "Highlights2012") {
        adj.highlights = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_lua_f32(&src, "Shadows2012") {
        adj.shadows = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_lua_f32(&src, "Whites2012") {
        adj.whites = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_lua_f32(&src, "Blacks2012") {
        adj.blacks = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_lua_f32(&src, "Clarity2012") {
        adj.clarity = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_lua_f32(&src, "Vibrance") {
        adj.vibrance = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_lua_f32(&src, "Saturation") {
        adj.saturation = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_lua_f32(&src, "Dehaze") {
        adj.dehaze = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_lua_f32(&src, "IncrementalTemperature") {
        adj.temp = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_lua_f32(&src, "IncrementalTint") {
        adj.tint = v.clamp(-150.0, 150.0);
    }
    if let Some(v) = parse_lua_f32(&src, "ShadowTint") {
        adj.calibration.shadow_tint = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_lua_f32(&src, "RedHue") {
        adj.calibration.red_hue = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_lua_f32(&src, "RedSaturation") {
        adj.calibration.red_sat = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_lua_f32(&src, "GreenHue") {
        adj.calibration.green_hue = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_lua_f32(&src, "GreenSaturation") {
        adj.calibration.green_sat = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_lua_f32(&src, "BlueHue") {
        adj.calibration.blue_hue = v.clamp(-100.0, 100.0);
    }
    if let Some(v) = parse_lua_f32(&src, "BlueSaturation") {
        adj.calibration.blue_sat = v.clamp(-100.0, 100.0);
    }

    let name = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("LR Preset")
        .to_string();

    Ok((name, adj))
}

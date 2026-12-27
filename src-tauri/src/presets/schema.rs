use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct HslBand {
    pub hue: f32,
    pub sat: f32,
    pub lum: f32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct HslAdjustments {
    pub red: HslBand,
    pub orange: HslBand,
    pub yellow: HslBand,
    pub green: HslBand,
    pub aqua: HslBand,
    pub blue: HslBand,
    pub purple: HslBand,
    pub magenta: HslBand,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ColorWheel {
    pub hue: f32,
    pub sat: f32,
    pub lum: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GradingAdjustments {
    pub shadows: ColorWheel,
    pub midtones: ColorWheel,
    pub highlights: ColorWheel,
    pub global: ColorWheel,
    pub blending: f32,
    pub balance: f32,
}

impl Default for GradingAdjustments {
    fn default() -> Self {
        Self {
            shadows: ColorWheel::default(),
            midtones: ColorWheel::default(),
            highlights: ColorWheel::default(),
            global: ColorWheel::default(),
            blending: 50.0,
            balance: 0.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CurveAdjustments {
    pub parametric_highlights: f32,
    pub parametric_lights: f32,
    pub parametric_darks: f32,
    pub parametric_shadows: f32,
    pub rgb: Vec<[f32; 2]>,
    pub red: Vec<[f32; 2]>,
    pub green: Vec<[f32; 2]>,
    pub blue: Vec<[f32; 2]>,
}

impl Default for CurveAdjustments {
    fn default() -> Self {
        let identity = vec![[0.0, 0.0], [255.0, 255.0]];
        Self {
            parametric_highlights: 0.0,
            parametric_lights: 0.0,
            parametric_darks: 0.0,
            parametric_shadows: 0.0,
            rgb: identity.clone(),
            red: identity.clone(),
            green: identity.clone(),
            blue: identity,
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CalibrationAdjustments {
    pub shadow_tint: f32,
    pub red_hue: f32,
    pub red_sat: f32,
    pub green_hue: f32,
    pub green_sat: f32,
    pub blue_hue: f32,
    pub blue_sat: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DetailAdjustments {
    pub sharpen_amount: f32,
    pub sharpen_radius: f32,
    pub noise_luma: f32,
    pub noise_color: f32,
}

impl Default for DetailAdjustments {
    fn default() -> Self {
        Self {
            sharpen_amount: 0.0,
            sharpen_radius: 1.0,
            noise_luma: 0.0,
            noise_color: 0.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EffectsAdjustments {
    pub vignette_amount: f32,
    pub vignette_midpoint: f32,
    pub vignette_roundness: f32,
    pub vignette_feather: f32,
    pub grain_amount: f32,
    pub grain_size: f32,
    pub grain_roughness: f32,
}

impl Default for EffectsAdjustments {
    fn default() -> Self {
        Self {
            vignette_amount: 0.0,
            vignette_midpoint: 50.0,
            vignette_roundness: 0.0,
            vignette_feather: 50.0,
            grain_amount: 0.0,
            grain_size: 25.0,
            grain_roughness: 50.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CropRect {
    pub left: f32,
    pub top: f32,
    pub right: f32,
    pub bottom: f32,
}

impl Default for CropRect {
    fn default() -> Self {
        Self {
            left: 0.0,
            top: 0.0,
            right: 1.0,
            bottom: 1.0,
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransformAdjustments {
    pub crop: CropRect,
    pub rotate_deg: f32,
    pub straighten_deg: f32,
    pub flip_h: bool,
    pub flip_v: bool,
}

/// Exact 1:1 Rust counterpart of `src/types/adjustments.ts` AdjustmentState.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdjustmentState {
    pub temp: f32,
    pub tint: f32,
    pub exposure: f32,
    pub contrast: f32,
    pub highlights: f32,
    pub shadows: f32,
    pub whites: f32,
    pub blacks: f32,
    pub texture: f32,
    pub clarity: f32,
    pub dehaze: f32,
    pub vibrance: f32,
    pub saturation: f32,
    pub curve: CurveAdjustments,
    pub hsl: HslAdjustments,
    pub grading: GradingAdjustments,
    pub calibration: CalibrationAdjustments,
    pub detail: DetailAdjustments,
    pub effects: EffectsAdjustments,
    pub transform: TransformAdjustments,
    #[serde(default, alias = "lut_path")]
    pub lut_path: Option<String>,
    #[serde(default, alias = "lut_amount")]
    pub lut_amount: Option<f32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportedPreset {
    pub id: String,
    pub name: String,
    pub format: String, // "xmp" | "dng" | "lrtemplate" | "cube"
    pub source_path: String,
    pub group: String,
    pub adjustments: AdjustmentState,
}

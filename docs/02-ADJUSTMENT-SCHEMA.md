# 02 — Schema Thông Số Chỉnh Màu (`AdjustmentState`)

Schema này được đồng bộ 1-1 giữa:
- Frontend: `src/types/` (TypeScript)
- Backend: `src-tauri/src/presets/` & `src-tauri/src/storage/` (Rust `serde`)
- File sidecar non-destructive (`.lumalite.json`) và thư viện preset.

## 1. Bảng ánh xạ thông số ↔ thẻ XMP Lightroom (`crs:`)

| Nhóm | Trường nội bộ | Khoảng giá trị | Mặc định | Thẻ XMP `crs:` tương ứng |
| --- | --- | --- | --- | --- |
| **WB** | `temp` | `-100..100` (hoặc Kelvin) | `0` | `crs:Temperature`, `crs:IncrementalTemperature` |
| **WB** | `tint` | `-150..150` | `0` | `crs:Tint`, `crs:IncrementalTint` |
| **Basic** | `exposure` | `-5.0..5.0` | `0` | `crs:Exposure2012` |
| **Basic** | `contrast` | `-100..100` | `0` | `crs:Contrast2012` |
| **Basic** | `highlights` | `-100..100` | `0` | `crs:Highlights2012` |
| **Basic** | `shadows` | `-100..100` | `0` | `crs:Shadows2012` |
| **Basic** | `whites` | `-100..100` | `0` | `crs:Whites2012` |
| **Basic** | `blacks` | `-100..100` | `0` | `crs:Blacks2012` |
| **Presence** | `texture` | `-100..100` | `0` | `crs:Texture` |
| **Presence** | `clarity` | `-100..100` | `0` | `crs:Clarity2012` |
| **Presence** | `dehaze` | `-100..100` | `0` | `crs:Dehaze` |
| **Presence** | `vibrance` | `-100..100` | `0` | `crs:Vibrance` |
| **Presence** | `saturation` | `-100..100` | `0` | `crs:Saturation` |
| **Curve Param** | `parametricHighlights/Lights/Darks/Shadows` | `-100..100` | `0` | `crs:ParametricHighlights` ... |
| **Curve Point** | `toneCurveRgb / Red / Green / Blue` | `Array<[x, y]>` (`0..255`) | `[[0,0],[255,255]]` | `crs:ToneCurvePV2012`, `Red`, `Green`, `Blue` |
| **HSL (8 màu)** | `hsl[color].hue / sat / lum` | `-100..100` | `0` | `crs:HueAdjustmentRed` ... |
| **Color Grading** | `grading.{shadows,midtones,highlights,global}.{hue,sat,lum}` | hue `0..360`, sat `0..100`, lum `-100..100` | `0` | `crs:ColorGradeShadowHue`, `crs:SplitToning*` |
| **Color Grading** | `grading.blending`, `grading.balance` | `0..100` / `-100..100` | `50` / `0` | `crs:ColorGradeBlending`, `crs:ColorGradeBalance` |
| **Calibration** | `calibration.shadowTint` | `-100..100` | `0` | `crs:ShadowTint` |
| **Calibration** | `calibration.{red,green,blue}.{hue,sat}` | `-100..100` | `0` | `crs:RedHue`, `crs:RedSaturation` ... |
| **Detail** | `detail.sharpenAmount / Radius / Detail / Masking` | chuẩn LR | `0` | `crs:Sharpness`, `crs:SharpenRadius`... |
| **Detail** | `detail.noiseLuma / noiseColor` | `0..100` | `0` | `crs:LuminanceSmoothing`, `crs:ColorNoiseReduction` |
| **Effects** | `effects.vignetteAmount / Midpoint / Roundness / Feather` | chuẩn LR | `0` | `crs:PostCropVignetteAmount` ... |
| **Effects** | `effects.grainAmount / Size / Roughness` | `0..100` | `0` | `crs:GrainAmount`, `crs:GrainSize`, `crs:GrainRoughness` |
| **Transform** | `transform.{crop, rotateDeg, flipH, flipV, straightenDeg}` | chuẩn hóa `0..1` | nguyên bản | `crs:CropTop/Left/Bottom/Right`, `crs:CropAngle` |
| **LUT** | `lut.{id, path}` (nếu áp file `.cube`) | optional | `null` | — |
| **Meta** | `presetAmount` | `0..200` (%) | `100` | (nội suy từ giá trị trung tính `default`) |

## 2. Quy tắc `Preset Amount (0% – 200%)`
Với mỗi thông số số thực `v` của preset (so với mặc định `d`, thường là `0`):
- `effectiveValue = clamp(d + (v - d) * (amount / 100), min, max)`
- Áp dụng cho cả LUT mix weight (`mix(original, lutColor, amount/100)`), Curves (nội suy về đường chéo `[0,0]→[255,255]`), HSL, Color Grading, Calibration, Detail & Effects.

# src/engine/shaders

Các GLSL shader tách riêng từng module để dễ bảo trì và khớp 1-1 với Rust export pipeline:
- `01_basic.glsl` — WB (Temp/Tint), Exposure, Contrast, Highlights, Shadows, Whites, Blacks, Vibrance, Saturation.
- `02_calibration.glsl` — Shadow Tint, Red/Green/Blue Primary (Hue/Sat).
- `03_presence.glsl` — Texture, Clarity, Dehaze (local contrast).
- `04_tone_curve.glsl` — Parametric + Point Curve (LUT 1D 256/1024 entries cho RGB/R/G/B).
- `05_hsl.glsl` — HSL / Color Mixer (8 dải màu).
- `06_color_grading.glsl` — Shadows / Midtones / Highlights / Global + Blending & Balance.
- `07_lut3d.glsl` — Áp dụng 3D LUT `.cube` + trộn theo `presetAmount`.
- `08_detail_effects.glsl` — Sharpening, Noise Reduction, Vignette, Grain.
- `09_output.glsl` — Linear → sRGB / Display P3 / Adobe RGB + clipping warning overlay.

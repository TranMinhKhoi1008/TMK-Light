use image::{DynamicImage, Rgb, RgbImage};
use std::f32::consts::PI;

use crate::presets::cube_parser::CubeLutData;
use crate::presets::schema::{AdjustmentState, CurveAdjustments};

#[inline]
fn clamp01(v: f32) -> f32 {
    v.clamp(0.0, 1.0)
}

#[inline]
fn smoothstep(edge0: f32, edge1: f32, x: f32) -> f32 {
    let denom = edge1 - edge0;
    if denom.abs() < 1e-6 {
        return if x >= edge1 { 1.0 } else { 0.0 };
    }
    let t = clamp01((x - edge0) / denom);
    t * t * (3.0 - 2.0 * t)
}

#[inline]
fn luma709(r: f32, g: f32, b: f32) -> f32 {
    r * 0.2126 + g * 0.7152 + b * 0.0722
}

#[inline]
fn srgb_to_linear_f32(c: f32) -> f32 {
    let c = c.max(0.0);
    if c <= 0.04045 {
        c / 12.92
    } else {
        ((c + 0.055) / 1.055).powf(2.4)
    }
}

#[inline]
fn linear_to_srgb_f32(c: f32) -> f32 {
    let c = c.max(0.0);
    if c <= 0.0031308 {
        c * 12.92
    } else {
        1.055 * c.powf(1.0 / 2.4) - 0.055
    }
}

fn wheel_to_rgb_offset(hue_deg: f32, sat: f32) -> [f32; 3] {
    let s = sat.clamp(0.0, 100.0) / 100.0;
    if s <= 0.0001 {
        return [0.0, 0.0, 0.0];
    }
    let h = ((hue_deg % 360.0) + 360.0) % 360.0 / 60.0;
    let c = s;
    let x = c * (1.0 - ((h % 2.0) - 1.0).abs());
    let (r, g, b) = if h < 1.0 {
        (c, x, 0.0)
    } else if h < 2.0 {
        (x, c, 0.0)
    } else if h < 3.0 {
        (0.0, c, x)
    } else if h < 4.0 {
        (0.0, x, c)
    } else if h < 5.0 {
        (x, 0.0, c)
    } else {
        (c, 0.0, x)
    };
    let mean = (r + g + b) / 3.0;
    [r - mean, g - mean, b - mean]
}

/// Exact Fritsch-Carlson monotone cubic Hermite spline matching `buildCurveLut256` in `src/lib/colorMath.ts`.
fn build_curve_lut_256(points: &[[f32; 2]]) -> [u8; 256] {
    let mut lut = [0u8; 256];
    let mut sorted: Vec<[f32; 2]> = points
        .iter()
        .map(|p| [p[0].clamp(0.0, 255.0), p[1].clamp(0.0, 255.0)])
        .collect();
    sorted.sort_by(|a, b| a[0].partial_cmp(&b[0]).unwrap_or(std::cmp::Ordering::Equal));

    if sorted.is_empty() {
        for (i, v) in lut.iter_mut().enumerate() {
            *v = i as u8;
        }
        return lut;
    }
    if sorted.len() == 1 {
        lut.fill(sorted[0][1].round().clamp(0.0, 255.0) as u8);
        return lut;
    }

    // Deduplicate identical X values
    let mut pts: Vec<[f32; 2]> = vec![sorted[0]];
    for p in sorted.into_iter().skip(1) {
        let last = pts.last_mut().unwrap();
        if p[0] > last[0] + 0.001 {
            pts.push(p);
        } else {
            *last = p;
        }
    }

    let n = pts.len();
    if n == 1 {
        lut.fill(pts[0][1].round().clamp(0.0, 255.0) as u8);
        return lut;
    }

    let mut dx = Vec::with_capacity(n - 1);
    let mut m = Vec::with_capacity(n - 1);
    for i in 0..(n - 1) {
        let h = pts[i + 1][0] - pts[i][0];
        let dy = pts[i + 1][1] - pts[i][1];
        dx.push(h);
        m.push(dy / h);
    }

    let mut tangents = vec![0.0f32; n];
    tangents[0] = m[0];
    tangents[n - 1] = m[n - 2];
    for i in 1..(n - 1) {
        if m[i - 1] * m[i] <= 0.0 {
            tangents[i] = 0.0;
        } else {
            tangents[i] = (m[i - 1] + m[i]) * 0.5;
        }
    }

    // Enforce monotonicity
    for i in 0..(n - 1) {
        if m[i].abs() < 1e-6 {
            tangents[i] = 0.0;
            tangents[i + 1] = 0.0;
        } else {
            let a = tangents[i] / m[i];
            let b = tangents[i + 1] / m[i];
            let s = a * a + b * b;
            if s > 9.0 {
                let t = 3.0 / s.sqrt();
                tangents[i] = t * a * m[i];
                tangents[i + 1] = t * b * m[i];
            }
        }
    }

    let mut seg = 0usize;
    for (xi, out) in lut.iter_mut().enumerate() {
        let x = xi as f32;
        if x <= pts[0][0] {
            *out = pts[0][1].round().clamp(0.0, 255.0) as u8;
            continue;
        }
        if x >= pts[n - 1][0] {
            *out = pts[n - 1][1].round().clamp(0.0, 255.0) as u8;
            continue;
        }
        while seg < n - 2 && x > pts[seg + 1][0] {
            seg += 1;
        }
        let h = dx[seg];
        let t = (x - pts[seg][0]) / h;
        let t2 = t * t;
        let t3 = t2 * t;
        let h00 = 2.0 * t3 - 3.0 * t2 + 1.0;
        let h10 = t3 - 2.0 * t2 + t;
        let h01 = -2.0 * t3 + 3.0 * t2;
        let h11 = t3 - t2;
        let y = h00 * pts[seg][1]
            + h10 * h * tangents[seg]
            + h01 * pts[seg + 1][1]
            + h11 * h * tangents[seg + 1];
        *out = y.round().clamp(0.0, 255.0) as u8;
    }
    lut
}

/// Exact combined Parametric + Point RGB/R/G/B 256-entry LUT matching `buildCombinedCurveTextureData` in `colorMath.ts`.
fn build_combined_curve_table(curve: &CurveAdjustments) -> [[f32; 3]; 256] {
    let rgb_lut = build_curve_lut_256(&curve.rgb);
    let r_lut = build_curve_lut_256(&curve.red);
    let g_lut = build_curve_lut_256(&curve.green);
    let b_lut = build_curve_lut_256(&curve.blue);

    let p_sh = curve.parametric_shadows / 100.0;
    let p_dk = curve.parametric_darks / 100.0;
    let p_lt = curve.parametric_lights / 100.0;
    let p_hi = curve.parametric_highlights / 100.0;
    let has_param =
        p_sh.abs() > 1e-5 || p_dk.abs() > 1e-5 || p_lt.abs() > 1e-5 || p_hi.abs() > 1e-5;

    let mut table = [[0.0f32; 3]; 256];
    for (i, slot) in table.iter_mut().enumerate() {
        let mut x = i as f32 / 255.0;
        if has_param {
            let w_sh = (-((x - 0.14) / 0.16).powi(2)).exp();
            let w_dk = (-((x - 0.36) / 0.18).powi(2)).exp();
            let w_lt = (-((x - 0.64) / 0.18).powi(2)).exp();
            let w_hi = (-((x - 0.86) / 0.16).powi(2)).exp();
            let endpoint_fade = (x * PI).sin();
            let delta =
                (p_sh * w_sh + p_dk * w_dk + p_lt * w_lt + p_hi * w_hi) * 0.22 * endpoint_fade;
            x = clamp01(x + delta);
        }
        let master_idx = (x * 255.0).round().clamp(0.0, 255.0) as usize;
        let m_val = rgb_lut[master_idx] as usize;
        slot[0] = r_lut[m_val] as f32 / 255.0;
        slot[1] = g_lut[m_val] as f32 / 255.0;
        slot[2] = b_lut[m_val] as f32 / 255.0;
    }
    table
}

fn is_non_identity_curve(pts: &[[f32; 2]]) -> bool {
    if pts.len() != 2 {
        return !pts.is_empty();
    }
    (pts[0][0] - 0.0).abs() > 0.5
        || (pts[0][1] - 0.0).abs() > 0.5
        || (pts[1][0] - 255.0).abs() > 0.5
        || (pts[1][1] - 255.0).abs() > 0.5
}

/// Linearly samples one channel of the 256-entry curve texture (matching WebGL2 `gl.LINEAR` `texture(uCurveLut, vec2(v, 0.5))`).
#[inline]
fn sample_curve_linear(table: &[[f32; 3]; 256], chan: usize, v: f32) -> f32 {
    let pos = (clamp01(v) * 256.0 - 0.5).clamp(0.0, 255.0);
    let i0 = pos.floor() as usize;
    let i1 = (i0 + 1).min(255);
    let f = pos - i0 as f32;
    table[i0][chan] + (table[i1][chan] - table[i0][chan]) * f
}

fn rgb_to_hsl(r: f32, g: f32, b: f32) -> (f32, f32, f32) {
    let maxc = r.max(g).max(b);
    let minc = r.min(g).min(b);
    let l = 0.5 * (maxc + minc);
    let d = maxc - minc;
    if d <= 1e-4 {
        return (0.0, 0.0, l);
    }
    let s = if l > 0.5 {
        d / (2.0 - maxc - minc).max(1e-4)
    } else {
        d / (maxc + minc).max(1e-4)
    };
    let mut h = if (maxc - r).abs() < 1e-6 {
        (g - b) / d + if g < b { 6.0 } else { 0.0 }
    } else if (maxc - g).abs() < 1e-6 {
        (b - r) / d + 2.0
    } else {
        (r - g) / d + 4.0
    };
    h /= 6.0;
    (h, s, l)
}

fn hue2rgb(p: f32, q: f32, mut t: f32) -> f32 {
    if t < 0.0 {
        t += 1.0;
    }
    if t > 1.0 {
        t -= 1.0;
    }
    if t < 1.0 / 6.0 {
        return p + (q - p) * 6.0 * t;
    }
    if t < 0.5 {
        return q;
    }
    if t < 2.0 / 3.0 {
        return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
    }
    p
}

fn hsl_to_rgb(h: f32, s: f32, l: f32) -> (f32, f32, f32) {
    let h = h.rem_euclid(1.0);
    let s = clamp01(s);
    let l = clamp01(l);
    if s < 1e-4 {
        return (l, l, l);
    }
    let q = if l < 0.5 { l * (1.0 + s) } else { l + s - l * s };
    let p = 2.0 * l - q;
    (
        hue2rgb(p, q, h + 1.0 / 3.0),
        hue2rgb(p, q, h),
        hue2rgb(p, q, h - 1.0 / 3.0),
    )
}

/// Bilinear-interpolated fine rotation (`-45°..+45°`) matching the GPU UV transform around the full image center.
fn rotate_straighten_bilinear(src: &RgbImage, deg: f32) -> RgbImage {
    let (w, h) = (src.width(), src.height());
    if w == 0 || h == 0 {
        return src.clone();
    }
    let rad = (-deg).to_radians();
    let cs = rad.cos();
    let sn = rad.sin();
    let cx = w as f32 * 0.5;
    let cy = h as f32 * 0.5;
    let max_x = (w - 1) as f32;
    let max_y = (h - 1) as f32;

    let mut dst = RgbImage::new(w, h);
    for (x, y, out) in dst.enumerate_pixels_mut() {
        let dx = x as f32 - cx;
        let dy = y as f32 - cy;
        let sx = dx * cs - dy * sn + cx;
        let sy = dx * sn + dy * cs + cy;
        if sx < 0.0 || sy < 0.0 || sx > max_x || sy > max_y {
            *out = Rgb([23, 23, 23]);
            continue;
        }
        let x0 = sx.floor() as u32;
        let y0 = sy.floor() as u32;
        let x1 = (x0 + 1).min(w - 1);
        let y1 = (y0 + 1).min(h - 1);
        let fx = sx - x0 as f32;
        let fy = sy - y0 as f32;

        let p00 = src.get_pixel(x0, y0);
        let p10 = src.get_pixel(x1, y0);
        let p01 = src.get_pixel(x0, y1);
        let p11 = src.get_pixel(x1, y1);

        for c in 0..3 {
            let top = p00[c] as f32 + (p10[c] as f32 - p00[c] as f32) * fx;
            let bot = p01[c] as f32 + (p11[c] as f32 - p01[c] as f32) * fx;
            out[c] = (top + (bot - top) * fy).round().clamp(0.0, 255.0) as u8;
        }
    }
    dst
}

#[inline]
fn sample_bilinear_norm(src: &RgbImage, fx: f32, fy: f32) -> [f32; 3] {
    let w = src.width();
    let h = src.height();
    let sx = fx.clamp(0.0, (w - 1) as f32);
    let sy = fy.clamp(0.0, (h - 1) as f32);
    let x0 = sx.floor() as u32;
    let y0 = sy.floor() as u32;
    let x1 = (x0 + 1).min(w - 1);
    let y1 = (y0 + 1).min(h - 1);
    let tx = sx - x0 as f32;
    let ty = sy - y0 as f32;

    let p00 = src.get_pixel(x0, y0);
    let p10 = src.get_pixel(x1, y0);
    let p01 = src.get_pixel(x0, y1);
    let p11 = src.get_pixel(x1, y1);

    let mut out = [0.0f32; 3];
    for c in 0..3 {
        let top = p00[c] as f32 + (p10[c] as f32 - p00[c] as f32) * tx;
        let bot = p01[c] as f32 + (p11[c] as f32 - p01[c] as f32) * tx;
        out[c] = (top + (bot - top) * ty) / 255.0;
    }
    out
}

/// Resolution-scaled spatial detail pass matching `uHasDetailPass` in `shaders.ts`
/// (`NoiseLuma`, `NoiseColor`, `Texture`, `Sharpen`, `Clarity`).
fn apply_detail_pass(src: &RgbImage, adj: &AdjustmentState) -> RgbImage {
    let (w, h) = (src.width(), src.height());
    if w < 2 || h < 2 {
        return src.clone();
    }
    let scale = (w.max(h) as f32 / 2048.0).max(1.0);
    let r_small = 1.4 * scale;
    let r_wide = 5.0 * scale;

    let noise_luma = (adj.detail.noise_luma / 100.0).clamp(0.0, 1.0);
    let noise_color = (adj.detail.noise_color / 100.0).clamp(0.0, 1.0);
    let has_nr = noise_luma > 0.001 || noise_color > 0.001;
    let tex_gain = (adj.texture / 100.0) * 0.42 + (adj.detail.sharpen_amount / 100.0) * 0.30;
    let clarity = adj.clarity / 100.0;
    let has_clarity = clarity.abs() > 0.001;

    let mut dst = RgbImage::new(w, h);
    for (x, y, out) in dst.enumerate_pixels_mut() {
        let p = src.get_pixel(x, y);
        let mut ws = [
            p[0] as f32 / 255.0,
            p[1] as f32 / 255.0,
            p[2] as f32 / 255.0,
        ];
        let fx = x as f32;
        let fy = y as f32;

        let n1 = sample_bilinear_norm(src, fx + r_small, fy);
        let n2 = sample_bilinear_norm(src, fx - r_small, fy);
        let n3 = sample_bilinear_norm(src, fx, fy + r_small);
        let n4 = sample_bilinear_norm(src, fx, fy - r_small);
        let blur_small = [
            (n1[0] + n2[0] + n3[0] + n4[0]) * 0.25,
            (n1[1] + n2[1] + n3[1] + n4[1]) * 0.25,
            (n1[2] + n2[2] + n3[2] + n4[2]) * 0.25,
        ];

        if has_nr {
            let dr = ws[0] - blur_small[0];
            let dg = ws[1] - blur_small[1];
            let db = ws[2] - blur_small[2];
            let diff = (dr * dr + dg * dg + db * db).sqrt();
            // GLSL `smoothstep(0.16, 0.02, diff)` (inverted edge0 > edge1!)
            let edge_protect = 1.0 - smoothstep(0.02, 0.16, diff);
            let l_orig = luma709(ws[0], ws[1], ws[2]);
            let l_blur = luma709(blur_small[0], blur_small[1], blur_small[2]);
            let l_mix = l_orig + (l_blur - l_orig) * (noise_luma * edge_protect * 0.55);
            let c_mix_t = noise_color * 0.72;
            for c in 0..3 {
                let ch_o = ws[c] - l_orig;
                let ch_b = blur_small[c] - l_blur;
                ws[c] = clamp01(l_mix + ch_o + (ch_b - ch_o) * c_mix_t);
            }
        }

        if tex_gain.abs() > 0.001 {
            for c in 0..3 {
                ws[c] = clamp01(ws[c] + (ws[c] - blur_small[c]) * tex_gain);
            }
        }

        if has_clarity {
            let w1 = sample_bilinear_norm(src, fx + r_wide, fy);
            let w2 = sample_bilinear_norm(src, fx - r_wide, fy);
            let w3 = sample_bilinear_norm(src, fx, fy + r_wide);
            let w4 = sample_bilinear_norm(src, fx, fy - r_wide);
            let blur_wide = [
                (w1[0] + w2[0] + w3[0] + w4[0]) * 0.25,
                (w1[1] + w2[1] + w3[1] + w4[1]) * 0.25,
                (w1[2] + w2[2] + w3[2] + w4[2]) * 0.25,
            ];
            let mid_mask = 1.0 - (luma709(ws[0], ws[1], ws[2]) * 2.0 - 1.0).abs();
            let k = clarity * 0.34 * mid_mask;
            for c in 0..3 {
                ws[c] = clamp01(ws[c] + (ws[c] - blur_wide[c]) * k);
            }
        }

        out[0] = (ws[0] * 255.0).round() as u8;
        out[1] = (ws[1] * 255.0).round() as u8;
        out[2] = (ws[2] * 255.0).round() as u8;
    }
    dst
}

#[inline]
fn hash12(px: f32, py: f32) -> f32 {
    let mut x = (px * 0.1031).fract();
    let mut y = (py * 0.1031).fract();
    let mut z = x;
    if x < 0.0 {
        x += 1.0;
    }
    if y < 0.0 {
        y += 1.0;
    }
    if z < 0.0 {
        z += 1.0;
    }
    let dot = x * (y + 33.33) + y * (z + 33.33) + z * (x + 33.33);
    x += dot;
    y += dot;
    z += dot;
    let r = ((x + y) * z).fract();
    if r < 0.0 { r + 1.0 } else { r }
}

/// Samples the 2D-strip-packed 3D LUT (`width = N*N, height = N`) using trilinear interpolation.
#[inline]
fn sample_lut3d(lut: &CubeLutData, r: f32, g: f32, b: f32) -> (f32, f32, f32) {
    let n = lut.size;
    if n < 2 {
        return (r, g, b);
    }
    let nf = (n - 1) as f32;
    let width = n * n;

    let rf = clamp01(r) * nf;
    let gf = clamp01(g) * nf;
    let bf = clamp01(b) * nf;

    let r0 = rf.floor() as usize;
    let g0 = gf.floor() as usize;
    let b0 = bf.floor() as usize;
    let r1 = (r0 + 1).min(n - 1);
    let g1 = (g0 + 1).min(n - 1);
    let b1 = (b0 + 1).min(n - 1);

    let fr = rf - r0 as f32;
    let fg = gf - g0 as f32;
    let fb = bf - b0 as f32;

    let fetch = |ri: usize, gi: usize, bi: usize| -> (f32, f32, f32) {
        let idx = (gi * width + (bi * n + ri)) * 4;
        (
            lut.rgba[idx] as f32 / 255.0,
            lut.rgba[idx + 1] as f32 / 255.0,
            lut.rgba[idx + 2] as f32 / 255.0,
        )
    };

    let lerp3 = |a: (f32, f32, f32), b: (f32, f32, f32), t: f32| {
        (a.0 + (b.0 - a.0) * t, a.1 + (b.1 - a.1) * t, a.2 + (b.2 - a.2) * t)
    };

    let c000 = fetch(r0, g0, b0);
    let c100 = fetch(r1, g0, b0);
    let c010 = fetch(r0, g1, b0);
    let c110 = fetch(r1, g1, b0);
    let c001 = fetch(r0, g0, b1);
    let c101 = fetch(r1, g0, b1);
    let c011 = fetch(r0, g1, b1);
    let c111 = fetch(r1, g1, b1);

    let c00 = lerp3(c000, c100, fr);
    let c10 = lerp3(c010, c110, fr);
    let c01 = lerp3(c001, c101, fr);
    let c11 = lerp3(c011, c111, fr);

    let c0 = lerp3(c00, c10, fg);
    let c1 = lerp3(c01, c11, fg);
    lerp3(c0, c1, fb)
}

/// Applies Transform (Rotate 90°, Flip, Straighten, Crop), optional resize-before-grade,
/// and the full 1:1 GPU-matched AdjustmentState + optional .cube 3D LUT pipeline.
pub fn apply_adjustments_ex(
    mut img: DynamicImage,
    adj: &AdjustmentState,
    lut3d: Option<&CubeLutData>,
    max_long_edge: Option<u32>,
) -> DynamicImage {
    // 1. Discrete Rotate 90° steps & Flip (exact match with GPU uRotSteps + uFlip)
    let rot = (adj.transform.rotate_deg.round() as i32).rem_euclid(360);
    img = match rot {
        90 => img.rotate90(),
        180 => img.rotate180(),
        270 => img.rotate270(),
        _ => img,
    };
    if adj.transform.flip_h {
        img = img.fliph();
    }
    if adj.transform.flip_v {
        img = img.flipv();
    }

    // 2. Fine Straighten rotation (-45°..+45°) BEFORE crop so cropped edges use real pixels
    if adj.transform.straighten_deg.abs() >= 0.05 {
        let rotated = rotate_straighten_bilinear(&img.to_rgb8(), adj.transform.straighten_deg);
        img = DynamicImage::ImageRgb8(rotated);
    }

    // 3. Crop in oriented image space (exact match with CropOverlay & GPU uCrop)
    let c = &adj.transform.crop;
    let l = clamp01(c.left);
    let t = clamp01(c.top);
    let r = clamp01(c.right).max((l + 0.05).min(1.0));
    let b = clamp01(c.bottom).max((t + 0.05).min(1.0));
    if l > 0.001 || t > 0.001 || r < 0.999 || b < 0.999 {
        let w = img.width();
        let h = img.height();
        let cx = (l * w as f32).round() as u32;
        let cy = (t * h as f32).round() as u32;
        let cw = (((r - l) * w as f32).round() as u32)
            .max(1)
            .min(w.saturating_sub(cx));
        let ch = (((b - t) * h as f32).round() as u32)
            .max(1)
            .min(h.saturating_sub(cy));
        if cw > 0 && ch > 0 {
            img = img.crop_imm(cx, cy, cw, ch);
        }
    }

    // 4. Resize BEFORE heavy per-pixel grading when `max_long_edge` is set
    if let Some(max_edge) = max_long_edge {
        if max_edge > 0 && (img.width() > max_edge || img.height() > max_edge) {
            img = img.resize(max_edge, max_edge, image::imageops::FilterType::Lanczos3);
        }
    }

    let mut rgb: RgbImage = img.to_rgb8();

    // 5. Spatial Detail Pass (Noise Reduction, Texture, Sharpening, Clarity) — gated like GPU `uHasDetailPass`
    let has_detail_pass = adj.texture.abs() > 0.1
        || adj.clarity.abs() > 0.1
        || adj.detail.sharpen_amount > 0.1
        || adj.detail.noise_luma > 0.1
        || adj.detail.noise_color > 0.1;
    if has_detail_pass {
        rgb = apply_detail_pass(&rgb, adj);
    }

    let lut_amt = (adj.lut_amount.unwrap_or(100.0) / 100.0).clamp(0.0, 1.5);
    let has_lut = lut3d.is_some() && lut_amt > 0.001;

    // Precompute 256-entry exact IEC sRGB -> Linear table (O(1) per channel across 24MP!)
    let mut srgb_to_lin_lut = [0.0f32; 256];
    for (i, slot) in srgb_to_lin_lut.iter_mut().enumerate() {
        *slot = srgb_to_linear_f32(i as f32 / 255.0);
    }

    // Precompute coherent flags & LUTs (1:1 match with WebGL2 FRAGMENT_SHADER_SRC)
    let temp_k = (adj.temp / 100.0) * 0.22;
    let tint_k = (adj.tint / 150.0) * 0.14;
    let wb_r = (temp_k + tint_k * 0.32).exp();
    let wb_g = (-tint_k * 0.52).exp();
    let wb_b = (-temp_k + tint_k * 0.32).exp();
    let wb_lum = luma709(wb_r, wb_g, wb_b).max(0.25);
    let wb_m = [wb_r / wb_lum, wb_g / wb_lum, wb_b / wb_lum];
    let has_wb = (adj.temp / 100.0).abs() > 0.001 || (adj.tint / 150.0).abs() > 0.001;
    let exp_mult = (adj.exposure * 0.90).exp2();
    let has_exp = adj.exposure.abs() > 0.001;
    let u_hi = adj.highlights / 100.0;
    let u_sh = adj.shadows / 100.0;
    let u_wh = adj.whites / 100.0;
    let u_bl = adj.blacks / 100.0;
    let has_tone = (u_hi.abs() + u_sh.abs() + u_wh.abs() + u_bl.abs()) > 0.001;
    let u_contrast = adj.contrast / 100.0;
    let has_contrast = u_contrast.abs() > 0.001;
    let vib = adj.vibrance / 100.0;
    let sat = adj.saturation / 100.0;
    let has_sat = vib.abs() > 0.001 || sat.abs() > 0.001;
    let dehaze = adj.dehaze / 100.0;
    let has_dehaze = dehaze.abs() > 0.001;

    let hi_recover = (-u_hi).max(0.0) * 0.34;
    let ev_room = (adj.exposure * 0.14).clamp(0.0, 0.28) + hi_recover;
    let shoulder_knee = 1.0 - ev_room.clamp(0.0, 0.52);
    let shoulder_span = 1.015 - shoulder_knee;

    let cal = &adj.calibration;
    let has_cal = cal.shadow_tint.abs() > 0.1
        || cal.red_hue.abs() > 0.1
        || cal.red_sat.abs() > 0.1
        || cal.green_hue.abs() > 0.1
        || cal.green_sat.abs() > 0.1
        || cal.blue_hue.abs() > 0.1
        || cal.blue_sat.abs() > 0.1;

    let has_curve = adj.curve.parametric_highlights.abs() > 0.1
        || adj.curve.parametric_lights.abs() > 0.1
        || adj.curve.parametric_darks.abs() > 0.1
        || adj.curve.parametric_shadows.abs() > 0.1
        || is_non_identity_curve(&adj.curve.rgb)
        || is_non_identity_curve(&adj.curve.red)
        || is_non_identity_curve(&adj.curve.green)
        || is_non_identity_curve(&adj.curve.blue);
    let curve_table = build_combined_curve_table(&adj.curve);

    let hsl_bands = [
        (&adj.hsl.red, 0.0f32),
        (&adj.hsl.orange, 0.083),
        (&adj.hsl.yellow, 0.166),
        (&adj.hsl.green, 0.333),
        (&adj.hsl.aqua, 0.5),
        (&adj.hsl.blue, 0.63),
        (&adj.hsl.purple, 0.76),
        (&adj.hsl.magenta, 0.89),
    ];
    let has_hsl = hsl_bands
        .iter()
        .any(|(b, _)| b.hue.abs() > 0.05 || b.sat.abs() > 0.05 || b.lum.abs() > 0.05);

    let g = &adj.grading;
    let g_sh = wheel_to_rgb_offset(g.shadows.hue, g.shadows.sat);
    let g_md = wheel_to_rgb_offset(g.midtones.hue, g.midtones.sat);
    let g_hi = wheel_to_rgb_offset(g.highlights.hue, g.highlights.sat);
    let g_gl = wheel_to_rgb_offset(g.global.hue, g.global.sat);
    let has_grading = g.shadows.sat > 0.1
        || g.shadows.lum.abs() > 0.1
        || g.midtones.sat > 0.1
        || g.midtones.lum.abs() > 0.1
        || g.highlights.sat > 0.1
        || g.highlights.lum.abs() > 0.1
        || g.global.sat > 0.1
        || g.global.lum.abs() > 0.1;

    let (w, h) = (rgb.width(), rgb.height());
    let wf = w.max(1) as f32;
    let hf = h.max(1) as f32;
    let aspect = wf / hf;
    let vig_amt = adj.effects.vignette_amount / 100.0;
    let vig_mid = 0.28 + (adj.effects.vignette_midpoint / 100.0) * 0.90;
    let vig_round =
        aspect + (1.0 - aspect) * ((adj.effects.vignette_roundness / 100.0 + 1.0) * 0.5);
    let vig_feather = ((adj.effects.vignette_feather / 100.0) * 0.90).max(0.12);
    let has_vig = vig_amt.abs() > 0.001;

    let grain_amt = (adj.effects.grain_amount / 100.0).clamp(0.0, 1.0);
    let grain_scale = 900.0 + (260.0 - 900.0) * (adj.effects.grain_size / 100.0).clamp(0.0, 1.0);
    let grain_rough =
        0.65 + (1.25 - 0.65) * (adj.effects.grain_roughness / 100.0).clamp(0.0, 1.0);
    let has_grain = grain_amt > 0.001;

    for (x, y, px) in rgb.enumerate_pixels_mut() {
        let mut cr = srgb_to_lin_lut[px[0] as usize];
        let mut cg = srgb_to_lin_lut[px[1] as usize];
        let mut cb = srgb_to_lin_lut[px[2] as usize];

        if has_wb {
            cr *= wb_m[0];
            cg *= wb_m[1];
            cb *= wb_m[2];
        }
        if has_exp {
            cr *= exp_mult;
            cg *= exp_mult;
            cb *= exp_mult;
        }
        if has_cal {
            let ls = luma709(cr, cg, cb);
            let mask = 1.0 - smoothstep(0.0, 0.35, ls);
            let st = cal.shadow_tint / 100.0;
            cg -= st * 0.035 * mask;
            cr += st * 0.018 * mask;
            cb += st * 0.018 * mask;
            let rh = (cal.red_hue / 100.0) * 0.12;
            let gh = (cal.green_hue / 100.0) * 0.12;
            let bh = (cal.blue_hue / 100.0) * 0.12;
            let nr = (cr + cg * rh.max(0.0) + cb * (-rh).max(0.0)).max(0.0);
            let ng = (cr * gh.max(0.0) + cg + cb * (-gh).max(0.0)).max(0.0);
            let nb = (cr * bh.max(0.0) + cg * (-bh).max(0.0) + cb).max(0.0);
            let cl = luma709(nr, ng, nb);
            cr = (cl + (nr * (1.0 + (cal.red_sat / 100.0) * 0.20) - cl)).max(0.0);
            cg = (cl + (ng * (1.0 + (cal.green_sat / 100.0) * 0.20) - cl)).max(0.0);
            cb = (cl + (nb * (1.0 + (cal.blue_sat / 100.0) * 0.20) - cl)).max(0.0);
        }
        if has_dehaze {
            if dehaze > 0.0 {
                let l_dh0 = luma709(cr, cg, cb).max(1e-5);
                let l_dh1 = l_dh0.powf(1.0 + dehaze * 0.36) * (1.0 + dehaze * 0.14);
                let g_dh = l_dh1 / l_dh0;
                cr *= g_dh;
                cg *= g_dh;
                cb *= g_dh;
                let l_dh2 = luma709(cr, cg, cb);
                let sat_dh = 1.0 + dehaze * 0.18;
                cr = (l_dh2 + (cr - l_dh2) * sat_dh).max(0.0);
                cg = (l_dh2 + (cg - l_dh2) * sat_dh).max(0.0);
                cb = (l_dh2 + (cb - l_dh2) * sat_dh).max(0.0);
            } else {
                let mist = -dehaze;
                let k = 1.0 - mist * 0.18;
                let lift = mist * 0.045;
                cr = (cr * k + lift).max(0.0);
                cg = (cg * k + lift).max(0.0);
                cb = (cb * k + lift).max(0.0);
            }
        }

        // Luminance-coupled filmic highlight shoulder + linear highlight headroom recovery
        {
            let l_col = luma709(cr, cg, cb);
            let max_col = cr.max(cg).max(cb);
            let peak = l_col * 0.45 + max_col * 0.55;
            if peak > shoulder_knee {
                let over = peak - shoulder_knee;
                let comp = shoulder_knee + (over * shoulder_span) / (over + shoulder_span).max(1e-5);
                let scale = comp / peak.max(1e-5);
                cr *= scale;
                cg *= scale;
                cb *= scale;
                let roll_t = (over / (over + 0.65)) * 0.15;
                let col_l2 = luma709(cr, cg, cb);
                cr += (col_l2 - cr) * roll_t;
                cg += (col_l2 - cg) * roll_t;
                cb += (col_l2 - cb) * roll_t;
            }
        }

        cr = clamp01(linear_to_srgb_f32(cr));
        cg = clamp01(linear_to_srgb_f32(cg));
        cb = clamp01(linear_to_srgb_f32(cb));

        if has_contrast {
            let lv = clamp01(luma709(cr, cg, cb));
            let t = lv.max(1e-5).powf(0.90);
            let sc_t = t * t * (3.0 - 2.0 * t);
            let l_sc = sc_t.max(1e-5).powf(1.0 / 0.90);
            let l_new = clamp01(lv + (l_sc - lv) * (u_contrast * 0.52));
            let l_gain = l_new / lv.max(1e-4);
            let k_rgb = u_contrast * 0.48;
            for c in [&mut cr, &mut cg, &mut cb] {
                let s_luma = *c * l_gain;
                let sc_rgb = *c * *c * (3.0 - 2.0 * *c);
                let s_rgb = *c + (sc_rgb - *c) * k_rgb;
                *c = clamp01(s_rgb * 0.28 + s_luma * 0.72);
            }
        }

        if has_tone {
            let lv = luma709(cr, cg, cb);
            let w_sh = (1.0 - lv).max(0.0).powf(2.1) * smoothstep(0.0, 0.055, lv);
            let w_hi = smoothstep(0.36, 0.90, lv) * (1.0 - 0.20 * smoothstep(0.95, 1.0, lv));
            let w_wh = smoothstep(0.45, 0.99, lv);
            let w_bl = (1.0 - smoothstep(0.0, 0.38, lv)).max(0.0).powf(1.6);

            let d_ratio = u_hi * 0.21 * w_hi
                + u_sh * 0.24 * w_sh
                + u_wh * 0.16 * w_wh
                + u_bl.min(0.0) * 0.15 * w_bl;
            let d_matte = u_bl.max(0.0) * 0.13 * w_bl;

            let target_l = clamp01(lv + d_ratio);
            let gain = target_l / lv.max(1e-4);
            let ratio_w = 0.84 * smoothstep(0.012, 0.09, lv);
            let sat_orig = cr.max(cg).max(cb) - cr.min(cg).min(cb);
            let dl = target_l - lv;
            cr = (cr + dl) + (cr * gain - (cr + dl)) * ratio_w;
            cg = (cg + dl) + (cg * gain - (cg + dl)) * ratio_w;
            cb = (cb + dl) + (cb * gain - (cb + dl)) * ratio_w;

            let lift = dl.max(0.0);
            let recover = (-dl).max(0.0);
            let chroma_color_mask = smoothstep(0.018, 0.11, sat_orig);
            let chroma_boost = 1.0 + lift * 0.32 + recover * 0.68 * chroma_color_mask;
            let sl = luma709(cr, cg, cb);
            cr = clamp01(sl + (cr - sl) * chroma_boost + d_matte);
            cg = clamp01(sl + (cg - sl) * chroma_boost + d_matte);
            cb = clamp01(sl + (cb - sl) * chroma_boost + d_matte);
        }

        if has_curve {
            cr = sample_curve_linear(&curve_table, 0, cr);
            cg = sample_curve_linear(&curve_table, 1, cg);
            cb = sample_curve_linear(&curve_table, 2, cb);
        }

        if has_sat {
            let lv = luma709(cr, cg, cb);
            let maxc = cr.max(cg).max(cb);
            let minc = cr.min(cg).min(cb);
            let sat_cur = maxc - minc;
            let skin = smoothstep(0.0, 0.14, cr - cb) * smoothstep(0.0, 0.09, cg - cb);
            let vib_amt = vib * (1.0 - sat_cur) * (1.0 - skin * 0.55) * 0.42;
            let st = (1.0 + sat * 0.55 + vib_amt).max(0.0);
            cr = clamp01(lv + (cr - lv) * st);
            cg = clamp01(lv + (cg - lv) * st);
            cb = clamp01(lv + (cb - lv) * st);
        }

        if has_hsl {
            let (mut hh, mut hs, mut hl) = rgb_to_hsl(cr, cg, cb);
            if hs > 0.01 {
                let (mut hd, mut sd, mut ld) = (0.0f32, 0.0f32, 0.0f32);
                for (band, center) in &hsl_bands {
                    if band.hue.abs() + band.sat.abs() + band.lum.abs() < 0.05 {
                        continue;
                    }
                    let mut dist = (hh - *center).abs();
                    if dist > 0.5 {
                        dist = 1.0 - dist;
                    }
                    let xw = clamp01(1.0 - dist / 0.13);
                    let wv = xw * xw * (3.0 - 2.0 * xw);
                    if wv > 0.0 {
                        hd += (band.hue / 100.0) * wv * 0.048;
                        sd += (band.sat / 100.0) * wv * 0.45;
                        ld += (band.lum / 100.0) * wv * 0.18;
                    }
                }
                hh = (hh + hd).rem_euclid(1.0);
                hs = clamp01(hs * (1.0 + sd));
                hl = clamp01(hl + ld * (0.25 + 0.75 * hs));
                let (nr, ng, nb) = hsl_to_rgb(hh, hs, hl);
                cr = nr;
                cg = ng;
                cb = nb;
            }
        }

        if has_grading {
            let lg = luma709(cr, cg, cb);
            let mid_c = (0.5 + (g.balance / 100.0) * 0.22).clamp(0.18, 0.82);
            let span = 0.20 + (g.blending / 100.0) * 0.38;
            let w_sh = 1.0 - smoothstep(mid_c - span, mid_c + span * 0.35, lg);
            let w_hi = smoothstep(mid_c - span * 0.35, mid_c + span, lg);
            let w_md = clamp01(1.0 - w_sh - w_hi);
            cr = clamp01(
                cr + (g_sh[0] * 0.11 + (g.shadows.lum / 100.0) * 0.10) * w_sh
                    + (g_md[0] * 0.09 + (g.midtones.lum / 100.0) * 0.10) * w_md
                    + (g_hi[0] * 0.10 + (g.highlights.lum / 100.0) * 0.10) * w_hi
                    + (g_gl[0] * 0.08 + (g.global.lum / 100.0) * 0.09),
            );
            cg = clamp01(
                cg + (g_sh[1] * 0.11 + (g.shadows.lum / 100.0) * 0.10) * w_sh
                    + (g_md[1] * 0.09 + (g.midtones.lum / 100.0) * 0.10) * w_md
                    + (g_hi[1] * 0.10 + (g.highlights.lum / 100.0) * 0.10) * w_hi
                    + (g_gl[1] * 0.08 + (g.global.lum / 100.0) * 0.09),
            );
            cb = clamp01(
                cb + (g_sh[2] * 0.11 + (g.shadows.lum / 100.0) * 0.10) * w_sh
                    + (g_md[2] * 0.09 + (g.midtones.lum / 100.0) * 0.10) * w_md
                    + (g_hi[2] * 0.10 + (g.highlights.lum / 100.0) * 0.10) * w_hi
                    + (g_gl[2] * 0.08 + (g.global.lum / 100.0) * 0.09),
            );
        }

        if has_vig {
            let ux = (x as f32 + 0.5) / wf - 0.5;
            let uy = (y as f32 + 0.5) / hf - 0.5;
            let dist = ((ux * vig_round).powi(2) + uy.powi(2)).sqrt() * 1.4142;
            let vig = smoothstep(vig_mid - vig_feather * 0.5, vig_mid + vig_feather * 0.5, dist);
            let m = 1.0 + vig_amt * vig * 0.50;
            cr = clamp01(cr * m);
            cg = clamp01(cg * m);
            cb = clamp01(cb * m);
        }

        if has_lut {
            if let Some(lut) = lut3d {
                let (lr, lg, lb) = sample_lut3d(lut, cr, cg, cb);
                cr = clamp01(cr + (lr - cr) * lut_amt);
                cg = clamp01(cg + (lg - cg) * lut_amt);
                cb = clamp01(cb + (lb - cb) * lut_amt);
            }
        }

        if has_grain {
            let u = (x as f32 + 0.5) / wf;
            let v = (y as f32 + 0.5) / hf;
            let gv = hash12((u * grain_scale).floor(), (v * grain_scale).floor()) - 0.5;
            let mid_w = 1.0 - (luma709(cr, cg, cb) * 2.0 - 1.0).abs() * 0.5;
            let delta = gv * grain_amt * 0.09 * grain_rough * mid_w;
            cr = clamp01(cr + delta);
            cg = clamp01(cg + delta);
            cb = clamp01(cb + delta);
        }

        px[0] = (cr * 255.0).round() as u8;
        px[1] = (cg * 255.0).round() as u8;
        px[2] = (cb * 255.0).round() as u8;
    }

    DynamicImage::ImageRgb8(rgb)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::image_io::decoder::decode_image_for_export;
    use crate::presets::xmp_parser::parse_xmp_preset;
    use std::path::Path;

    #[test]
    fn verify_raw_export_color_and_orientation() {
        let raw_path = Path::new("../Test /IMG_5926.CR2");
        if !raw_path.exists() {
            return;
        }
        let img = decode_image_for_export(raw_path, None).expect("decode_image_for_export failed");
        assert!(img.width() >= 5900 && img.height() >= 3900);

        // Verify base RGB matches camera preview (~[130.6, 119.6, 113.9]), NOT muddy yellow [114, 95, 73]!
        let rgb = img.to_rgb8();
        let mut sum = [0u64; 3];
        let count = (rgb.width() * rgb.height()) as f64;
        for p in rgb.pixels() {
            sum[0] += p[0] as u64;
            sum[1] += p[1] as u64;
            sum[2] += p[2] as u64;
        }
        let mean_r = sum[0] as f64 / count;
        let mean_g = sum[1] as f64 / count;
        let mean_b = sum[2] as f64 / count;
        println!("Export base mean RGB: [{mean_r:.1}, {mean_g:.1}, {mean_b:.1}]");
        assert!(
            mean_b > 105.0,
            "Blue channel too low ({mean_b:.1}), WB/profile mismatch!"
        );

        // Test grading with TMK - Important.xmp + 90° rotation
        let preset_path = Path::new("../presets/default/TMK - Important.xmp");
        if preset_path.exists() {
            let (_name, mut adj) = parse_xmp_preset(preset_path).expect("parse_xmp_preset failed");
            adj.transform.rotate_deg = 90.0;
            let graded = apply_adjustments_ex(img, &adj, None, Some(1200));
            // Landscape rotated +90° CW MUST become upright portrait (width < height)!
            assert!(
                graded.width() < graded.height(),
                "Expected portrait after +90°, got {}x{}",
                graded.width(),
                graded.height()
            );
        }
        // Test portrait CR2s (/tmp/portrait_6.CR2 and /tmp/portrait_8.CR2) if present
        for (p_str, expected_orient) in [("/tmp/portrait_6.CR2", 6u32), ("/tmp/portrait_8.CR2", 8u32)] {
            let p = Path::new(p_str);
            if p.exists() {
                let file_orient = crate::image_io::exif::read_orientation(p);
                let emb = crate::image_io::raw::extract_raw_embedded_preview(p).unwrap();
                let emb_orient = match &emb {
                    crate::image_io::raw::EmbeddedPreview::JpegBytes(b) => {
                        crate::image_io::exif::read_orientation_from_bytes(b)
                    }
                    _ => None,
                };
                let exp_img = decode_image_for_export(p, None).unwrap();
                let raw_img = crate::image_io::raw::decode_raw(p).unwrap();
                println!(
                    "{p_str} (expect {expected_orient}): file_orient={file_orient}, emb_orient={emb_orient:?}, export_dim={}x{}, decode_raw_dim={}x{}",
                    exp_img.width(),
                    exp_img.height(),
                    raw_img.width(),
                    raw_img.height()
                );
                assert!(
                    exp_img.width() < exp_img.height(),
                    "{p_str}: decode_image_for_export returned landscape {}x{} instead of portrait!",
                    exp_img.width(),
                    exp_img.height()
                );
                assert!(
                    raw_img.width() < raw_img.height(),
                    "{p_str}: decode_raw returned landscape {}x{} instead of portrait!",
                    raw_img.width(),
                    raw_img.height()
                );
                // Also verify top-left quadrant matches between export and decode_raw (same upright direction, not 180° flipped!)
                let e_small = exp_img.resize_exact(40, 60, image::imageops::FilterType::Triangle).to_rgb8();
                let r_small = raw_img.resize_exact(40, 60, image::imageops::FilterType::Triangle).to_rgb8();
                let mut diff_same = 0f64;
                let mut diff_180 = 0f64;
                for y in 0..60 {
                    for x in 0..40 {
                        let pe = e_small.get_pixel(x, y);
                        let pr_same = r_small.get_pixel(x, y);
                        let pr_180 = r_small.get_pixel(39 - x, 59 - y);
                        for c in 0..3 {
                            diff_same += (pe[c] as f64 - pr_same[c] as f64).abs();
                            diff_180 += (pe[c] as f64 - pr_180[c] as f64).abs();
                        }
                    }
                }
                println!("{p_str}: diff_same={diff_same:.0}, diff_180={diff_180:.0}");
                assert!(
                    diff_same < diff_180,
                    "{p_str}: upright orientation is 180-deg inverted between embedded JPEG and LibRaw!"
                );
            }
        }
    }
}

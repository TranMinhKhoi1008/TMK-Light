import type { AdjustmentState, CurvePoint } from "../types/adjustments";
import { createDefaultAdjustments } from "../types/adjustments";

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Evaluates a monotone cubic Hermite spline (Fritsch-Carlson) for smooth, overshoot-free
 * Tone Curve interpolation matching Lightroom Classic's feel.
 */
export function buildCurveLut256(points: CurvePoint[]): Uint8Array {
  const lut = new Uint8Array(256);
  const sorted = [...points]
    .map((p) => [clamp(p[0], 0, 255), clamp(p[1], 0, 255)] as CurvePoint)
    .sort((a, b) => a[0] - b[0]);

  if (sorted.length === 0) {
    for (let i = 0; i < 256; i++) lut[i] = i;
    return lut;
  }
  if (sorted.length === 1) {
    const val = Math.round(sorted[0][1]);
    lut.fill(val);
    return lut;
  }

  // Deduplicate identical X values
  const pts: CurvePoint[] = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i][0] > pts[pts.length - 1][0] + 0.001) {
      pts.push(sorted[i]);
    } else {
      pts[pts.length - 1] = sorted[i];
    }
  }

  const n = pts.length;
  if (n === 1) {
    lut.fill(Math.round(pts[0][1]));
    return lut;
  }

  const dx: number[] = [];
  const dy: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const h = pts[i + 1][0] - pts[i][0];
    dx.push(h);
    dy.push(pts[i + 1][1] - pts[i][1]);
    m.push(dy[i] / h);
  }

  const tangents = new Array<number>(n).fill(0);
  tangents[0] = m[0];
  tangents[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] * m[i] <= 0) {
      tangents[i] = 0;
    } else {
      tangents[i] = (m[i - 1] + m[i]) * 0.5;
    }
  }

  // Enforce monotonicity (prevents ringing/inversion in highlights or shadows)
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(m[i]) < 1e-6) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const a = tangents[i] / m[i];
      const b = tangents[i + 1] / m[i];
      const s = a * a + b * b;
      if (s > 9) {
        const t = 3 / Math.sqrt(s);
        tangents[i] = t * a * m[i];
        tangents[i + 1] = t * b * m[i];
      }
    }
  }

  let seg = 0;
  for (let x = 0; x < 256; x++) {
    if (x <= pts[0][0]) {
      lut[x] = Math.round(pts[0][1]);
      continue;
    }
    if (x >= pts[n - 1][0]) {
      lut[x] = Math.round(pts[n - 1][1]);
      continue;
    }
    while (seg < n - 2 && x > pts[seg + 1][0]) {
      seg++;
    }
    const h = dx[seg];
    const t = (x - pts[seg][0]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;
    const y =
      h00 * pts[seg][1] +
      h10 * h * tangents[seg] +
      h01 * pts[seg + 1][1] +
      h11 * h * tangents[seg + 1];
    lut[x] = Math.round(clamp(y, 0, 255));
  }
  return lut;
}

/**
 * Applies smooth Lightroom-style parametric curve offsets (Shadows/Darks/Lights/Highlights)
 * on top of the 256-entry point curve LUT.
 */
export function buildCombinedCurveTextureData(curve: AdjustmentState["curve"]): Uint8Array {
  const rgbLut = buildCurveLut256(curve.rgb);
  const rLut = buildCurveLut256(curve.red);
  const gLut = buildCurveLut256(curve.green);
  const bLut = buildCurveLut256(curve.blue);

  const pSh = curve.parametricShadows / 100;
  const pDk = curve.parametricDarks / 100;
  const pLt = curve.parametricLights / 100;
  const pHi = curve.parametricHighlights / 100;
  const hasParam = pSh !== 0 || pDk !== 0 || pLt !== 0 || pHi !== 0;

  // Packed RGBA 256x1 texture: R = red(rgb(x)), G = green(rgb(x)), B = blue(rgb(x)), A = 255
  const data = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i++) {
    let x = i / 255;
    if (hasParam) {
      // Smooth bell-shaped region weights matching Lightroom parametric curve regions
      const wSh = Math.exp(-Math.pow((x - 0.14) / 0.16, 2));
      const wDk = Math.exp(-Math.pow((x - 0.36) / 0.18, 2));
      const wLt = Math.exp(-Math.pow((x - 0.64) / 0.18, 2));
      const wHi = Math.exp(-Math.pow((x - 0.86) / 0.16, 2));
      const endpointFade = Math.sin(x * Math.PI); // pin pure 0 and 1
      const delta = (pSh * wSh + pDk * wDk + pLt * wLt + pHi * wHi) * 0.22 * endpointFade;
      x = clamp(x + delta, 0, 1);
    }
    const masterIdx = Math.round(x * 255);
    const mVal = rgbLut[masterIdx];
    data[i * 4 + 0] = rLut[mVal];
    data[i * 4 + 1] = gLut[mVal];
    data[i * 4 + 2] = bLut[mVal];
    data[i * 4 + 3] = 255;
  }
  return data;
}

/**
 * Converts a Color Grading wheel (hue 0..360, sat 0..100) into an RGB tint offset vector.
 */
export function wheelToRgbOffset(hueDeg: number, sat: number): [number, number, number] {
  const s = clamp(sat, 0, 100) / 100;
  if (s <= 0.0001) return [0, 0, 0];
  const h = (((hueDeg % 360) + 360) % 360) / 60;
  const c = s;
  const x = c * (1 - Math.abs((h % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 1) [r, g, b] = [c, x, 0];
  else if (h < 2) [r, g, b] = [x, c, 0];
  else if (h < 3) [r, g, b] = [0, c, x];
  else if (h < 4) [r, g, b] = [0, x, c];
  else if (h < 5) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  // Zero-mean shift so tinting adds color mood without accidentally brightening the whole image
  const mean = (r + g + b) / 3;
  return [r - mean, g - mean, b - mean];
}

/**
 * Scales a preset's adjustment values by Amount (0..200%) relative to neutral defaults.
 * Ready for M3 Preset Engine.
 */
export function scaleAdjustmentsByAmount(
  preset: AdjustmentState,
  amountPct: number
): AdjustmentState {
  const t = clamp(amountPct, 0, 200) / 100;
  const d = createDefaultAdjustments();
  const lerp = (a: number, b: number, min: number, max: number) =>
    clamp(a + (b - a) * t, min, max);

  const out = createDefaultAdjustments();
  out.temp = lerp(d.temp, preset.temp, -100, 100);
  out.tint = lerp(d.tint, preset.tint, -150, 150);
  out.exposure = lerp(d.exposure, preset.exposure, -5, 5);
  out.contrast = lerp(d.contrast, preset.contrast, -100, 100);
  out.highlights = lerp(d.highlights, preset.highlights, -100, 100);
  out.shadows = lerp(d.shadows, preset.shadows, -100, 100);
  out.whites = lerp(d.whites, preset.whites, -100, 100);
  out.blacks = lerp(d.blacks, preset.blacks, -100, 100);
  out.texture = lerp(d.texture, preset.texture, -100, 100);
  out.clarity = lerp(d.clarity, preset.clarity, -100, 100);
  out.dehaze = lerp(d.dehaze, preset.dehaze, -100, 100);
  out.vibrance = lerp(d.vibrance, preset.vibrance, -100, 100);
  out.saturation = lerp(d.saturation, preset.saturation, -100, 100);

  // Scale parametric & point curves (interpolate Y toward identity diagonal y=x)
  out.curve.parametricHighlights = lerp(0, preset.curve.parametricHighlights, -100, 100);
  out.curve.parametricLights = lerp(0, preset.curve.parametricLights, -100, 100);
  out.curve.parametricDarks = lerp(0, preset.curve.parametricDarks, -100, 100);
  out.curve.parametricShadows = lerp(0, preset.curve.parametricShadows, -100, 100);
  const scalePts = (pts: CurvePoint[]): CurvePoint[] =>
    pts.map(([x, y]) => [x, clamp(x + (y - x) * t, 0, 255)] as CurvePoint);
  out.curve.rgb = scalePts(preset.curve.rgb);
  out.curve.red = scalePts(preset.curve.red);
  out.curve.green = scalePts(preset.curve.green);
  out.curve.blue = scalePts(preset.curve.blue);

  // Scale HSL 8 bands
  (Object.keys(out.hsl) as Array<keyof AdjustmentState["hsl"]>).forEach((k) => {
    out.hsl[k] = {
      hue: lerp(0, preset.hsl[k].hue, -100, 100),
      sat: lerp(0, preset.hsl[k].sat, -100, 100),
      lum: lerp(0, preset.hsl[k].lum, -100, 100),
    };
  });

  // Scale Color Grading 4 wheels
  (["shadows", "midtones", "highlights", "global"] as const).forEach((w) => {
    out.grading[w] = {
      hue: preset.grading[w].hue,
      sat: lerp(0, preset.grading[w].sat, 0, 100),
      lum: lerp(0, preset.grading[w].lum, -100, 100),
    };
  });
  out.grading.blending = lerp(d.grading.blending, preset.grading.blending, 0, 100);
  out.grading.balance = lerp(d.grading.balance, preset.grading.balance, -100, 100);

  // Scale Calibration
  out.calibration = {
    shadowTint: lerp(0, preset.calibration.shadowTint, -100, 100),
    redHue: lerp(0, preset.calibration.redHue, -100, 100),
    redSat: lerp(0, preset.calibration.redSat, -100, 100),
    greenHue: lerp(0, preset.calibration.greenHue, -100, 100),
    greenSat: lerp(0, preset.calibration.greenSat, -100, 100),
    blueHue: lerp(0, preset.calibration.blueHue, -100, 100),
    blueSat: lerp(0, preset.calibration.blueSat, -100, 100),
  };

  // Scale Detail & Effects
  out.detail = {
    sharpenAmount: lerp(0, preset.detail.sharpenAmount, 0, 150),
    sharpenRadius: preset.detail.sharpenRadius,
    noiseLuma: lerp(0, preset.detail.noiseLuma, 0, 100),
    noiseColor: lerp(0, preset.detail.noiseColor, 0, 100),
  };
  out.effects = {
    vignetteAmount: lerp(0, preset.effects.vignetteAmount, -100, 100),
    vignetteMidpoint: preset.effects.vignetteMidpoint,
    vignetteRoundness: preset.effects.vignetteRoundness,
    vignetteFeather: preset.effects.vignetteFeather,
    grainAmount: lerp(0, preset.effects.grainAmount, 0, 100),
    grainSize: preset.effects.grainSize,
    grainRoughness: preset.effects.grainRoughness,
  };

  return out;
}

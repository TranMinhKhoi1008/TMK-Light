export type HslColorKey =
  | "red"
  | "orange"
  | "yellow"
  | "green"
  | "aqua"
  | "blue"
  | "purple"
  | "magenta";

export const HSL_COLORS: Array<{ key: HslColorKey; label: string; css: string }> = [
  { key: "red", label: "Red", css: "#ef4444" },
  { key: "orange", label: "Orange", css: "#f97316" },
  { key: "yellow", label: "Yellow", css: "#eab308" },
  { key: "green", label: "Green", css: "#22c55e" },
  { key: "aqua", label: "Aqua", css: "#06b6d4" },
  { key: "blue", label: "Blue", css: "#3b82f6" },
  { key: "purple", label: "Purple", css: "#a855f7" },
  { key: "magenta", label: "Magenta", css: "#ec4899" },
];

export interface HslBand {
  hue: number; // -100..100
  sat: number; // -100..100
  lum: number; // -100..100
}

export interface ColorWheel {
  hue: number; // 0..360
  sat: number; // 0..100
  lum: number; // -100..100
}

export type CurvePoint = [number, number]; // [x: 0..255, y: 0..255]

export interface CropRect {
  left: number; // 0..1
  top: number; // 0..1
  right: number; // 0..1
  bottom: number; // 0..1
}

export interface AdjustmentState {
  // Basic / White Balance
  temp: number; // -100..100
  tint: number; // -150..150
  exposure: number; // -5..5
  contrast: number; // -100..100
  highlights: number; // -100..100
  shadows: number; // -100..100
  whites: number; // -100..100
  blacks: number; // -100..100

  // Presence
  texture: number; // -100..100
  clarity: number; // -100..100
  dehaze: number; // -100..100
  vibrance: number; // -100..100
  saturation: number; // -100..100

  // Tone Curve
  curve: {
    parametricHighlights: number; // -100..100
    parametricLights: number; // -100..100
    parametricDarks: number; // -100..100
    parametricShadows: number; // -100..100
    rgb: CurvePoint[];
    red: CurvePoint[];
    green: CurvePoint[];
    blue: CurvePoint[];
  };

  // HSL / Color Mixer
  hsl: Record<HslColorKey, HslBand>;

  // Color Grading (4-way)
  grading: {
    shadows: ColorWheel;
    midtones: ColorWheel;
    highlights: ColorWheel;
    global: ColorWheel;
    blending: number; // 0..100
    balance: number; // -100..100
  };

  // Calibration
  calibration: {
    shadowTint: number; // -100..100
    redHue: number; // -100..100
    redSat: number; // -100..100
    greenHue: number; // -100..100
    greenSat: number; // -100..100
    blueHue: number; // -100..100
    blueSat: number; // -100..100
  };

  // Detail
  detail: {
    sharpenAmount: number; // 0..150
    sharpenRadius: number; // 0.5..3.0
    noiseLuma: number; // 0..100
    noiseColor: number; // 0..100
  };

  // Effects
  effects: {
    vignetteAmount: number; // -100..100
    vignetteMidpoint: number; // 0..100
    vignetteRoundness: number; // -100..100
    vignetteFeather: number; // 0..100
    grainAmount: number; // 0..100
    grainSize: number; // 0..100
    grainRoughness: number; // 0..100
  };

  // Transform / Crop
  transform: {
    crop: CropRect;
    rotateDeg: number; // 0, 90, 180, 270
    straightenDeg: number; // -45..45
    flipH: boolean;
    flipV: boolean;
  };

  // Optional 3D LUT (.cube)
  lutPath?: string | null;
  lutAmount?: number; // 0..200 (%)
}

export type AdjustmentSection =
  | "basic"
  | "curve"
  | "hsl"
  | "grading"
  | "calibration"
  | "detail"
  | "effects"
  | "transform";

export function createDefaultAdjustments(): AdjustmentState {
  const band = (): HslBand => ({ hue: 0, sat: 0, lum: 0 });
  const wheel = (): ColorWheel => ({ hue: 0, sat: 0, lum: 0 });
  return {
    temp: 0,
    tint: 0,
    exposure: 0,
    contrast: 0,
    highlights: 0,
    shadows: 0,
    whites: 0,
    blacks: 0,

    texture: 0,
    clarity: 0,
    dehaze: 0,
    vibrance: 0,
    saturation: 0,

    curve: {
      parametricHighlights: 0,
      parametricLights: 0,
      parametricDarks: 0,
      parametricShadows: 0,
      rgb: [
        [0, 0],
        [255, 255],
      ],
      red: [
        [0, 0],
        [255, 255],
      ],
      green: [
        [0, 0],
        [255, 255],
      ],
      blue: [
        [0, 0],
        [255, 255],
      ],
    },

    hsl: {
      red: band(),
      orange: band(),
      yellow: band(),
      green: band(),
      aqua: band(),
      blue: band(),
      purple: band(),
      magenta: band(),
    },

    grading: {
      shadows: wheel(),
      midtones: wheel(),
      highlights: wheel(),
      global: wheel(),
      blending: 50,
      balance: 0,
    },

    calibration: {
      shadowTint: 0,
      redHue: 0,
      redSat: 0,
      greenHue: 0,
      greenSat: 0,
      blueHue: 0,
      blueSat: 0,
    },

    detail: {
      sharpenAmount: 0,
      sharpenRadius: 1.0,
      noiseLuma: 0,
      noiseColor: 0,
    },

    effects: {
      vignetteAmount: 0,
      vignetteMidpoint: 50,
      vignetteRoundness: 0,
      vignetteFeather: 50,
      grainAmount: 0,
      grainSize: 25,
      grainRoughness: 50,
    },

    transform: {
      crop: { left: 0, top: 0, right: 1, bottom: 1 },
      rotateDeg: 0,
      straightenDeg: 0,
      flipH: false,
      flipV: false,
    },
  };
}

export function cloneAdjustments(a: AdjustmentState): AdjustmentState {
  return {
    ...a,
    curve: {
      ...a.curve,
      rgb: a.curve.rgb.map((p) => [p[0], p[1]] as CurvePoint),
      red: a.curve.red.map((p) => [p[0], p[1]] as CurvePoint),
      green: a.curve.green.map((p) => [p[0], p[1]] as CurvePoint),
      blue: a.curve.blue.map((p) => [p[0], p[1]] as CurvePoint),
    },
    hsl: {
      red: { ...a.hsl.red },
      orange: { ...a.hsl.orange },
      yellow: { ...a.hsl.yellow },
      green: { ...a.hsl.green },
      aqua: { ...a.hsl.aqua },
      blue: { ...a.hsl.blue },
      purple: { ...a.hsl.purple },
      magenta: { ...a.hsl.magenta },
    },
    grading: {
      shadows: { ...a.grading.shadows },
      midtones: { ...a.grading.midtones },
      highlights: { ...a.grading.highlights },
      global: { ...a.grading.global },
      blending: a.grading.blending,
      balance: a.grading.balance,
    },
    calibration: { ...a.calibration },
    detail: { ...a.detail },
    effects: { ...a.effects },
    transform: {
      ...a.transform,
      crop: { ...a.transform.crop },
    },
  };
}

export function resetAdjustmentSection(
  current: AdjustmentState,
  section: AdjustmentSection
): AdjustmentState {
  const def = createDefaultAdjustments();
  const next = cloneAdjustments(current);
  switch (section) {
    case "basic":
      next.temp = def.temp;
      next.tint = def.tint;
      next.exposure = def.exposure;
      next.contrast = def.contrast;
      next.highlights = def.highlights;
      next.shadows = def.shadows;
      next.whites = def.whites;
      next.blacks = def.blacks;
      next.texture = def.texture;
      next.clarity = def.clarity;
      next.dehaze = def.dehaze;
      next.vibrance = def.vibrance;
      next.saturation = def.saturation;
      break;
    case "curve":
      next.curve = def.curve;
      break;
    case "hsl":
      next.hsl = def.hsl;
      break;
    case "grading":
      next.grading = def.grading;
      break;
    case "calibration":
      next.calibration = def.calibration;
      break;
    case "detail":
      next.detail = def.detail;
      break;
    case "effects":
      next.effects = def.effects;
      break;
    case "transform":
      next.transform = def.transform;
      break;
  }
  return next;
}

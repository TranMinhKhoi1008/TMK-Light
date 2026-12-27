export const VERTEX_SHADER_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aUv;

out vec2 vUv;
out vec2 vScreenUv;

void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
  vUv = aUv;
  vScreenUv = aUv;
}
`;

export const FRAGMENT_SHADER_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
in vec2 vScreenUv;
out vec4 outColor;

uniform sampler2D uImage;
uniform sampler2D uCurveLut;
uniform sampler2D uLut3d;
uniform float uLut3dSize;
uniform float uLut3dAmount;
uniform bool uHasLut3d;
uniform vec2 uTexelSize;
uniform float uAspect;
uniform float uCropAspect;

// Compare / Clipping
uniform int uCompareMode; // 0 = edited, 1 = before, 2 = split
uniform float uSplitPos;
uniform bool uShowHighlightClip;
uniform bool uShowShadowClip;

// Transform & Crop
uniform vec4 uCrop;
uniform int uRotSteps; // 0 = 0°, 1 = 90° CW, 2 = 180°, 3 = 270° CW
uniform float uRotateRad; // fine Straighten radians only
uniform vec2 uFlip;

// Coherent uniform branch gates (huge speedup on integrated Intel/AMD GPUs)
uniform bool uHasDetailPass;
uniform bool uHasCalibration;
uniform bool uHasCurve;
uniform bool uHasHsl;
uniform bool uHasGrading;

// Basic / WB
uniform float uTemp;
uniform float uTint;
uniform float uExposure;
uniform float uContrast;
uniform float uHighlights;
uniform float uShadows;
uniform float uWhites;
uniform float uBlacks;

// Presence
uniform float uTexture;
uniform float uClarity;
uniform float uDehaze;
uniform float uVibrance;
uniform float uSaturation;

// HSL (8 bands)
uniform vec3 uHsl[8];

// Color Grading
uniform vec3 uGradeShadowsRgb;
uniform float uGradeShadowsLum;
uniform vec3 uGradeMidtonesRgb;
uniform float uGradeMidtonesLum;
uniform vec3 uGradeHighlightsRgb;
uniform float uGradeHighlightsLum;
uniform vec3 uGradeGlobalRgb;
uniform float uGradeGlobalLum;
uniform float uGradeBlending;
uniform float uGradeBalance;

// Calibration
uniform float uCalShadowTint;
uniform vec2 uCalRed;
uniform vec2 uCalGreen;
uniform vec2 uCalBlue;

// Detail & Effects
uniform float uSharpenAmount;
uniform float uNoiseLuma;
uniform float uNoiseColor;

uniform float uVignetteAmount;
uniform float uVignetteMidpoint;
uniform float uVignetteRoundness;
uniform float uVignetteFeather;

uniform float uGrainAmount;
uniform float uGrainSize;
uniform float uGrainRoughness;

// True IEC 61966-2-1 piecewise sRGB <-> 32-bit Linear transfer curves
// (Preserves deep shadow separation & crystal-clear tonal translucency like Lightroom Classic)
vec3 srgbToLinear(vec3 c) {
  c = max(c, vec3(0.0));
  vec3 lo = c / 12.92;
  vec3 hi = pow((c + 0.055) / 1.055, vec3(2.4));
  return mix(lo, hi, step(vec3(0.04045), c));
}

vec3 linearToSrgb(vec3 c) {
  c = max(c, vec3(0.0));
  vec3 lo = c * 12.92;
  vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), c));
}

float luma709(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

vec3 rgbToHsl(vec3 c) {
  float maxc = max(c.r, max(c.g, c.b));
  float minc = min(c.r, min(c.g, c.b));
  float l = 0.5 * (maxc + minc);
  float d = maxc - minc;
  float s = 0.0;
  float h = 0.0;
  if (d > 1e-4) {
    s = l > 0.5 ? d / max(2.0 - maxc - minc, 1e-4) : d / max(maxc + minc, 1e-4);
    if (maxc == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
    else if (maxc == c.g) h = (c.b - c.r) / d + 2.0;
    else h = (c.r - c.g) / d + 4.0;
    h /= 6.0;
  }
  return vec3(h, s, l);
}

float hue2rgb(float p, float q, float t) {
  if (t < 0.0) t += 1.0;
  if (t > 1.0) t -= 1.0;
  if (t < 0.16667) return p + (q - p) * 6.0 * t;
  if (t < 0.5) return q;
  if (t < 0.66667) return p + (q - p) * (0.66667 - t) * 6.0;
  return p;
}

vec3 hslToRgb(vec3 hsl) {
  float h = fract(hsl.x);
  float s = clamp(hsl.y, 0.0, 1.0);
  float l = clamp(hsl.z, 0.0, 1.0);
  if (s < 1e-4) return vec3(l);
  float q = l < 0.5 ? l * (1.0 + s) : l + s - l * s;
  float p = 2.0 * l - q;
  return vec3(
    hue2rgb(p, q, h + 0.33333),
    hue2rgb(p, q, h),
    hue2rgb(p, q, h - 0.33333)
  );
}

vec2 transformUv(vec2 uv) {
  // 1. Un-crop in oriented image space
  vec2 p = mix(uCrop.xy, uCrop.zw, uv);

  // 2. Undo fine Straighten rotation around center of oriented image
  if (abs(uRotateRad) > 0.0001) {
    vec2 centered = p - 0.5;
    centered.x *= uAspect;
    float cs = cos(-uRotateRad);
    float sn = sin(-uRotateRad);
    centered = vec2(centered.x * cs - centered.y * sn, centered.x * sn + centered.y * cs);
    centered.x /= uAspect;
    p = centered + 0.5;
  }

  // 3. Undo FlipH / FlipV
  if (uFlip.x < 0.0) p.x = 1.0 - p.x;
  if (uFlip.y < 0.0) p.y = 1.0 - p.y;

  // 4. Undo discrete 90° steps (1:1 pixel match with Rust image::rotate90/180/270)
  if (uRotSteps == 1) {
    p = vec2(p.y, 1.0 - p.x);
  } else if (uRotSteps == 2) {
    p = vec2(1.0 - p.x, 1.0 - p.y);
  } else if (uRotSteps == 3) {
    p = vec2(1.0 - p.y, p.x);
  }
  return p;
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float hueWeight(float h, float center, float width) {
  float d = abs(h - center);
  d = min(d, 1.0 - d);
  float x = clamp(1.0 - d / width, 0.0, 1.0);
  return x * x * (3.0 - 2.0 * x);
}

float hslCenter(int i) {
  if (i == 0) return 0.0;
  if (i == 1) return 0.083;
  if (i == 2) return 0.166;
  if (i == 3) return 0.333;
  if (i == 4) return 0.5;
  if (i == 5) return 0.63;
  if (i == 6) return 0.76;
  return 0.89;
}

void main() {
  vec2 sampleUv = transformUv(vUv);
  if (sampleUv.x < 0.0 || sampleUv.x > 1.0 || sampleUv.y < 0.0 || sampleUv.y > 1.0) {
    outColor = vec4(0.09, 0.09, 0.09, 1.0);
    return;
  }

  vec3 origSrgb = texture(uImage, sampleUv).rgb;

  // Instant Before / After compare (zero extra cost)
  if (uCompareMode == 1 || (uCompareMode == 2 && vScreenUv.x < uSplitPos)) {
    outColor = vec4(origSrgb, 1.0);
    return;
  }

  vec3 workingSrgb = origSrgb;

  // Optional spatial detail pass
  if (uHasDetailPass) {
    vec2 t = uTexelSize * 1.4;
    vec3 n1 = texture(uImage, sampleUv + vec2( t.x, 0.0)).rgb;
    vec3 n2 = texture(uImage, sampleUv + vec2(-t.x, 0.0)).rgb;
    vec3 n3 = texture(uImage, sampleUv + vec2(0.0,  t.y)).rgb;
    vec3 n4 = texture(uImage, sampleUv + vec2(0.0, -t.y)).rgb;
    vec3 blurSmall = (n1 + n2 + n3 + n4) * 0.25;

    if (uNoiseLuma > 0.001 || uNoiseColor > 0.001) {
      float diff = length(workingSrgb - blurSmall);
      float edgeProtect = smoothstep(0.16, 0.02, diff);
      float lumaOrig = luma709(workingSrgb);
      float lumaBlur = luma709(blurSmall);
      float lumaMix = mix(lumaOrig, lumaBlur, uNoiseLuma * edgeProtect * 0.55);
      vec3 chromaOrig = workingSrgb - lumaOrig;
      vec3 chromaBlur = blurSmall - lumaBlur;
      vec3 chromaMix = mix(chromaOrig, chromaBlur, uNoiseColor * 0.72);
      workingSrgb = clamp(vec3(lumaMix) + chromaMix, 0.0, 1.0);
    }

    vec3 highFreq = workingSrgb - blurSmall;
    float texGain = uTexture * 0.42 + uSharpenAmount * 0.30;
    if (abs(texGain) > 0.001) {
      workingSrgb = clamp(workingSrgb + highFreq * texGain, 0.0, 1.0);
    }

    if (abs(uClarity) > 0.001) {
      vec2 tWide = uTexelSize * 5.0;
      vec3 w1 = texture(uImage, sampleUv + vec2( tWide.x, 0.0)).rgb;
      vec3 w2 = texture(uImage, sampleUv + vec2(-tWide.x, 0.0)).rgb;
      vec3 w3 = texture(uImage, sampleUv + vec2(0.0,  tWide.y)).rgb;
      vec3 w4 = texture(uImage, sampleUv + vec2(0.0, -tWide.y)).rgb;
      vec3 blurWide = (w1 + w2 + w3 + w4) * 0.25;
      float midMask = 1.0 - abs(luma709(workingSrgb) * 2.0 - 1.0);
      workingSrgb = clamp(workingSrgb + (workingSrgb - blurWide) * uClarity * 0.34 * midMask, 0.0, 1.0);
    }
  }

  // 32-bit Linear light stage (true IEC sRGB decode)
  vec3 col = srgbToLinear(workingSrgb);

  // 1. White Balance (reciprocal exponential adaptation, energy-normalized)
  if (abs(uTemp) > 0.001 || abs(uTint) > 0.001) {
    float tempK = uTemp * 0.22;
    float tintK = uTint * 0.14;
    vec3 wbMult = vec3(
      exp(tempK + tintK * 0.32),
      exp(-tintK * 0.52),
      exp(-tempK + tintK * 0.32)
    );
    float wbLum = max(luma709(wbMult), 0.25);
    col *= wbMult / wbLum;
  }

  // 2. Photographic Linear Exposure
  if (abs(uExposure) > 0.001) {
    col *= exp2(uExposure * 0.90);
  }

  // 3. Calibration (uniform-gated)
  if (uHasCalibration) {
    float lStart = luma709(col);
    float calShadowMask = 1.0 - smoothstep(0.0, 0.35, lStart);
    col.g -= uCalShadowTint * 0.035 * calShadowMask;
    col.r += uCalShadowTint * 0.018 * calShadowMask;
    col.b += uCalShadowTint * 0.018 * calShadowMask;

    float rH = uCalRed.x * 0.12;
    float gH = uCalGreen.x * 0.12;
    float bH = uCalBlue.x * 0.12;
    mat3 calMat = mat3(
      1.0,           max(0.0, gH),  max(0.0, bH),
      max(0.0, rH),  1.0,           max(0.0, -bH),
      max(0.0, -rH), max(0.0, -gH), 1.0
    );
    col = max(calMat * col, vec3(0.0));
    vec3 calSatW = vec3(1.0 + uCalRed.y * 0.20, 1.0 + uCalGreen.y * 0.20, 1.0 + uCalBlue.y * 0.20);
    float calLum = luma709(col);
    col = max(mix(vec3(calLum), col * calSatW, 1.0), vec3(0.0));
  }

  // 4. Black-Anchored Atmospheric Dehaze (cuts haze veil without crushing shadows to dead black)
  if (abs(uDehaze) > 0.001) {
    if (uDehaze > 0.0) {
      float lDh0 = max(luma709(col), 1e-5);
      float lDh1 = pow(lDh0, 1.0 + uDehaze * 0.36) * (1.0 + uDehaze * 0.14);
      col *= lDh1 / lDh0;
      float lDh2 = luma709(col);
      col = max(mix(vec3(lDh2), col, 1.0 + uDehaze * 0.18), vec3(0.0));
    } else {
      float mist = -uDehaze;
      col = max(col * (1.0 - mist * 0.18) + vec3(mist * 0.045), vec3(0.0));
    }
  }

  // 4b. Luminance-Coupled Filmic Highlight Shoulder + Linear Highlight Headroom Recovery
  // Exact identity on [0..1] at neutral defaults (pure crisp 255 whites); silky film rolloff when brightening!
  {
    float hiRecover = max(0.0, -uHighlights) * 0.34;
    float evRoom = clamp(uExposure * 0.14, 0.0, 0.28) + hiRecover;
    float knee = 1.0 - clamp(evRoom, 0.0, 0.52);
    float span = 1.015 - knee;
    float lCol = luma709(col);
    float maxCol = max(col.r, max(col.g, col.b));
    float peak = mix(lCol, maxCol, 0.55);
    if (peak > knee) {
      float over = peak - knee;
      float comp = knee + (over * span) / max(over + span, 1e-5);
      col *= comp / max(peak, 1e-5);
      float rollT = over / (over + 0.65);
      float colL2 = luma709(col);
      col = mix(col, vec3(colL2), rollT * 0.15);
    }
  }

  vec3 srgb = clamp(linearToSrgb(col), 0.0, 1.0);

  // 5a. Luminance-Guided Midtone-Balanced Contrast FIRST (matches Lightroom Classic Basic order
  // so Highlights/Whites/Shadows/Blacks retain full final authority over tonal endpoints!)
  if (abs(uContrast) > 0.001) {
    float l = clamp(luma709(srgb), 0.0, 1.0);
    float t = pow(max(l, 1e-5), 0.90);
    float scT = t * t * (3.0 - 2.0 * t);
    float lSc = pow(max(scT, 1e-5), 1.1111111);
    float lNew = clamp(mix(l, lSc, uContrast * 0.52), 0.0, 1.0);
    vec3 sLuma = srgb * (lNew / max(l, 1e-4));
    vec3 scRgb = srgb * srgb * (3.0 - 2.0 * srgb);
    vec3 sRgb = mix(srgb, scRgb, uContrast * 0.48);
    srgb = clamp(mix(sRgb, sLuma, 0.72), 0.0, 1.0);
  }

  // 5b. Chromaticity-Preserving Perceptual Tone Sculpting + Highlight Chroma Density Restoration
  if (abs(uHighlights) + abs(uShadows) + abs(uWhites) + abs(uBlacks) > 0.001) {
    float l = luma709(srgb);
    float wSh = pow(max(1.0 - l, 0.0), 2.1) * smoothstep(0.0, 0.055, l);
    float wHi = smoothstep(0.36, 0.90, l) * (1.0 - 0.20 * smoothstep(0.95, 1.0, l));
    float wWh = smoothstep(0.45, 0.99, l);
    float wBl = pow(max(1.0 - smoothstep(0.0, 0.38, l), 0.0), 1.6);

    float dRatio =
      uHighlights * 0.21 * wHi +
      uShadows    * 0.24 * wSh +
      uWhites     * 0.16 * wWh +
      min(0.0, uBlacks) * 0.15 * wBl;
    float dMatte = max(0.0, uBlacks) * 0.13 * wBl;

    float targetL = clamp(l + dRatio, 0.0, 1.0);
    float gain = targetL / max(l, 1e-4);
    float ratioW = 0.84 * smoothstep(0.012, 0.09, l);
    float satOrig = max(srgb.r, max(srgb.g, srgb.b)) - min(srgb.r, min(srgb.g, srgb.b));
    srgb = mix(srgb + (targetL - l), srgb * gain, ratioW);

    // Hunt-effect fullness when opening shadows + color density restoration when recovering bright outdoor highlights!
    float lift = max(targetL - l, 0.0);
    float recover = max(l - targetL, 0.0);
    float chromaColorMask = smoothstep(0.018, 0.11, satOrig);
    float chromaBoost = 1.0 + lift * 0.32 + recover * 0.68 * chromaColorMask;
    float sl = luma709(srgb);
    srgb = mix(vec3(sl), srgb, chromaBoost);
    srgb = clamp(srgb + vec3(dMatte), 0.0, 1.0);
  }

  // 6. Tone Curve (uniform-gated)
  if (uHasCurve) {
    srgb.r = texture(uCurveLut, vec2(srgb.r, 0.5)).r;
    srgb.g = texture(uCurveLut, vec2(srgb.g, 0.5)).g;
    srgb.b = texture(uCurveLut, vec2(srgb.b, 0.5)).b;
  }

  // 7. Natural Vibrance & Soft Saturation
  if (abs(uVibrance) > 0.001 || abs(uSaturation) > 0.001) {
    float lv = luma709(srgb);
    float maxC = max(srgb.r, max(srgb.g, srgb.b));
    float minC = min(srgb.r, min(srgb.g, srgb.b));
    float satCur = maxC - minC;
    float skinProtect = smoothstep(0.0, 0.14, srgb.r - srgb.b) * smoothstep(0.0, 0.09, srgb.g - srgb.b);
    float vibAmt = uVibrance * (1.0 - satCur) * (1.0 - skinProtect * 0.55) * 0.42;
    float satTotal = 1.0 + uSaturation * 0.55 + vibAmt;
    srgb = clamp(mix(vec3(lv), srgb, max(satTotal, 0.0)), 0.0, 1.0);
  }

  // 8. HSL / Color Mixer (uniform-gated: ZERO cost when all HSL sliders are 0!)
  if (uHasHsl) {
    vec3 hsl = rgbToHsl(srgb);
    if (hsl.y > 0.01) {
      float hueDelta = 0.0;
      float satDelta = 0.0;
      float lumDelta = 0.0;
      for (int i = 0; i < 8; i++) {
        vec3 band = uHsl[i];
        if (abs(band.x) + abs(band.y) + abs(band.z) < 0.0005) continue;
        float w = hueWeight(hsl.x, hslCenter(i), 0.13);
        if (w > 0.0) {
          hueDelta += band.x * w * 0.048;
          satDelta += band.y * w * 0.45;
          lumDelta += band.z * w * 0.18;
        }
      }
      hsl.x = fract(hsl.x + hueDelta);
      hsl.y = clamp(hsl.y * (1.0 + satDelta), 0.0, 1.0);
      hsl.z = clamp(hsl.z + lumDelta * (0.25 + 0.75 * hsl.y), 0.0, 1.0);
      srgb = hslToRgb(hsl);
    }
  }

  // 9. Color Grading (uniform-gated)
  if (uHasGrading) {
    float lg = luma709(srgb);
    float balShift = uGradeBalance * 0.22;
    float midCenter = clamp(0.5 + balShift, 0.18, 0.82);
    float blendSpan = mix(0.20, 0.58, uGradeBlending);

    float wSh = 1.0 - smoothstep(midCenter - blendSpan, midCenter + blendSpan * 0.35, lg);
    float wHi = smoothstep(midCenter - blendSpan * 0.35, midCenter + blendSpan, lg);
    float wMd = clamp(1.0 - wSh - wHi, 0.0, 1.0);

    vec3 gradeShift =
      (uGradeShadowsRgb    * 0.11 + vec3(uGradeShadowsLum    * 0.10)) * wSh +
      (uGradeMidtonesRgb   * 0.09 + vec3(uGradeMidtonesLum   * 0.10)) * wMd +
      (uGradeHighlightsRgb * 0.10 + vec3(uGradeHighlightsLum * 0.10)) * wHi +
      (uGradeGlobalRgb     * 0.08 + vec3(uGradeGlobalLum     * 0.09));
    srgb = clamp(srgb + gradeShift, 0.0, 1.0);
  }

  // 10. Post-Crop Vignette
  if (abs(uVignetteAmount) > 0.001) {
    vec2 p = vUv - 0.5;
    float roundScale = mix(uCropAspect, 1.0, (uVignetteRoundness + 1.0) * 0.5);
    p.x *= roundScale;
    float dist = length(p) * 1.4142;
    float mid = mix(0.28, 1.18, uVignetteMidpoint);
    float feather = max(0.12, uVignetteFeather * 0.90);
    float vig = smoothstep(mid - feather * 0.5, mid + feather * 0.5, dist);
    srgb = clamp(srgb * (1.0 + uVignetteAmount * vig * 0.50), 0.0, 1.0);
  }

  // 10b. 3D LUT (.cube) sampled from 2D strip atlas (width = N*N, height = N)
  if (uHasLut3d && uLut3dSize > 1.5 && uLut3dAmount > 0.001) {
    float n = uLut3dSize;
    float blueIdx = clamp(srgb.b, 0.0, 1.0) * (n - 1.0);
    float b0 = floor(blueIdx);
    float b1 = min(b0 + 1.0, n - 1.0);
    float fracB = blueIdx - b0;

    float uBase = (clamp(srgb.r, 0.0, 1.0) * (n - 1.0) + 0.5) / (n * n);
    float vCoord = (clamp(srgb.g, 0.0, 1.0) * (n - 1.0) + 0.5) / n;

    vec3 c0 = texture(uLut3d, vec2(uBase + b0 / n, vCoord)).rgb;
    vec3 c1 = texture(uLut3d, vec2(uBase + b1 / n, vCoord)).rgb;
    vec3 lutCol = mix(c0, c1, fracB);
    srgb = clamp(mix(srgb, lutCol, clamp(uLut3dAmount, 0.0, 1.5)), 0.0, 1.0);
  }

  // 11. Subtle Film Grain
  if (uGrainAmount > 0.001) {
    float scale = mix(900.0, 260.0, uGrainSize);
    float g = hash12(floor(vUv * scale)) - 0.5;
    float rough = mix(0.65, 1.25, uGrainRoughness);
    float midWeight = 1.0 - abs(luma709(srgb) * 2.0 - 1.0) * 0.5;
    srgb = clamp(srgb + g * uGrainAmount * 0.09 * rough * midWeight, 0.0, 1.0);
  }

  // 12. Clipping Indicators
  if (uShowHighlightClip && max(srgb.r, max(srgb.g, srgb.b)) >= 0.992) {
    srgb = vec3(1.0, 0.18, 0.18);
  } else if (uShowShadowClip && min(srgb.r, min(srgb.g, srgb.b)) <= 0.008) {
    srgb = vec3(0.18, 0.45, 1.0);
  }

  outColor = vec4(srgb, 1.0);
}
`;

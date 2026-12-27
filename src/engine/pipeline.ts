import { buildCombinedCurveTextureData, wheelToRgbOffset } from "../lib/colorMath";
import { HSL_COLORS, type AdjustmentState } from "../types/adjustments";
import { computeHistogramFromRgba, type HistogramData } from "./histogram";
import { FRAGMENT_SHADER_SRC, VERTEX_SHADER_SRC } from "./shaders";

export interface RenderOptions {
  compareMode: 0 | 1 | 2; // 0 = edited, 1 = before, 2 = split
  splitPos: number;
  showHighlightClip: boolean;
  showShadowClip: boolean;
  interactive?: boolean;
  ignoreCrop?: boolean;  // when true, shows full uncropped photo behind interactive CropOverlay
}

const MAX_UPLOAD_DIM = 2048;
const HIST_W = 160;
const HIST_H = 120;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Không tạo được WebGL shader");
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) || "Shader compile error";
    gl.deleteShader(shader);
    throw new Error(info);
  }
  return shader;
}

export class WebGLPipeline {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private imageTex: WebGLTexture;
  private curveTex: WebGLTexture;
  private lut3dTex: WebGLTexture;
  private lut3dSize = 0;
  private histFbo: WebGLFramebuffer;
  private histTex: WebGLTexture;
  private histPixels = new Uint8Array(HIST_W * HIST_H * 4);
  private vao: WebGLVertexArrayObject;
  private vbo: WebGLBuffer;
  private imageWidth = 1;
  private imageHeight = 1;
  private lastCurveKey = "";
  private hslBuf = new Float32Array(24);
  private uniforms = new Map<string, WebGLUniformLocation | null>();
  private resizeCanvas: HTMLCanvasElement | null = null;

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
    });
    if (!gl) {
      throw new Error("Thiết bị không hỗ trợ WebGL2");
    }
    this.gl = gl;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(prog) || "Shader link error");
    }
    this.program = prog;

    // Standard full-screen quad VAO + VBO (100% portable across all WebGL2 drivers)
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    this.vbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    const quad = new Float32Array([
      // x, y, u, v
      -1, -1, 0, 1,
       1, -1, 1, 1,
      -1,  1, 0, 0,
       1,  1, 1, 0,
    ]);
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
    gl.bindVertexArray(null);

    // Image texture (razor-sharp LOD-0 linear filtering matching 1:1 backbuffer texels)
    this.imageTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.imageTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    // 256x1 Tone Curve LUT texture
    this.curveTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.curveTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    const identity = new Uint8Array(256 * 4);
    for (let i = 0; i < 256; i++) {
      identity[i * 4 + 0] = i;
      identity[i * 4 + 1] = i;
      identity[i * 4 + 2] = i;
      identity[i * 4 + 3] = 255;
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, identity);

    // 3D LUT (.cube) 2D strip atlas texture (allocated on demand when user picks a .cube preset)
    this.lut3dTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.lut3dTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));

    // Dedicated 160x120 offscreen FBO for 100% deterministic, zero-flicker GPU Histogram readback
    this.histTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.histTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, HIST_W, HIST_H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

    this.histFbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.histFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.histTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  uploadLut3d(size: number, rgba: Uint8Array | number[]) {
    const gl = this.gl;
    const data = rgba instanceof Uint8Array ? rgba : new Uint8Array(rgba);
    this.lut3dSize = size;
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.lut3dTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size * size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  }

  clearLut3d() {
    this.lut3dSize = 0;
  }

  private loc(name: string): WebGLUniformLocation | null {
    if (!this.uniforms.has(name)) {
      this.uniforms.set(name, this.gl.getUniformLocation(this.program, name));
    }
    return this.uniforms.get(name)!;
  }

  /**
   * Uploads an ImageBitmap or HTMLImageElement to the GPU texture once per photo.
   * Caps texture dimensions to MAX_UPLOAD_DIM (2048px) so VRAM stays light on 8GB laptops.
   */
  uploadSource(source: ImageBitmap | HTMLImageElement) {
    const gl = this.gl;
    const srcW = source instanceof ImageBitmap ? source.width : source.naturalWidth || source.width;
    const srcH = source instanceof ImageBitmap ? source.height : source.naturalHeight || source.height;
    if (!srcW || !srcH) {
      throw new Error("Ảnh decoded có kích thước 0");
    }

    const maxTex = Math.min(MAX_UPLOAD_DIM, gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048);
    let uploadTarget: TexImageSource = source;
    let targetW = srcW;
    let targetH = srcH;

    if (srcW > maxTex || srcH > maxTex) {
      const scale = maxTex / Math.max(srcW, srcH);
      targetW = Math.max(1, Math.round(srcW * scale));
      targetH = Math.max(1, Math.round(srcH * scale));

      // Progressive 2x step-down avoids mushy aliasing when shrinking 5760px CR2 -> 2048px
      let curSource: CanvasImageSource = source;
      let curW = srcW;
      let curH = srcH;
      while (curW * 0.5 > targetW * 1.15) {
        const halfW = Math.max(targetW, Math.round(curW * 0.5));
        const halfH = Math.max(targetH, Math.round(curH * 0.5));
        const step = document.createElement("canvas");
        step.width = halfW;
        step.height = halfH;
        const sctx = step.getContext("2d");
        if (!sctx) break;
        sctx.imageSmoothingEnabled = true;
        sctx.imageSmoothingQuality = "high";
        sctx.drawImage(curSource, 0, 0, halfW, halfH);
        curSource = step;
        curW = halfW;
        curH = halfH;
      }

      if (!this.resizeCanvas) {
        this.resizeCanvas = document.createElement("canvas");
      }
      this.resizeCanvas.width = targetW;
      this.resizeCanvas.height = targetH;
      const ctx = this.resizeCanvas.getContext("2d");
      if (ctx) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(curSource, 0, 0, targetW, targetH);
        uploadTarget = this.resizeCanvas;
      }
    }

    this.imageWidth = targetW;
    this.imageHeight = targetH;

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.imageTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, uploadTarget);

    const err = gl.getError();
    if (err !== gl.NO_ERROR) {
      throw new Error(`WebGL upload texture lỗi (code ${err})`);
    }
  }

  getDimensions() {
    return { width: this.imageWidth, height: this.imageHeight };
  }

  render(adj: AdjustmentState, opts: RenderOptions) {
    const gl = this.gl;
    const canvas = gl.canvas as HTMLCanvasElement;

    const activeCrop = opts.ignoreCrop
      ? { left: 0, top: 0, right: 1, bottom: 1 }
      : adj.transform.crop;
    const cropW = Math.max(0.05, activeCrop.right - activeCrop.left);
    const cropH = Math.max(0.05, activeCrop.bottom - activeCrop.top);
    const swapped = Math.abs(adj.transform.rotateDeg % 180) === 90;
    const baseW = swapped ? this.imageHeight : this.imageWidth;
    const baseH = swapped ? this.imageWidth : this.imageHeight;
    const targetW = Math.max(1, Math.round(baseW * cropW));
    const targetH = Math.max(1, Math.round(baseH * cropH));

    // Keep WebGL backbuffer dimensions 100% locked during slider drags & preset clicks!
    // (Prevents WebKit2GTK backbuffer reallocation flicker & 140ms dual-res twitch.)
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, targetW, targetH);
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);

    // Value-based curve signature check (cloneAdjustments creates new curve refs on every slider move!)
    const c = adj.curve;
    const curveKey = `${c.parametricShadows},${c.parametricDarks},${c.parametricLights},${c.parametricHighlights}|${c.rgb.join(";")}|${c.red.join(";")}|${c.green.join(";")}|${c.blue.join(";")}`;
    if (curveKey !== this.lastCurveKey) {
      this.lastCurveKey = curveKey;
      const data = buildCombinedCurveTextureData(c);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.curveTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 1, gl.RGBA, gl.UNSIGNED_BYTE, data);
    }

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.imageTex);
    gl.uniform1i(this.loc("uImage"), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.curveTex);
    gl.uniform1i(this.loc("uCurveLut"), 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.lut3dTex);
    gl.uniform1i(this.loc("uLut3d"), 2);
    const hasLut3d = Boolean(adj.lutPath) && this.lut3dSize > 1;
    gl.uniform1i(this.loc("uHasLut3d"), hasLut3d ? 1 : 0);
    gl.uniform1f(this.loc("uLut3dSize"), this.lut3dSize);
    gl.uniform1f(this.loc("uLut3dAmount"), (adj.lutAmount ?? 100) / 100);

    gl.uniform2f(this.loc("uTexelSize"), 1 / this.imageWidth, 1 / this.imageHeight);
    gl.uniform1f(this.loc("uAspect"), baseW / Math.max(1, baseH));
    gl.uniform1f(this.loc("uCropAspect"), targetW / Math.max(1, targetH));

    gl.uniform1i(this.loc("uCompareMode"), opts.compareMode);
    gl.uniform1f(this.loc("uSplitPos"), opts.splitPos);
    gl.uniform1i(this.loc("uShowHighlightClip"), opts.showHighlightClip ? 1 : 0);
    gl.uniform1i(this.loc("uShowShadowClip"), opts.showShadowClip ? 1 : 0);

    gl.uniform4f(
      this.loc("uCrop"),
      activeCrop.left,
      activeCrop.top,
      activeCrop.right,
      activeCrop.bottom
    );
    const rotSteps = ((Math.round(adj.transform.rotateDeg / 90) % 4) + 4) % 4;
    gl.uniform1i(this.loc("uRotSteps"), rotSteps);
    const straightenRad = (adj.transform.straightenDeg * Math.PI) / 180;
    gl.uniform1f(this.loc("uRotateRad"), straightenRad);
    gl.uniform2f(this.loc("uFlip"), adj.transform.flipH ? -1 : 1, adj.transform.flipV ? -1 : 1);

    gl.uniform1f(this.loc("uTemp"), adj.temp / 100);
    gl.uniform1f(this.loc("uTint"), adj.tint / 150);
    gl.uniform1f(this.loc("uExposure"), adj.exposure);
    gl.uniform1f(this.loc("uContrast"), adj.contrast / 100);
    gl.uniform1f(this.loc("uHighlights"), adj.highlights / 100);
    gl.uniform1f(this.loc("uShadows"), adj.shadows / 100);
    gl.uniform1f(this.loc("uWhites"), adj.whites / 100);
    gl.uniform1f(this.loc("uBlacks"), adj.blacks / 100);
    gl.uniform1f(this.loc("uTexture"), adj.texture / 100);
    gl.uniform1f(this.loc("uClarity"), adj.clarity / 100);
    gl.uniform1f(this.loc("uDehaze"), adj.dehaze / 100);
    gl.uniform1f(this.loc("uVibrance"), adj.vibrance / 100);
    gl.uniform1f(this.loc("uSaturation"), adj.saturation / 100);

    const hslData = this.hslBuf;
    for (let i = 0; i < HSL_COLORS.length; i++) {
      const band = adj.hsl[HSL_COLORS[i].key];
      hslData[i * 3 + 0] = band.hue / 100;
      hslData[i * 3 + 1] = band.sat / 100;
      hslData[i * 3 + 2] = band.lum / 100;
    }
    gl.uniform3fv(this.loc("uHsl[0]"), hslData);

    const gSh = wheelToRgbOffset(adj.grading.shadows.hue, adj.grading.shadows.sat);
    const gMd = wheelToRgbOffset(adj.grading.midtones.hue, adj.grading.midtones.sat);
    const gHi = wheelToRgbOffset(adj.grading.highlights.hue, adj.grading.highlights.sat);
    const gGl = wheelToRgbOffset(adj.grading.global.hue, adj.grading.global.sat);
    gl.uniform3f(this.loc("uGradeShadowsRgb"), gSh[0], gSh[1], gSh[2]);
    gl.uniform1f(this.loc("uGradeShadowsLum"), adj.grading.shadows.lum / 100);
    gl.uniform3f(this.loc("uGradeMidtonesRgb"), gMd[0], gMd[1], gMd[2]);
    gl.uniform1f(this.loc("uGradeMidtonesLum"), adj.grading.midtones.lum / 100);
    gl.uniform3f(this.loc("uGradeHighlightsRgb"), gHi[0], gHi[1], gHi[2]);
    gl.uniform1f(this.loc("uGradeHighlightsLum"), adj.grading.highlights.lum / 100);
    gl.uniform3f(this.loc("uGradeGlobalRgb"), gGl[0], gGl[1], gGl[2]);
    gl.uniform1f(this.loc("uGradeGlobalLum"), adj.grading.global.lum / 100);
    gl.uniform1f(this.loc("uGradeBlending"), adj.grading.blending / 100);
    gl.uniform1f(this.loc("uGradeBalance"), adj.grading.balance / 100);

    gl.uniform1f(this.loc("uCalShadowTint"), adj.calibration.shadowTint / 100);
    gl.uniform2f(this.loc("uCalRed"), adj.calibration.redHue / 100, adj.calibration.redSat / 100);
    gl.uniform2f(this.loc("uCalGreen"), adj.calibration.greenHue / 100, adj.calibration.greenSat / 100);
    gl.uniform2f(this.loc("uCalBlue"), adj.calibration.blueHue / 100, adj.calibration.blueSat / 100);

    const hasDetail =
      adj.texture !== 0 ||
      adj.clarity !== 0 ||
      adj.detail.sharpenAmount > 0 ||
      adj.detail.noiseLuma > 0 ||
      adj.detail.noiseColor > 0;
    const hasCal =
      adj.calibration.shadowTint !== 0 ||
      adj.calibration.redHue !== 0 ||
      adj.calibration.redSat !== 0 ||
      adj.calibration.greenHue !== 0 ||
      adj.calibration.greenSat !== 0 ||
      adj.calibration.blueHue !== 0 ||
      adj.calibration.blueSat !== 0;
    const hasCurve =
      adj.curve.parametricHighlights !== 0 ||
      adj.curve.parametricLights !== 0 ||
      adj.curve.parametricDarks !== 0 ||
      adj.curve.parametricShadows !== 0 ||
      adj.curve.rgb.length > 2 ||
      adj.curve.red.length > 2 ||
      adj.curve.green.length > 2 ||
      adj.curve.blue.length > 2 ||
      adj.curve.rgb[0][1] !== 0 ||
      adj.curve.rgb[1][1] !== 255 ||
      adj.curve.red[0][1] !== 0 ||
      adj.curve.red[1][1] !== 255 ||
      adj.curve.green[0][1] !== 0 ||
      adj.curve.green[1][1] !== 255 ||
      adj.curve.blue[0][1] !== 0 ||
      adj.curve.blue[1][1] !== 255;
    const hasHsl = HSL_COLORS.some(
      ({ key }) =>
        adj.hsl[key].hue !== 0 || adj.hsl[key].sat !== 0 || adj.hsl[key].lum !== 0
    );
    const hasGrading =
      adj.grading.shadows.sat !== 0 ||
      adj.grading.shadows.lum !== 0 ||
      adj.grading.midtones.sat !== 0 ||
      adj.grading.midtones.lum !== 0 ||
      adj.grading.highlights.sat !== 0 ||
      adj.grading.highlights.lum !== 0 ||
      adj.grading.global.sat !== 0 ||
      adj.grading.global.lum !== 0;

    gl.uniform1i(this.loc("uHasDetailPass"), hasDetail ? 1 : 0);
    gl.uniform1i(this.loc("uHasCalibration"), hasCal ? 1 : 0);
    gl.uniform1i(this.loc("uHasCurve"), hasCurve ? 1 : 0);
    gl.uniform1i(this.loc("uHasHsl"), hasHsl ? 1 : 0);
    gl.uniform1i(this.loc("uHasGrading"), hasGrading ? 1 : 0);
    gl.uniform1f(this.loc("uSharpenAmount"), adj.detail.sharpenAmount / 100);
    gl.uniform1f(this.loc("uNoiseLuma"), adj.detail.noiseLuma / 100);
    gl.uniform1f(this.loc("uNoiseColor"), adj.detail.noiseColor / 100);

    gl.uniform1f(this.loc("uVignetteAmount"), adj.effects.vignetteAmount / 100);
    gl.uniform1f(this.loc("uVignetteMidpoint"), adj.effects.vignetteMidpoint / 100);
    gl.uniform1f(this.loc("uVignetteRoundness"), adj.effects.vignetteRoundness / 100);
    gl.uniform1f(this.loc("uVignetteFeather"), adj.effects.vignetteFeather / 100);
    gl.uniform1f(this.loc("uGrainAmount"), adj.effects.grainAmount / 100);
    gl.uniform1f(this.loc("uGrainSize"), adj.effects.grainSize / 100);
    gl.uniform1f(this.loc("uGrainRoughness"), adj.effects.grainRoughness / 100);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.flush();
  }

  /**
   * Renders the clean edited post-crop image directly into the private 160x120 WebGL2 FBO
   * and computes the RGB + Luma histogram synchronously (< 0.3ms, immune to WebKit2GTK backbuffer clearing).
   * Call immediately after `render(adj, opts)` while program, VAO, and color uniforms are bound.
   */
  computeHistogram(adj: AdjustmentState): HistogramData | null {
    const gl = this.gl;
    if (this.imageWidth <= 1 || this.imageHeight <= 1) return null;

    const c = adj.transform.crop;
    const swapped = Math.abs(adj.transform.rotateDeg % 180) === 90;
    const baseW = swapped ? this.imageHeight : this.imageWidth;
    const baseH = swapped ? this.imageWidth : this.imageHeight;
    const cropW = Math.max(0.05, c.right - c.left);
    const cropH = Math.max(0.05, c.bottom - c.top);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.histFbo);
    gl.viewport(0, 0, HIST_W, HIST_H);
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);

    // Always evaluate true edited pixels inside the active crop (never polluted by J red/blue overlay or Before split)
    gl.uniform1i(this.loc("uCompareMode"), 0);
    gl.uniform1i(this.loc("uShowHighlightClip"), 0);
    gl.uniform1i(this.loc("uShowShadowClip"), 0);
    gl.uniform4f(this.loc("uCrop"), c.left, c.top, c.right, c.bottom);
    gl.uniform1f(
      this.loc("uCropAspect"),
      (baseW * cropW) / Math.max(1, baseH * cropH)
    );

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.readPixels(0, 0, HIST_W, HIST_H, gl.RGBA, gl.UNSIGNED_BYTE, this.histPixels);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    return computeHistogramFromRgba(this.histPixels, HIST_W * HIST_H);
  }

  dispose() {
    const gl = this.gl;
    gl.deleteFramebuffer(this.histFbo);
    gl.deleteTexture(this.histTex);
    gl.deleteTexture(this.imageTex);
    gl.deleteTexture(this.curveTex);
    gl.deleteTexture(this.lut3dTex);
    gl.deleteBuffer(this.vbo);
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.program);
  }
}

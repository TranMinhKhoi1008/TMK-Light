import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CropOverlay } from "./CropOverlay";
import { WebGLPipeline } from "../../engine/pipeline";
import { loadCubeLut, type CubeLutData } from "../../lib/ipc";
import { getProxy, prefetchNeighbors, proxyCache, thumbCache } from "../../lib/previewCache";
import { useEditStore } from "../../state/editStore";
import { useHistogramStore } from "../../state/histogramStore";
import { usePhotoStore } from "../../state/photoStore";
import { createDefaultAdjustments } from "../../types/adjustments";

const DEFAULT_ADJ = createDefaultAdjustments();

function isOnlyCropBoxChanged(a: typeof DEFAULT_ADJ, b: typeof DEFAULT_ADJ): boolean {
  if (
    a.temp !== b.temp ||
    a.tint !== b.tint ||
    a.exposure !== b.exposure ||
    a.contrast !== b.contrast ||
    a.highlights !== b.highlights ||
    a.shadows !== b.shadows ||
    a.whites !== b.whites ||
    a.blacks !== b.blacks ||
    a.texture !== b.texture ||
    a.clarity !== b.clarity ||
    a.dehaze !== b.dehaze ||
    a.vibrance !== b.vibrance ||
    a.saturation !== b.saturation ||
    a.lutPath !== b.lutPath ||
    a.lutAmount !== b.lutAmount ||
    a.transform.rotateDeg !== b.transform.rotateDeg ||
    a.transform.straightenDeg !== b.transform.straightenDeg ||
    a.transform.flipH !== b.transform.flipH ||
    a.transform.flipV !== b.transform.flipV
  ) {
    return false;
  }
  return (
    JSON.stringify(a.curve) === JSON.stringify(b.curve) &&
    JSON.stringify(a.hsl) === JSON.stringify(b.hsl) &&
    JSON.stringify(a.grading) === JSON.stringify(b.grading) &&
    JSON.stringify(a.calibration) === JSON.stringify(b.calibration) &&
    JSON.stringify(a.detail) === JSON.stringify(b.detail) &&
    JSON.stringify(a.effects) === JSON.stringify(b.effects)
  );
}

let activeSnapshotFn: (() => string | null) | null = null;

export function captureViewportSnapshot(): string | null {
  return activeSnapshotFn ? activeSnapshotFn() : null;
}

export function Viewport() {
  const activePath = usePhotoStore((s) => s.activePath);
  const photos = usePhotoStore((s) => s.photos);
  const photoPaths = useMemo(() => photos.map((p) => p.path), [photos]);
  const activeIndex = activePath ? photoPaths.indexOf(activePath) : -1;
  const activePhoto = activeIndex >= 0 ? photos[activeIndex] : null;

  const beforeAfterMode = useEditStore((s) => s.beforeAfterMode);
  const splitPos = useEditStore((s) => s.splitPos);
  const setSplitPos = useEditStore((s) => s.setSplitPos);
  const showCropMode = useEditStore((s) => s.showCropMode);
  const currentCrop = useEditStore((s) =>
    activePath ? (s.byPath[activePath] ?? DEFAULT_ADJ).transform.crop : DEFAULT_ADJ.transform.crop
  );
  const currentRotateDeg = useEditStore((s) =>
    activePath ? (s.byPath[activePath] ?? DEFAULT_ADJ).transform.rotateDeg : 0
  );
  const setHistogram = useHistogramStore((s) => s.setData);
  const [imageAspect, setImageAspect] = useState(1.5);
  const [viewportBounds, setViewportBounds] = useState({ w: 960, h: 680 });

  const viewportRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pipelineRef = useRef<WebGLPipeline | null>(null);
  const lutCacheRef = useRef<Map<string, CubeLutData>>(new Map());
  const uploadedLutPathRef = useRef<string | null>(null);
  const hasUploadedRef = useRef(false);
  const lastDebugRef = useRef("");
  const rafRef = useRef<number | null>(null);
  const histTimerRef = useRef<number | null>(null);
  const lastHistTimeRef = useRef(0);
  const targetUrlPathRef = useRef<string | null>(null);
  const initEdit = useEditStore.getState();
  const latestRenderRef = useRef({
    adjustments: activePath ? initEdit.byPath[activePath] ?? DEFAULT_ADJ : DEFAULT_ADJ,
    beforeAfterMode: initEdit.beforeAfterMode,
    splitPos: initEdit.splitPos,
    showHighlightClip: initEdit.showHighlightClip,
    showShadowClip: initEdit.showShadowClip,
    showCropMode: initEdit.showCropMode,
  });

  const [glReady, setGlReady] = useState(false);
  const [displayUrl, setDisplayUrl] = useState<string | null>(null);
  const [isHighRes, setIsHighRes] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [glError, setGlError] = useState<string | null>(null);
  const [debugInfo, setDebugInfo] = useState("init");

  // Zoom & Pan
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragPanRef = useRef<{ startX: number; startY: number; panX: number; panY: number } | null>(null);
  const draggingSplitRef = useRef(false);
  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [activePath]);

  const renderNow = useCallback((interactive = false, withHistogram = false) => {
    const pipe = pipelineRef.current;
    const canvas = canvasRef.current;
    if (!pipe || !canvas || !hasUploadedRef.current) return;

    try {
      const s = latestRenderRef.current;
      // Lazy-load and cache 3D LUT (.cube) texture when adj.lutPath changes
      const wantedLut = s.adjustments.lutPath ?? null;
      if (wantedLut !== uploadedLutPathRef.current) {
        uploadedLutPathRef.current = wantedLut;
        if (!wantedLut) {
          pipe.clearLut3d();
        } else {
          const cached = lutCacheRef.current.get(wantedLut);
          if (cached) {
            pipe.uploadLut3d(cached.size, cached.rgba);
          } else {
            loadCubeLut(wantedLut)
              .then((lut) => {
                lutCacheRef.current.set(wantedLut, lut);
                if (pipelineRef.current && uploadedLutPathRef.current === wantedLut) {
                  pipelineRef.current.uploadLut3d(lut.size, lut.rgba);
                  renderNow(false, true);
                }
              })
              .catch(() => {});
          }
        }
      }
      const compareMode =
        s.beforeAfterMode === "hold" ? 1 : s.beforeAfterMode === "split" ? 2 : 0;

      pipe.render(s.adjustments, {
        compareMode,
        splitPos: s.splitPos,
        showHighlightClip: s.showHighlightClip,
        showShadowClip: s.showShadowClip,
        interactive,
        ignoreCrop: s.showCropMode,
      });

      const dim = pipe.getDimensions();
      const info = `GL ${dim.width}×${dim.height}`;
      if (info !== lastDebugRef.current) {
        lastDebugRef.current = info;
        setDebugInfo(info);
      }

      if (withHistogram) {
        if (histTimerRef.current !== null) {
          window.clearTimeout(histTimerRef.current);
          histTimerRef.current = null;
        }
        lastHistTimeRef.current = performance.now();
        setHistogram(pipe.computeHistogram(s.adjustments));
      } else {
        // Real-time live Histogram (~32ms = 30+ fps during continuous drag) + guaranteed final settle!
        const now = performance.now();
        if (now - lastHistTimeRef.current >= 32) {
          lastHistTimeRef.current = now;
          setHistogram(pipe.computeHistogram(s.adjustments));
        }
        if (histTimerRef.current !== null) {
          window.clearTimeout(histTimerRef.current);
        }
        histTimerRef.current = window.setTimeout(() => {
          histTimerRef.current = null;
          if (hasUploadedRef.current && pipelineRef.current) {
            lastHistTimeRef.current = performance.now();
            setHistogram(pipelineRef.current.computeHistogram(latestRenderRef.current.adjustments));
          }
        }, 70);
      }
    } catch (err) {
      setGlError(err instanceof Error ? err.message : String(err));
      lastDebugRef.current = "";
      setDebugInfo("render-err");
    }
  }, [setHistogram]);

  useEffect(() => {
    activeSnapshotFn = () => {
      const pipe = pipelineRef.current;
      const canvas = canvasRef.current;
      if (!pipe || !canvas || !hasUploadedRef.current) return null;
      try {
        const s = latestRenderRef.current;
        pipe.render(s.adjustments, {
          compareMode: 0,
          splitPos: 0.5,
          showHighlightClip: false,
          showShadowClip: false,
          interactive: false,
          ignoreCrop: false,
        });
        const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
        renderNow(false, false);
        return dataUrl;
      } catch {
        return null;
      }
    };
    return () => {
      activeSnapshotFn = null;
    };
  }, [renderNow]);

  const pendingInteractiveRef = useRef(false);

  const scheduleRender = useCallback((interactive = true) => {
    pendingInteractiveRef.current = interactive;
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      const isInteractive = pendingInteractiveRef.current;
      // Single-click edits (preset apply, arrow nudge, undo/redo) render ONCE with histogram immediately!
      // Active slider drags render smoothly without GPU->CPU readback stall until drag pauses.
      renderNow(isInteractive, !isInteractive);
    });
  }, [renderNow]);

  // Measure viewport available inner box so stage CSS pixel size stays sub-pixel locked
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const updateSize = () => {
      const w = Math.max(120, el.clientWidth - 28);
      const h = Math.max(120, el.clientHeight - 28);
      setViewportBounds((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Initialize WebGL2 pipeline ONCE on mount
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const pipe = new WebGLPipeline(canvas);
      pipelineRef.current = pipe;
      setGlReady(true);
      setGlError(null);
      setDebugInfo("gl-ok");
      return () => {
        pipe.dispose();
        pipelineRef.current = null;
        hasUploadedRef.current = false;
        setGlReady(false);
      };
    } catch (err) {
      setGlReady(false);
      const msg = err instanceof Error ? err.message : String(err);
      setGlError(msg);
      setDebugInfo("gl-init-err");
    }
  }, []);

  // Load proxy URL (instant 0ms cache swap + neighbor prefetch + radial thumb scan)
  useEffect(() => {
    if (!activePath || activeIndex < 0) {
      setDisplayUrl(null);
      setIsHighRes(false);
      setLoading(false);
      setError(null);
      hasUploadedRef.current = false;
      setHistogram(null);
      return;
    }

    const cachedProxy = proxyCache.get(activePath);
    if (cachedProxy) {
      targetUrlPathRef.current = activePath;
      setDisplayUrl(cachedProxy);
      setIsHighRes(true);
      setLoading(false);
      setError(null);
      prefetchNeighbors(photoPaths, activeIndex);
      return;
    }

    const cachedThumb = thumbCache.get(activePath);
    if (cachedThumb) {
      targetUrlPathRef.current = activePath;
      setDisplayUrl(cachedThumb);
      setIsHighRes(false);
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    lastDebugRef.current = "";
    setDebugInfo("loading-proxy");

    getProxy(activePath)
      .then((url) => {
        if (cancelled) return;
        targetUrlPathRef.current = activePath;
        setDisplayUrl(url);
        setIsHighRes(true);
        setLoading(false);
        prefetchNeighbors(photoPaths, activeIndex);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : String(err));
        setLoading(false);
        lastDebugRef.current = "";
        setDebugInfo("proxy-err");
      });

    return () => {
      cancelled = true;
    };
  }, [activePath, activeIndex, photoPaths, setHistogram]);

  // Decode via HTMLImageElement directly (reliable with blob: URLs in WebKit2GTK) and upload to GPU
  useEffect(() => {
    if (!glReady || !displayUrl || !pipelineRef.current) return;
    let cancelled = false;
    const expectedPath = targetUrlPathRef.current ?? usePhotoStore.getState().activePath;
    lastDebugRef.current = "";
    setDebugInfo("decoding-img");

    const img = new Image();
    img.onload = () => {
      if (cancelled || !pipelineRef.current) return;
      const livePath = usePhotoStore.getState().activePath;
      if (expectedPath && livePath && expectedPath !== livePath) return;
      try {
        pipelineRef.current.uploadSource(img);
        hasUploadedRef.current = true;
        const dims = pipelineRef.current.getDimensions();
        const naturalAspect = dims.width / Math.max(1, dims.height);
        setImageAspect(naturalAspect);
        const st = useEditStore.getState();
        st.setActiveImageAspect(naturalAspect);
        latestRenderRef.current = {
          adjustments: livePath ? st.byPath[livePath] ?? DEFAULT_ADJ : DEFAULT_ADJ,
          beforeAfterMode: st.beforeAfterMode,
          splitPos: st.splitPos,
          showHighlightClip: st.showHighlightClip,
          showShadowClip: st.showShadowClip,
          showCropMode: st.showCropMode,
        };
        setGlError(null);
        renderNow(false, true);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setGlError(msg);
        lastDebugRef.current = "";
        setDebugInfo("upload-err");
      }
    };
    img.onerror = () => {
      if (cancelled) return;
      setGlError("Không giải mã được ảnh preview (img.onerror)");
      lastDebugRef.current = "";
      setDebugInfo("img-err");
    };
    img.src = displayUrl;

    return () => {
      cancelled = true;
    };
  }, [glReady, displayUrl, renderNow]);

  // Bypass React wait: subscribe directly to store changes for instant GPU frames
  useEffect(() => {
    const unsub = useEditStore.subscribe((state, prevState) => {
      const path = usePhotoStore.getState().activePath;
      const nextAdj = path ? state.byPath[path] ?? DEFAULT_ADJ : DEFAULT_ADJ;
      const prevAdj = path ? prevState.byPath[path] ?? DEFAULT_ADJ : DEFAULT_ADJ;
      const viewChanged =
        state.beforeAfterMode !== prevState.beforeAfterMode ||
        state.splitPos !== prevState.splitPos ||
        state.showHighlightClip !== prevState.showHighlightClip ||
        state.showShadowClip !== prevState.showShadowClip ||
        state.showCropMode !== prevState.showCropMode;

      // Ignore unrelated store mutations (beginDrag/endDrag history snapshots, clipboard, cropAspect, other photos)
      if (nextAdj === prevAdj && !viewChanged) {
        return;
      }

      // While inside Crop Mode (`ignoreCrop: true`), changing the crop box or clicking 1:1 / 4:5 / 3:2 / 16:9
      // does NOT alter any WebGL pixel — update ref only and skip WebGL render + GPU readback completely!
      if (
        state.showCropMode &&
        prevState.showCropMode &&
        !viewChanged &&
        isOnlyCropBoxChanged(prevAdj, nextAdj)
      ) {
        latestRenderRef.current.adjustments = nextAdj;
        return;
      }

      latestRenderRef.current = {
        adjustments: nextAdj,
        beforeAfterMode: state.beforeAfterMode,
        splitPos: state.splitPos,
        showHighlightClip: state.showHighlightClip,
        showShadowClip: state.showShadowClip,
        showCropMode: state.showCropMode,
      };

      const isDraggingSlider = state.dragSnapshot !== null;
      scheduleRender(isDraggingSlider);
    });
    return unsub;
  }, [scheduleRender]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (histTimerRef.current !== null) clearTimeout(histTimerRef.current);
    };
  }, []);

  const handleWheel = (e: React.WheelEvent) => {
    if (!activePhoto) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    setZoom((prev) => {
      const next = Math.max(1, Math.min(8, prev * factor));
      if (next <= 1.01) setPan({ x: 0, y: 0 });
      return next;
    });
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (zoom <= 1) return;
    dragPanRef.current = { startX: e.clientX, startY: e.clientY, panX: pan.x, panY: pan.y };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (draggingSplitRef.current && stageRef.current) {
      const rect = stageRef.current.getBoundingClientRect();
      if (rect.width > 0) {
        setSplitPos((e.clientX - rect.left) / rect.width);
      }
      return;
    }
    const drag = dragPanRef.current;
    if (!drag) return;
    setPan({
      x: drag.panX + (e.clientX - drag.startX),
      y: drag.panY + (e.clientY - drag.startY),
    });
  };

  const handlePointerUp = () => {
    dragPanRef.current = null;
    draggingSplitRef.current = false;
  };

  const swapped90 = Math.abs(Math.round(currentRotateDeg) % 180) === 90;
  const orientedImageAspect = swapped90
    ? 1 / Math.max(0.01, imageAspect)
    : Math.max(0.01, imageAspect);
  const cropW = showCropMode ? 1 : Math.max(0.05, currentCrop.right - currentCrop.left);
  const cropH = showCropMode ? 1 : Math.max(0.05, currentCrop.bottom - currentCrop.top);
  const effectiveStageAspect = orientedImageAspect * (cropW / cropH);

  let stageW = viewportBounds.w;
  let stageH = stageW / Math.max(0.05, effectiveStageAspect);
  if (stageH > viewportBounds.h) {
    stageH = viewportBounds.h;
    stageW = stageH * Math.max(0.05, effectiveStageAspect);
  }
  stageW = Math.max(64, Math.round(stageW));
  stageH = Math.max(64, Math.round(stageH));

  return (
    <main
      ref={viewportRef}
      className="viewport"
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onDoubleClick={() => {
        setZoom(1);
        setPan({ x: 0, y: 0 });
      }}
    >
      {!activePhoto && (
        <div className="viewport-empty">
          Bấm <strong>Mở thư mục ảnh</strong> để nạp ảnh JPG / PNG / WebP / TIFF / RAW
        </div>
      )}

      {activePhoto && loading && (
        <div className="viewport-badge">
          {isHighRes ? "Đang cập nhật..." : "Đang nạp preview HD..."}
        </div>
      )}
      {activePhoto && (error || glError) && (
        <div className="viewport-error">{error || glError}</div>
      )}

      <div
        ref={stageRef}
        className="viewport-stage"
        style={{
          display: activePhoto ? "flex" : "none",
          width: `${stageW}px`,
          height: `${stageH}px`,
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          cursor: zoom > 1 ? "grab" : "default",
        }}
      >
        <canvas ref={canvasRef} className="viewport-canvas" />

        {activePhoto && showCropMode && (
          <CropOverlay
            path={activePhoto.path}
            crop={currentCrop}
            imageAspect={orientedImageAspect}
          />
        )}

        {activePhoto && !showCropMode && beforeAfterMode === "split" && (
          <div
            className="split-divider"
            style={{ left: `${splitPos * 100}%` }}
            onPointerDown={(e) => {
              e.stopPropagation();
              draggingSplitRef.current = true;
            }}
          >
            <span className="split-handle">↔</span>
          </div>
        )}
      </div>

      {activePhoto && beforeAfterMode === "hold" && (
        <div className="viewport-compare-pill">TRƯỚC (GỐC)</div>
      )}
      {activePhoto && beforeAfterMode === "split" && (
        <>
          <div className="viewport-compare-pill is-left">Trước</div>
          <div className="viewport-compare-pill is-right">Sau</div>
        </>
      )}

      {activePhoto && (
        <div className="viewport-meta">
          <span>
            {activeIndex + 1}/{photos.length}
          </span>
          <span>•</span>
          <span>{activePhoto.fileName}</span>
          {activePhoto.isRaw && <span className="raw-pill">RAW</span>}
          {zoom > 1.02 && <span>• {Math.round(zoom * 100)}%</span>}
          <span>• {debugInfo}</span>
        </div>
      )}
    </main>
  );
}

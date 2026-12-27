import { useEffect, useRef, useState } from "react";
import { clamp } from "../../lib/colorMath";
import { useEditStore } from "../../state/editStore";
import { useHistogramStore } from "../../state/histogramStore";
import { usePhotoStore } from "../../state/photoStore";
import { createDefaultAdjustments, type AdjustmentState } from "../../types/adjustments";

const DEFAULT_ADJ = createDefaultAdjustments();

type ZoneKey = "blacks" | "shadows" | "exposure" | "highlights" | "whites";

const ZONES: Array<{
  key: ZoneKey;
  label: string;
  min: number;
  max: number;
  sensitivity: number;
  format: (v: number) => string;
}> = [
  {
    key: "blacks",
    label: "Blacks",
    min: -100,
    max: 100,
    sensitivity: 0.9,
    format: (v) => `${v > 0 ? "+" : ""}${Math.round(v)}`,
  },
  {
    key: "shadows",
    label: "Shadows",
    min: -100,
    max: 100,
    sensitivity: 0.9,
    format: (v) => `${v > 0 ? "+" : ""}${Math.round(v)}`,
  },
  {
    key: "exposure",
    label: "Exposure",
    min: -5,
    max: 5,
    sensitivity: 0.025,
    format: (v) => `${v > 0 ? "+" : ""}${v.toFixed(2)} EV`,
  },
  {
    key: "highlights",
    label: "Highlights",
    min: -100,
    max: 100,
    sensitivity: 0.9,
    format: (v) => `${v > 0 ? "+" : ""}${Math.round(v)}`,
  },
  {
    key: "whites",
    label: "Whites",
    min: -100,
    max: 100,
    sensitivity: 0.9,
    format: (v) => `${v > 0 ? "+" : ""}${Math.round(v)}`,
  },
];

function getZoneVal(adj: AdjustmentState, key: ZoneKey): number {
  return adj[key];
}

export function HistogramPanel() {
  const data = useHistogramStore((s) => s.data);
  const activePath = usePhotoStore((s) => s.activePath);
  const adj = useEditStore((s) => (activePath ? s.byPath[activePath] ?? DEFAULT_ADJ : DEFAULT_ADJ));
  const showShadowClip = useEditStore((s) => s.showShadowClip);
  const showHighlightClip = useEditStore((s) => s.showHighlightClip);
  const toggleShadowClip = useEditStore((s) => s.toggleShadowClip);
  const toggleHighlightClip = useEditStore((s) => s.toggleHighlightClip);
  const updateAdjustments = useEditStore((s) => s.updateAdjustments);
  const beginDrag = useEditStore((s) => s.beginDrag);
  const endDrag = useEditStore((s) => s.endDrag);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hoverZone, setHoverZone] = useState<number | null>(null);
  const dragStateRef = useRef<{
    zoneIdx: number;
    startX: number;
    startVal: number;
  } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Highlight hovered/active Lightroom tonal zone
    if (hoverZone !== null && hoverZone >= 0 && hoverZone < 5) {
      const zx0 = Math.round((w * hoverZone) / 5);
      const zx1 = Math.round((w * (hoverZone + 1)) / 5);
      ctx.fillStyle = "rgba(255, 255, 255, 0.055)";
      ctx.fillRect(zx0, 0, zx1 - zx0, h);
    }

    // 5 equal tonal zones (Blacks · Shadows · Exposure · Highlights · Whites) -> 4 dashed lines
    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    for (let i = 1; i < 5; i++) {
      const x = Math.round((w * i) / 5) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    ctx.restore();

    if (!data) return;

    const padTop = 7;
    const usableH = h - padTop;
    const yAt = (val: number) => {
      const ratio = Math.min(1, Math.max(0, val / data.scaleMax));
      // Perceptual power curve (0.78) keeps subtle shadows/highlights visible like Lightroom Classic
      const curved = Math.pow(ratio, 0.78);
      return h - curved * usableH;
    };

    const drawChannelFill = (bins: Float32Array, fill: string) => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let i = 0; i < 256; i++) {
        const x = (i / 255) * w;
        ctx.lineTo(x, yAt(bins[i]));
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    };

    // Additive screen blend: R+G = Yellow, G+B = Cyan, R+B = Magenta, R+G+B = Neutral Gray/White
    ctx.globalCompositeOperation = "screen";
    drawChannelFill(data.r, "rgba(239, 68, 68, 0.62)");
    drawChannelFill(data.g, "rgba(34, 197, 94, 0.62)");
    drawChannelFill(data.b, "rgba(59, 130, 246, 0.65)");
    ctx.globalCompositeOperation = "source-over";

    // Crisp Rec.709 Luminance contour line on top so overall exposure balance is crystal clear
    ctx.save();
    ctx.strokeStyle = "rgba(245, 247, 250, 0.72)";
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    for (let i = 0; i < 256; i++) {
      const x = (i / 255) * w;
      const y = yAt(data.luma[i]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }, [data, hoverZone]);

  const zoneFromEvent = (e: React.PointerEvent<HTMLCanvasElement>): number => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return 2;
    const rel = clamp((e.clientX - rect.left) / rect.width, 0, 0.9999);
    return Math.floor(rel * 5);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragStateRef.current;
    if (drag && activePath) {
      const zone = ZONES[drag.zoneIdx];
      const deltaPx = e.clientX - drag.startX;
      const rawNext = drag.startVal + deltaPx * zone.sensitivity;
      const nextVal =
        zone.key === "exposure"
          ? Math.round(clamp(rawNext, zone.min, zone.max) * 100) / 100
          : Math.round(clamp(rawNext, zone.min, zone.max));
      updateAdjustments(activePath, (prev) => {
        prev[zone.key] = nextVal;
        return prev;
      });
      return;
    }
    setHoverZone(zoneFromEvent(e));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activePath || e.button !== 0) return;
    const zIdx = zoneFromEvent(e);
    const zone = ZONES[zIdx];
    beginDrag(activePath);
    dragStateRef.current = {
      zoneIdx: zIdx,
      startX: e.clientX,
      startVal: getZoneVal(adj, zone.key),
    };
    setHoverZone(zIdx);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerUp = () => {
    if (!dragStateRef.current) return;
    dragStateRef.current = null;
    if (activePath) endDrag(activePath);
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!activePath) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const zIdx = Math.floor(clamp((e.clientX - rect.left) / rect.width, 0, 0.9999) * 5);
    const zone = ZONES[zIdx];
    updateAdjustments(
      activePath,
      (prev) => {
        prev[zone.key] = 0;
        return prev;
      },
      true
    );
  };

  const hasShadowWarn = (data?.shadowClipPct ?? 0) >= 0.15;
  const hasHighlightWarn = (data?.highlightClipPct ?? 0) >= 0.15;
  const activeZone = hoverZone !== null ? ZONES[hoverZone] : null;

  return (
    <div className="histogram-box">
      <button
        type="button"
        className={`clip-btn is-left ${
          showShadowClip ? "is-active-shadow" : hasShadowWarn ? "is-warn-shadow" : ""
        }`}
        title={`Cảnh báo bết tối (J) — Đang bết: ${(data?.shadowClipPct ?? 0).toFixed(1)}%`}
        onClick={toggleShadowClip}
      >
        ▲
      </button>
      <canvas
        ref={canvasRef}
        width={288}
        height={118}
        className={`histogram-canvas ${activePath ? "is-interactive" : ""}`}
        title={
          activePath
            ? "Kéo ngang trực tiếp trên 5 vùng (Blacks · Shadows · Exposure · Highlights · Whites) để chỉnh sáng, nhấp đúp để Reset vùng đó"
            : undefined
        }
        onPointerMove={handlePointerMove}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => {
          if (!dragStateRef.current) setHoverZone(null);
        }}
        onDoubleClick={handleDoubleClick}
      />
      <button
        type="button"
        className={`clip-btn is-right ${
          showHighlightClip ? "is-active-highlight" : hasHighlightWarn ? "is-warn-highlight" : ""
        }`}
        title={`Cảnh báo cháy sáng (J) — Đang cháy: ${(data?.highlightClipPct ?? 0).toFixed(1)}%`}
        onClick={toggleHighlightClip}
      >
        ▲
      </button>

      <div className="histogram-meta">
        {activeZone && activePath ? (
          <span className="hist-zone-readout">
            Kéo chỉnh <strong>{activeZone.label}</strong>:{" "}
            <em>{activeZone.format(getZoneVal(adj, activeZone.key))}</em>
          </span>
        ) : data ? (
          <>
            <span title="Độ sáng trung bình toàn ảnh (chuẩn cân bằng thường 42%–62%)">
              TB sáng: <strong>{data.meanLumaPct}%</strong>
            </span>
            <span className={hasShadowWarn ? "is-warn-sh" : ""}>
              Bết tối: <strong>{data.shadowClipPct.toFixed(1)}%</strong>
            </span>
            <span className={hasHighlightWarn ? "is-warn-hi" : ""}>
              Cháy sáng: <strong>{data.highlightClipPct.toFixed(1)}%</strong>
            </span>
          </>
        ) : (
          <span className="hist-zone-muted">Blacks · Shadows · Exposure · Highlights · Whites</span>
        )}
      </div>
    </div>
  );
}

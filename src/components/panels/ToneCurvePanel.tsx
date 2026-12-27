import { useRef, useState } from "react";
import { buildCurveLut256, clamp } from "../../lib/colorMath";
import { useEditStore } from "../../state/editStore";
import type { AdjustmentState, CurvePoint } from "../../types/adjustments";
import { Section } from "./Section";
import { SliderRow } from "./SliderRow";

type ChannelKey = "rgb" | "red" | "green" | "blue";

const CHANNELS: Array<{ key: ChannelKey; label: string; color: string }> = [
  { key: "rgb", label: "RGB", color: "#e5e7eb" },
  { key: "red", label: "R", color: "#ef4444" },
  { key: "green", label: "G", color: "#22c55e" },
  { key: "blue", label: "B", color: "#3b82f6" },
];

export function ToneCurvePanel({ path, adj }: { path: string; adj: AdjustmentState }) {
  const update = useEditStore((s) => s.updateAdjustments);
  const beginDrag = useEditStore((s) => s.beginDrag);
  const endDrag = useEditStore((s) => s.endDrag);
  const resetSection = useEditStore((s) => s.resetSection);

  const [channel, setChannel] = useState<ChannelKey>("rgb");
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragIdxRef = useRef<number | null>(null);

  const points = adj.curve[channel];
  const lut = buildCurveLut256(points);
  const strokeColor = CHANNELS.find((c) => c.key === channel)?.color ?? "#e5e7eb";

  const size = 220;
  const toSvgX = (x: number) => (x / 255) * size;
  const toSvgY = (y: number) => size - (y / 255) * size;

  const pathD = Array.from({ length: 65 }, (_, i) => {
    const idx = Math.min(255, i * 4);
    const cmd = i === 0 ? "M" : "L";
    return `${cmd}${toSvgX(idx).toFixed(1)},${toSvgY(lut[idx]).toFixed(1)}`;
  }).join(" ");

  const getPointerCoord = (e: React.PointerEvent): CurvePoint => {
    const rect = svgRef.current!.getBoundingClientRect();
    const x = clamp(((e.clientX - rect.left) / rect.width) * 255, 0, 255);
    const y = clamp((1 - (e.clientY - rect.top) / rect.height) * 255, 0, 255);
    return [Math.round(x), Math.round(y)];
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const [x, y] = getPointerCoord(e);
    const hitIdx = points.findIndex(
      ([px, py]) => Math.hypot(px - x, py - y) < 18
    );

    beginDrag(path);
    if (hitIdx >= 0) {
      dragIdxRef.current = hitIdx;
    } else {
      const next = [...points, [x, y] as CurvePoint].sort((a, b) => a[0] - b[0]);
      const inserted = next.findIndex(([px, py]) => px === x && py === y);
      dragIdxRef.current = inserted;
      update(path, (p) => {
        p.curve[channel] = next;
        return p;
      });
    }
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dragIdxRef.current === null) return;
    const [x, y] = getPointerCoord(e);
    const idx = dragIdxRef.current;
    update(path, (p) => {
      const arr = [...p.curve[channel]];
      if (!arr[idx]) return p;
      // Keep endpoints horizontally pinned to avoid collapsing curve range
      const minX = idx === 0 ? 0 : (arr[idx - 1]?.[0] ?? 0) + 4;
      const maxX = idx === arr.length - 1 ? 255 : (arr[idx + 1]?.[0] ?? 255) - 4;
      arr[idx] = [clamp(x, minX, maxX), y];
      p.curve[channel] = arr;
      return p;
    });
  };

  const handleSvgPointerUp = () => {
    if (dragIdxRef.current !== null) {
      dragIdxRef.current = null;
      endDrag(path);
    }
  };

  const removePoint = (idx: number) => {
    if (idx === 0 || idx === points.length - 1 || points.length <= 2) return;
    update(
      path,
      (p) => {
        p.curve[channel] = p.curve[channel].filter((_, i) => i !== idx);
        return p;
      },
      true
    );
  };

  const drag = {
    onBeginDrag: () => beginDrag(path),
    onEndDrag: () => endDrag(path),
  };

  return (
    <Section title="Tone Curve" onReset={() => resetSection(path, "curve")}>
      <div className="segmented-tabs">
        {CHANNELS.map((c) => (
          <button
            key={c.key}
            type="button"
            className={`seg-btn ${channel === c.key ? "is-active" : ""}`}
            style={channel === c.key ? { color: c.color } : undefined}
            onClick={() => setChannel(c.key)}
          >
            {c.label}
          </button>
        ))}
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${size} ${size}`}
        className="curve-svg"
        onPointerDown={handleSvgPointerDown}
        onPointerMove={handleSvgPointerMove}
        onPointerUp={handleSvgPointerUp}
        onPointerCancel={handleSvgPointerUp}
      >
        {[0.25, 0.5, 0.75].map((f) => (
          <g key={f}>
            <line x1={f * size} y1={0} x2={f * size} y2={size} stroke="#333" strokeWidth={1} />
            <line x1={0} y1={f * size} x2={size} y2={f * size} stroke="#333" strokeWidth={1} />
          </g>
        ))}
        <line x1={0} y1={size} x2={size} y2={0} stroke="#444" strokeDasharray="4 4" strokeWidth={1} />
        <path d={pathD} fill="none" stroke={strokeColor} strokeWidth={2} />
        {points.map(([px, py], i) => (
          <circle
            key={`${i}-${px}`}
            cx={toSvgX(px)}
            cy={toSvgY(py)}
            r={5}
            fill="#181818"
            stroke={strokeColor}
            strokeWidth={2}
            onDoubleClick={(e) => {
              e.stopPropagation();
              removePoint(i);
            }}
          />
        ))}
      </svg>
      <p className="panel-hint">Click để thêm điểm • Nhấp đúp điểm để xóa</p>

      <SliderRow
        label="Highlights"
        value={adj.curve.parametricHighlights}
        min={-100}
        max={100}
        {...drag}
        onChange={(v) => update(path, (p) => { p.curve.parametricHighlights = v; return p; })}
      />
      <SliderRow
        label="Lights"
        value={adj.curve.parametricLights}
        min={-100}
        max={100}
        {...drag}
        onChange={(v) => update(path, (p) => { p.curve.parametricLights = v; return p; })}
      />
      <SliderRow
        label="Darks"
        value={adj.curve.parametricDarks}
        min={-100}
        max={100}
        {...drag}
        onChange={(v) => update(path, (p) => { p.curve.parametricDarks = v; return p; })}
      />
      <SliderRow
        label="Shadows"
        value={adj.curve.parametricShadows}
        min={-100}
        max={100}
        {...drag}
        onChange={(v) => update(path, (p) => { p.curve.parametricShadows = v; return p; })}
      />
    </Section>
  );
}

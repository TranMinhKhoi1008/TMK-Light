import { useRef } from "react";
import { clamp } from "../../lib/colorMath";
import { useEditStore } from "../../state/editStore";
import type { AdjustmentState, ColorWheel } from "../../types/adjustments";
import { Section } from "./Section";
import { SliderRow } from "./SliderRow";

type WheelKey = "shadows" | "midtones" | "highlights" | "global";

function WheelControl({
  label,
  wheel,
  onBeginDrag,
  onEndDrag,
  onChange,
}: {
  label: string;
  wheel: ColorWheel;
  onBeginDrag: () => void;
  onEndDrag: () => void;
  onChange: (next: ColorWheel) => void;
}) {
  const ringRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const updateFromPointer = (e: React.PointerEvent) => {
    const rect = ringRef.current!.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const radius = rect.width / 2 - 4;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    const dist = Math.min(radius, Math.hypot(dx, dy));
    const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
    const hue = (angleDeg + 360) % 360;
    const sat = clamp((dist / radius) * 100, 0, 100);
    onChange({ ...wheel, hue: Math.round(hue), sat: Math.round(sat) });
  };

  const rad = (wheel.hue * Math.PI) / 180;
  const rPct = (wheel.sat / 100) * 44; // keep dot inside border
  const dotX = 50 + Math.cos(rad) * rPct;
  const dotY = 50 + Math.sin(rad) * rPct;

  return (
    <div className="wheel-card">
      <div className="wheel-label">
        <span>{label}</span>
        <span className="wheel-meta">
          {wheel.hue}° · {wheel.sat}%
        </span>
      </div>
      <div
        ref={ringRef}
        className="color-wheel"
        onPointerDown={(e) => {
          draggingRef.current = true;
          onBeginDrag();
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromPointer(e);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          updateFromPointer(e);
        }}
        onPointerUp={() => {
          if (!draggingRef.current) return;
          draggingRef.current = false;
          onEndDrag();
        }}
        onDoubleClick={() => {
          onBeginDrag();
          onChange({ hue: 0, sat: 0, lum: 0 });
          onEndDrag();
        }}
        title="Kéo để pha màu • Nhấp đúp để đặt lại"
      >
        <span
          className="color-wheel-dot"
          style={{
            left: `${dotX}%`,
            top: `${dotY}%`,
            backgroundColor: `hsl(${wheel.hue}deg, ${wheel.sat}%, 55%)`,
          }}
        />
      </div>
      <SliderRow
        label="Lum"
        value={wheel.lum}
        min={-100}
        max={100}
        onBeginDrag={onBeginDrag}
        onEndDrag={onEndDrag}
        onChange={(lum) => onChange({ ...wheel, lum })}
      />
    </div>
  );
}

export function ColorGradingPanel({ path, adj }: { path: string; adj: AdjustmentState }) {
  const update = useEditStore((s) => s.updateAdjustments);
  const beginDrag = useEditStore((s) => s.beginDrag);
  const endDrag = useEditStore((s) => s.endDrag);
  const resetSection = useEditStore((s) => s.resetSection);

  const setWheel = (key: WheelKey, next: ColorWheel) => {
    update(path, (p) => {
      p.grading[key] = next;
      return p;
    });
  };

  return (
    <Section title="Color Grading (4 vòng màu)" onReset={() => resetSection(path, "grading")}>
      <div className="wheel-grid">
        <WheelControl
          label="Shadows"
          wheel={adj.grading.shadows}
          onBeginDrag={() => beginDrag(path)}
          onEndDrag={() => endDrag(path)}
          onChange={(w) => setWheel("shadows", w)}
        />
        <WheelControl
          label="Midtones"
          wheel={adj.grading.midtones}
          onBeginDrag={() => beginDrag(path)}
          onEndDrag={() => endDrag(path)}
          onChange={(w) => setWheel("midtones", w)}
        />
        <WheelControl
          label="Highlights"
          wheel={adj.grading.highlights}
          onBeginDrag={() => beginDrag(path)}
          onEndDrag={() => endDrag(path)}
          onChange={(w) => setWheel("highlights", w)}
        />
        <WheelControl
          label="Global"
          wheel={adj.grading.global}
          onBeginDrag={() => beginDrag(path)}
          onEndDrag={() => endDrag(path)}
          onChange={(w) => setWheel("global", w)}
        />
      </div>
      <div className="panel-divider" />
      <SliderRow
        label="Blending"
        value={adj.grading.blending}
        min={0}
        max={100}
        defaultValue={50}
        formatValue={(v) => `${Math.round(v)}`}
        onBeginDrag={() => beginDrag(path)}
        onEndDrag={() => endDrag(path)}
        onChange={(v) => update(path, (p) => { p.grading.blending = v; return p; })}
      />
      <SliderRow
        label="Balance"
        value={adj.grading.balance}
        min={-100}
        max={100}
        onBeginDrag={() => beginDrag(path)}
        onEndDrag={() => endDrag(path)}
        onChange={(v) => update(path, (p) => { p.grading.balance = v; return p; })}
      />
    </Section>
  );
}

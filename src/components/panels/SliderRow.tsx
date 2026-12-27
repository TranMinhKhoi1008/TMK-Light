import { useRef, type CSSProperties } from "react";
import { clamp } from "../../lib/colorMath";
import { setActiveSlider } from "../../lib/sliderFocus";

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue?: number;
  trackGradient?: string;
  formatValue?: (v: number) => string;
  onBeginDrag?: () => void;
  onEndDrag?: () => void;
  onChange: (value: number) => void;
}

export function SliderRow({
  label,
  value,
  min,
  max,
  step = 1,
  defaultValue = 0,
  trackGradient,
  formatValue,
  onBeginDrag,
  onEndDrag,
  onChange,
}: SliderRowProps) {
  // Always keep latest value & callbacks in refs so repeated/held ArrowUp/ArrowDown
  // never suffers from stale closures (unlimited smooth stepping!)
  const valueRef = useRef(value);
  valueRef.current = value;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onBeginRef = useRef(onBeginDrag);
  onBeginRef.current = onBeginDrag;
  const onEndRef = useRef(onEndDrag);
  onEndRef.current = onEndDrag;

  const display = formatValue
    ? formatValue(value)
    : step < 1
    ? (value > 0 ? "+" : "") + value.toFixed(2)
    : value > 0
    ? `+${Math.round(value)}`
    : `${Math.round(value)}`;

  const trackStyle: CSSProperties | undefined = trackGradient
    ? { background: trackGradient }
    : undefined;

  const registerSlider = () => {
    setActiveSlider({
      label,
      nudge: (direction, coarse) => {
        const current = valueRef.current;
        const baseDelta = Math.max(step, (max - min) / 100);
        const delta = baseDelta * (coarse ? 2 : 1) * direction;
        const raw = clamp(current + delta, min, max);
        const snapped = Math.round(raw / step) * step;
        const finalVal = clamp(Number(snapped.toFixed(4)), min, max);
        if (finalVal !== current) {
          // Update ref synchronously so rapid key repeat keeps advancing cleanly
          valueRef.current = finalVal;
          onBeginRef.current?.();
          onChangeRef.current(finalVal);
          onEndRef.current?.();
        }
      },
    });
  };

  return (
    <div
      className="slider-row"
      onPointerEnter={registerSlider}
      onFocus={registerSlider}
    >
      <div className="slider-header">
        <span
          className="slider-label"
          title="Nhấp đúp để đặt lại • Rê chuột và ấn ↑ / ↓ để tăng giảm liên tục"
          onDoubleClick={() => {
            valueRef.current = defaultValue;
            onBeginDrag?.();
            onChange(defaultValue);
            onEndDrag?.();
          }}
        >
          {label}
        </span>
        <span className="slider-value">{display}</span>
      </div>
      <input
        type="range"
        className={`lr-slider ${trackGradient ? "has-gradient" : ""}`}
        style={trackStyle}
        min={min}
        max={max}
        step={step}
        value={value}
        onPointerDown={() => onBeginDrag?.()}
        onPointerUp={() => onEndDrag?.()}
        onPointerCancel={() => onEndDrag?.()}
        onChange={(e) => {
          const next = parseFloat(e.target.value);
          valueRef.current = next;
          onChange(next);
        }}
        onDoubleClick={() => {
          valueRef.current = defaultValue;
          onBeginDrag?.();
          onChange(defaultValue);
          onEndDrag?.();
        }}
      />
    </div>
  );
}

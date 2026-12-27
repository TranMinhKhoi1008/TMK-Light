import { useState } from "react";
import { useEditStore } from "../../state/editStore";
import { HSL_COLORS, type AdjustmentState } from "../../types/adjustments";
import { Section } from "./Section";
import { SliderRow } from "./SliderRow";

type HslMode = "hue" | "sat" | "lum";

export function HslPanel({ path, adj }: { path: string; adj: AdjustmentState }) {
  const update = useEditStore((s) => s.updateAdjustments);
  const beginDrag = useEditStore((s) => s.beginDrag);
  const endDrag = useEditStore((s) => s.endDrag);
  const resetSection = useEditStore((s) => s.resetSection);
  const [mode, setMode] = useState<HslMode>("hue");

  const drag = {
    onBeginDrag: () => beginDrag(path),
    onEndDrag: () => endDrag(path),
  };

  return (
    <Section title="HSL / Color Mixer" onReset={() => resetSection(path, "hsl")}>
      <div className="segmented-tabs">
        {(
          [
            { key: "hue", label: "Hue" },
            { key: "sat", label: "Saturation" },
            { key: "lum", label: "Luminance" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            className={`seg-btn ${mode === tab.key ? "is-active" : ""}`}
            onClick={() => setMode(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {HSL_COLORS.map(({ key, label, css }) => {
        const value = adj.hsl[key][mode];
        const trackGradient =
          mode === "sat"
            ? `linear-gradient(90deg, #525252, ${css})`
            : mode === "lum"
            ? `linear-gradient(90deg, #171717, ${css}, #fafafa)`
            : undefined;
        return (
          <SliderRow
            key={key}
            label={label}
            value={value}
            min={-100}
            max={100}
            trackGradient={trackGradient}
            {...drag}
            onChange={(v) =>
              update(path, (p) => {
                p.hsl[key][mode] = v;
                return p;
              })
            }
          />
        );
      })}
    </Section>
  );
}

import { Crop, FlipHorizontal2, FlipVertical2, RotateCcw, RotateCw } from "lucide-react";
import { useEditStore } from "../../state/editStore";
import type { AdjustmentState } from "../../types/adjustments";
import { Section } from "./Section";
import { SliderRow } from "./SliderRow";

const ASPECT_PRESETS: Array<{ label: string; ratio: number | null }> = [
  { label: "Tự do", ratio: null },
  { label: "1:1", ratio: 1 },
  { label: "4:5", ratio: 4 / 5 },
  { label: "3:2", ratio: 3 / 2 },
  { label: "4:3", ratio: 4 / 3 },
  { label: "16:9", ratio: 16 / 9 },
];

export function CropPanel({ path, adj }: { path: string; adj: AdjustmentState }) {
  const update = useEditStore((s) => s.updateAdjustments);
  const beginDrag = useEditStore((s) => s.beginDrag);
  const endDrag = useEditStore((s) => s.endDrag);
  const resetSection = useEditStore((s) => s.resetSection);
  const showCropMode = useEditStore((s) => s.showCropMode);
  const setShowCropMode = useEditStore((s) => s.setShowCropMode);
  const cropAspect = useEditStore((s) => s.cropAspect);
  const applyAspectCrop = useEditStore((s) => s.applyAspectCrop);

  const selectAspect = (ratio: number | null) => {
    applyAspectCrop(path, ratio);
  };

  return (
    <Section title="Crop & Transform" onReset={() => resetSection(path, "transform")}>
      <button
        type="button"
        className={`chip-btn ${showCropMode ? "is-active" : ""}`}
        style={{ width: "100%", padding: "7px 8px" }}
        onClick={() => setShowCropMode(!showCropMode)}
      >
        <Crop size={13} />
        <span>{showCropMode ? "Hoàn tất cắt (Enter)" : "Cắt khung trực quan (R)"}</span>
      </button>

      <div className="btn-row">
        <button
          type="button"
          className="chip-btn"
          title="Xoay trái 90°"
          onClick={() =>
            update(
              path,
              (p) => {
                p.transform.rotateDeg = (p.transform.rotateDeg + 270) % 360;
                return p;
              },
              true
            )
          }
        >
          <RotateCcw size={13} /> -90°
        </button>
        <button
          type="button"
          className="chip-btn"
          title="Xoay phải 90°"
          onClick={() =>
            update(
              path,
              (p) => {
                p.transform.rotateDeg = (p.transform.rotateDeg + 90) % 360;
                return p;
              },
              true
            )
          }
        >
          <RotateCw size={13} /> +90°
        </button>
        <button
          type="button"
          className={`chip-btn ${adj.transform.flipH ? "is-active" : ""}`}
          title="Lật ngang"
          onClick={() =>
            update(
              path,
              (p) => {
                p.transform.flipH = !p.transform.flipH;
                return p;
              },
              true
            )
          }
        >
          <FlipHorizontal2 size={13} />
        </button>
        <button
          type="button"
          className={`chip-btn ${adj.transform.flipV ? "is-active" : ""}`}
          title="Lật dọc"
          onClick={() =>
            update(
              path,
              (p) => {
                p.transform.flipV = !p.transform.flipV;
                return p;
              },
              true
            )
          }
        >
          <FlipVertical2 size={13} />
        </button>
      </div>

      <div className="aspect-grid">
        {ASPECT_PRESETS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            className={`chip-btn ${cropAspect === preset.ratio ? "is-active" : ""}`}
            onClick={() => selectAspect(preset.ratio)}
          >
            {preset.label}
          </button>
        ))}
      </div>

      <SliderRow
        label="Straighten"
        value={adj.transform.straightenDeg}
        min={-45}
        max={45}
        step={0.5}
        formatValue={(v) => `${v > 0 ? "+" : ""}${v.toFixed(1)}°`}
        onBeginDrag={() => beginDrag(path)}
        onEndDrag={() => endDrag(path)}
        onChange={(v) =>
          update(path, (p) => {
            p.transform.straightenDeg = v;
            return p;
          })
        }
      />
    </Section>
  );
}

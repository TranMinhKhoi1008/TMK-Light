import { useEditStore } from "../../state/editStore";
import type { AdjustmentState } from "../../types/adjustments";
import { Section } from "./Section";
import { SliderRow } from "./SliderRow";

export function BasicPanel({ path, adj }: { path: string; adj: AdjustmentState }) {
  const update = useEditStore((s) => s.updateAdjustments);
  const beginDrag = useEditStore((s) => s.beginDrag);
  const endDrag = useEditStore((s) => s.endDrag);
  const resetSection = useEditStore((s) => s.resetSection);

  const drag = {
    onBeginDrag: () => beginDrag(path),
    onEndDrag: () => endDrag(path),
  };

  return (
    <Section title="Basic (Cơ bản)" defaultOpen onReset={() => resetSection(path, "basic")}>
      <SliderRow
        label="Temp"
        value={adj.temp}
        min={-100}
        max={100}
        trackGradient="linear-gradient(90deg, #3b82f6, #e5e7eb, #f59e0b)"
        {...drag}
        onChange={(v) => update(path, (p) => ({ ...p, temp: v }))}
      />
      <SliderRow
        label="Tint"
        value={adj.tint}
        min={-150}
        max={150}
        trackGradient="linear-gradient(90deg, #22c55e, #e5e7eb, #ec4899)"
        {...drag}
        onChange={(v) => update(path, (p) => ({ ...p, tint: v }))}
      />
      <div className="panel-divider" />
      <SliderRow
        label="Exposure"
        value={adj.exposure}
        min={-5}
        max={5}
        step={0.05}
        {...drag}
        onChange={(v) => update(path, (p) => ({ ...p, exposure: v }))}
      />
      <SliderRow
        label="Contrast"
        value={adj.contrast}
        min={-100}
        max={100}
        {...drag}
        onChange={(v) => update(path, (p) => ({ ...p, contrast: v }))}
      />
      <SliderRow
        label="Highlights"
        value={adj.highlights}
        min={-100}
        max={100}
        {...drag}
        onChange={(v) => update(path, (p) => ({ ...p, highlights: v }))}
      />
      <SliderRow
        label="Shadows"
        value={adj.shadows}
        min={-100}
        max={100}
        {...drag}
        onChange={(v) => update(path, (p) => ({ ...p, shadows: v }))}
      />
      <SliderRow
        label="Whites"
        value={adj.whites}
        min={-100}
        max={100}
        {...drag}
        onChange={(v) => update(path, (p) => ({ ...p, whites: v }))}
      />
      <SliderRow
        label="Blacks"
        value={adj.blacks}
        min={-100}
        max={100}
        {...drag}
        onChange={(v) => update(path, (p) => ({ ...p, blacks: v }))}
      />
      <div className="panel-divider" />
      <SliderRow
        label="Texture"
        value={adj.texture}
        min={-100}
        max={100}
        {...drag}
        onChange={(v) => update(path, (p) => ({ ...p, texture: v }))}
      />
      <SliderRow
        label="Clarity"
        value={adj.clarity}
        min={-100}
        max={100}
        {...drag}
        onChange={(v) => update(path, (p) => ({ ...p, clarity: v }))}
      />
      <SliderRow
        label="Dehaze"
        value={adj.dehaze}
        min={-100}
        max={100}
        {...drag}
        onChange={(v) => update(path, (p) => ({ ...p, dehaze: v }))}
      />
      <SliderRow
        label="Vibrance"
        value={adj.vibrance}
        min={-100}
        max={100}
        {...drag}
        onChange={(v) => update(path, (p) => ({ ...p, vibrance: v }))}
      />
      <SliderRow
        label="Saturation"
        value={adj.saturation}
        min={-100}
        max={100}
        {...drag}
        onChange={(v) => update(path, (p) => ({ ...p, saturation: v }))}
      />
    </Section>
  );
}

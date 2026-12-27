import { useEditStore } from "../../state/editStore";
import type { AdjustmentState } from "../../types/adjustments";
import { Section } from "./Section";
import { SliderRow } from "./SliderRow";

export function DetailEffectsPanel({ path, adj }: { path: string; adj: AdjustmentState }) {
  const update = useEditStore((s) => s.updateAdjustments);
  const beginDrag = useEditStore((s) => s.beginDrag);
  const endDrag = useEditStore((s) => s.endDrag);
  const resetSection = useEditStore((s) => s.resetSection);

  const drag = {
    onBeginDrag: () => beginDrag(path),
    onEndDrag: () => endDrag(path),
  };

  return (
    <>
      <Section title="Detail (Chi tiết)" onReset={() => resetSection(path, "detail")}>
        <SliderRow
          label="Sharpening"
          value={adj.detail.sharpenAmount}
          min={0}
          max={150}
          formatValue={(v) => `${Math.round(v)}`}
          {...drag}
          onChange={(v) => update(path, (p) => { p.detail.sharpenAmount = v; return p; })}
        />
        <SliderRow
          label="Noise Luma"
          value={adj.detail.noiseLuma}
          min={0}
          max={100}
          formatValue={(v) => `${Math.round(v)}`}
          {...drag}
          onChange={(v) => update(path, (p) => { p.detail.noiseLuma = v; return p; })}
        />
        <SliderRow
          label="Noise Color"
          value={adj.detail.noiseColor}
          min={0}
          max={100}
          formatValue={(v) => `${Math.round(v)}`}
          {...drag}
          onChange={(v) => update(path, (p) => { p.detail.noiseColor = v; return p; })}
        />
      </Section>

      <Section title="Effects (Vignette & Grain)" onReset={() => resetSection(path, "effects")}>
        <SliderRow
          label="Vignette"
          value={adj.effects.vignetteAmount}
          min={-100}
          max={100}
          {...drag}
          onChange={(v) => update(path, (p) => { p.effects.vignetteAmount = v; return p; })}
        />
        <SliderRow
          label="Midpoint"
          value={adj.effects.vignetteMidpoint}
          min={0}
          max={100}
          defaultValue={50}
          formatValue={(v) => `${Math.round(v)}`}
          {...drag}
          onChange={(v) => update(path, (p) => { p.effects.vignetteMidpoint = v; return p; })}
        />
        <SliderRow
          label="Roundness"
          value={adj.effects.vignetteRoundness}
          min={-100}
          max={100}
          {...drag}
          onChange={(v) => update(path, (p) => { p.effects.vignetteRoundness = v; return p; })}
        />
        <SliderRow
          label="Feather"
          value={adj.effects.vignetteFeather}
          min={0}
          max={100}
          defaultValue={50}
          formatValue={(v) => `${Math.round(v)}`}
          {...drag}
          onChange={(v) => update(path, (p) => { p.effects.vignetteFeather = v; return p; })}
        />
        <div className="panel-divider" />
        <SliderRow
          label="Grain"
          value={adj.effects.grainAmount}
          min={0}
          max={100}
          formatValue={(v) => `${Math.round(v)}`}
          {...drag}
          onChange={(v) => update(path, (p) => { p.effects.grainAmount = v; return p; })}
        />
        <SliderRow
          label="Grain Size"
          value={adj.effects.grainSize}
          min={0}
          max={100}
          defaultValue={25}
          formatValue={(v) => `${Math.round(v)}`}
          {...drag}
          onChange={(v) => update(path, (p) => { p.effects.grainSize = v; return p; })}
        />
        <SliderRow
          label="Roughness"
          value={adj.effects.grainRoughness}
          min={0}
          max={100}
          defaultValue={50}
          formatValue={(v) => `${Math.round(v)}`}
          {...drag}
          onChange={(v) => update(path, (p) => { p.effects.grainRoughness = v; return p; })}
        />
      </Section>
    </>
  );
}

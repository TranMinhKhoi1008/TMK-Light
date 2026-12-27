import { useEditStore } from "../../state/editStore";
import type { AdjustmentState } from "../../types/adjustments";
import { Section } from "./Section";
import { SliderRow } from "./SliderRow";

export function CalibrationPanel({ path, adj }: { path: string; adj: AdjustmentState }) {
  const update = useEditStore((s) => s.updateAdjustments);
  const beginDrag = useEditStore((s) => s.beginDrag);
  const endDrag = useEditStore((s) => s.endDrag);
  const resetSection = useEditStore((s) => s.resetSection);

  const drag = {
    onBeginDrag: () => beginDrag(path),
    onEndDrag: () => endDrag(path),
  };

  return (
    <Section title="Calibration" onReset={() => resetSection(path, "calibration")}>
      <SliderRow
        label="Shadow Tint"
        value={adj.calibration.shadowTint}
        min={-100}
        max={100}
        trackGradient="linear-gradient(90deg, #22c55e, #525252, #ec4899)"
        {...drag}
        onChange={(v) => update(path, (p) => { p.calibration.shadowTint = v; return p; })}
      />
      <div className="panel-divider" />
      <SliderRow
        label="Red Hue"
        value={adj.calibration.redHue}
        min={-100}
        max={100}
        {...drag}
        onChange={(v) => update(path, (p) => { p.calibration.redHue = v; return p; })}
      />
      <SliderRow
        label="Red Saturation"
        value={adj.calibration.redSat}
        min={-100}
        max={100}
        trackGradient="linear-gradient(90deg, #525252, #ef4444)"
        {...drag}
        onChange={(v) => update(path, (p) => { p.calibration.redSat = v; return p; })}
      />
      <SliderRow
        label="Green Hue"
        value={adj.calibration.greenHue}
        min={-100}
        max={100}
        {...drag}
        onChange={(v) => update(path, (p) => { p.calibration.greenHue = v; return p; })}
      />
      <SliderRow
        label="Green Saturation"
        value={adj.calibration.greenSat}
        min={-100}
        max={100}
        trackGradient="linear-gradient(90deg, #525252, #22c55e)"
        {...drag}
        onChange={(v) => update(path, (p) => { p.calibration.greenSat = v; return p; })}
      />
      <SliderRow
        label="Blue Hue"
        value={adj.calibration.blueHue}
        min={-100}
        max={100}
        {...drag}
        onChange={(v) => update(path, (p) => { p.calibration.blueHue = v; return p; })}
      />
      <SliderRow
        label="Blue Saturation"
        value={adj.calibration.blueSat}
        min={-100}
        max={100}
        trackGradient="linear-gradient(90deg, #525252, #3b82f6)"
        {...drag}
        onChange={(v) => update(path, (p) => { p.calibration.blueSat = v; return p; })}
      />
    </Section>
  );
}

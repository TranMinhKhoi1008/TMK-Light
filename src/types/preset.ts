import type { AdjustmentState } from "./adjustments";

export interface ImportedPreset {
  id: string;
  name: string;
  format: "xmp" | "dng" | "lrtemplate" | "cube" | string;
  sourcePath: string;
  group: string;
  adjustments: AdjustmentState;
}

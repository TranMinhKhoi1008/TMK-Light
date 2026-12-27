export interface WatermarkSlot {
  id: string;
  enabled: boolean;
  imagePath: string;
  /** 1..=12 on a 4-column × 3-row grid */
  cell: number;
  /** Width % relative to photo width (2..100) */
  sizePct: number;
  /** Opacity 0..100 */
  opacity: number;
  /** Horizontal margin % (0..40) */
  insetHPct: number;
  /** Vertical margin % (0..40) */
  insetVPct: number;
}

export interface WatermarkConfig {
  enabled: boolean;
  slots: WatermarkSlot[];
}

export interface WatermarkPreset {
  id: string;
  name: string;
  config: WatermarkConfig;
}

export function createDefaultWatermarkConfig(): WatermarkConfig {
  return {
    enabled: false,
    slots: [
      { id: "s1", enabled: true, imagePath: "", cell: 1, sizePct: 16, opacity: 90, insetHPct: 3, insetVPct: 3 },
      { id: "s2", enabled: false, imagePath: "", cell: 4, sizePct: 16, opacity: 90, insetHPct: 3, insetVPct: 3 },
      { id: "s3", enabled: false, imagePath: "", cell: 9, sizePct: 22, opacity: 85, insetHPct: 3, insetVPct: 3 },
      { id: "s4", enabled: false, imagePath: "", cell: 12, sizePct: 18, opacity: 85, insetHPct: 3, insetVPct: 3 },
    ],
  };
}

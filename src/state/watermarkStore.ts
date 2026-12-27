import { create } from "zustand";
import {
  createDefaultWatermarkConfig,
  type WatermarkConfig,
  type WatermarkPreset,
  type WatermarkSlot,
} from "../types/watermark";

const WM_CONFIG_KEY = "lumalite_wm_config_v1";
const WM_PRESETS_KEY = "lumalite_wm_presets_v1";

function loadConfig(): WatermarkConfig {
  try {
    const raw = localStorage.getItem(WM_CONFIG_KEY);
    if (!raw) return createDefaultWatermarkConfig();
    const parsed = JSON.parse(raw) as WatermarkConfig;
    if (!parsed || !Array.isArray(parsed.slots) || parsed.slots.length === 0) {
      return createDefaultWatermarkConfig();
    }
    return parsed;
  } catch {
    return createDefaultWatermarkConfig();
  }
}

function loadPresets(): WatermarkPreset[] {
  try {
    const raw = localStorage.getItem(WM_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveConfig(cfg: WatermarkConfig) {
  try {
    localStorage.setItem(WM_CONFIG_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

function savePresets(list: WatermarkPreset[]) {
  try {
    localStorage.setItem(WM_PRESETS_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

interface WatermarkStoreState {
  config: WatermarkConfig;
  presets: WatermarkPreset[];
  setEnabled: (enabled: boolean) => void;
  updateSlot: (index: number, patch: Partial<WatermarkSlot>) => void;
  savePreset: (name: string) => void;
  applyPreset: (id: string) => void;
  deletePreset: (id: string) => void;
}

export const useWatermarkStore = create<WatermarkStoreState>((set, get) => ({
  config: loadConfig(),
  presets: loadPresets(),

  setEnabled: (enabled) => {
    const next = { ...get().config, enabled };
    saveConfig(next);
    set({ config: next });
  },

  updateSlot: (index, patch) => {
    const cur = get().config;
    const slots = cur.slots.map((s, i) => (i === index ? { ...s, ...patch } : s));
    const next = { ...cur, slots };
    saveConfig(next);
    set({ config: next });
  },

  savePreset: (name) => {
    const clean = name.trim() || `Sự kiện ${get().presets.length + 1}`;
    const entry: WatermarkPreset = {
      id: `${Date.now()}`,
      name: clean,
      config: JSON.parse(JSON.stringify(get().config)) as WatermarkConfig,
    };
    const next = [...get().presets, entry];
    savePresets(next);
    set({ presets: next });
  },

  applyPreset: (id) => {
    const found = get().presets.find((p) => p.id === id);
    if (!found) return;
    const next = JSON.parse(JSON.stringify(found.config)) as WatermarkConfig;
    saveConfig(next);
    set({ config: next });
  },

  deletePreset: (id) => {
    const next = get().presets.filter((p) => p.id !== id);
    savePresets(next);
    set({ presets: next });
  },
}));

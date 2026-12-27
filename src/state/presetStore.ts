import { create } from "zustand";
import { type AdjustmentState, cloneAdjustments } from "../types/adjustments";

export const MAX_SAVED_PRESETS = 10;
const STORAGE_KEY = "lumalite_saved_presets_v1";

export interface SavedPreset {
  id: string;
  name: string;
  createdAt: number;
  adjustments: AdjustmentState;
}

function loadFromStorage(): SavedPreset[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_SAVED_PRESETS);
  } catch {
    return [];
  }
}

function saveToStorage(presets: SavedPreset[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(presets.slice(0, MAX_SAVED_PRESETS)));
  } catch {
    // Ignore storage quota errors
  }
}

interface PresetStoreState {
  presets: SavedPreset[];
  addPreset: (name: string, adjustments: AdjustmentState) => { ok: boolean; error?: string };
  renamePreset: (id: string, newName: string) => void;
  deletePreset: (id: string) => void;
}

export const usePresetStore = create<PresetStoreState>((set, get) => ({
  presets: loadFromStorage(),

  addPreset: (name, adjustments) => {
    const current = get().presets;
    if (current.length >= MAX_SAVED_PRESETS) {
      return {
        ok: false,
        error: `Đã đạt tối đa ${MAX_SAVED_PRESETS} preset. Hãy xóa bớt 1 preset trước khi thêm.`,
      };
    }
    const cleanName = name.trim() || `Preset ${current.length + 1}`;
    const entry: SavedPreset = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: cleanName,
      createdAt: Date.now(),
      adjustments: cloneAdjustments(adjustments),
    };
    const next = [...current, entry];
    saveToStorage(next);
    set({ presets: next });
    return { ok: true };
  },

  renamePreset: (id, newName) => {
    const clean = newName.trim();
    if (!clean) return;
    const next = get().presets.map((p) => (p.id === id ? { ...p, name: clean } : p));
    saveToStorage(next);
    set({ presets: next });
  },

  deletePreset: (id) => {
    const next = get().presets.filter((p) => p.id !== id);
    saveToStorage(next);
    set({ presets: next });
  },
}));

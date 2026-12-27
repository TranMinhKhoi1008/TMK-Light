import { create } from "zustand";
import type { HistogramData } from "../engine/histogram";

interface HistogramState {
  data: HistogramData | null;
  setData: (data: HistogramData | null) => void;
}

export const useHistogramStore = create<HistogramState>((set) => ({
  data: null,
  setData: (data) => set({ data }),
}));

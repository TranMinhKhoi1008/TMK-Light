import { create } from "zustand";
import {
  type AdjustmentSection,
  type AdjustmentState,
  cloneAdjustments,
  createDefaultAdjustments,
  resetAdjustmentSection,
} from "../types/adjustments";

const MAX_HISTORY = 80;

interface PhotoHistory {
  past: AdjustmentState[];
  future: AdjustmentState[];
}

export interface PasteOptions {
  includeColor: boolean;
  includeTransform: boolean;
}

interface EditStoreState {
  byPath: Record<string, AdjustmentState>;
  historyByPath: Record<string, PhotoHistory>;
  clipboard: AdjustmentState | null;
  dragSnapshot: AdjustmentState | null;

  // UI view toggles
  beforeAfterMode: "none" | "hold" | "split";
  splitPos: number; // 0..1
  showHighlightClip: boolean;
  showShadowClip: boolean;
  showCropMode: boolean;
  cropAspect: number | null; // width / height ratio, null = free
  activeImageAspect: number; // natural width / height of active photo (before 90° rotation)

  getAdjustments: (path: string | null) => AdjustmentState;
  beginDrag: (path: string) => void;
  endDrag: (path: string) => void;
  updateAdjustments: (
    path: string,
    updater: (prev: AdjustmentState) => AdjustmentState,
    recordHistory?: boolean
  ) => void;
  updateManyAdjustments: (
    paths: string[],
    updater: (prev: AdjustmentState) => AdjustmentState,
    recordHistory?: boolean
  ) => void;
  resetSection: (path: string, section: AdjustmentSection) => void;
  resetAll: (path: string) => void;
  undo: (path: string) => void;
  redo: (path: string) => void;
  copySettings: (path: string) => void;
  pasteSettings: (paths: string[], options?: PasteOptions) => void;

  // Pending batch paste confirmation modal (> 4 photos)
  pendingPasteTargets: string[] | null;
  requestPaste: (paths: string[]) => "immediate" | "modal" | "empty";
  cancelPendingPaste: () => void;

  setBeforeAfterMode: (mode: "none" | "hold" | "split") => void;
  setSplitPos: (pos: number) => void;
  toggleHighlightClip: () => void;
  toggleShadowClip: () => void;
  setShowCropMode: (show: boolean) => void;
  setCropAspect: (aspect: number | null) => void;
  setActiveImageAspect: (aspect: number) => void;
  applyAspectCrop: (path: string, ratio: number | null) => void;
}

const DEFAULT_ADJ = createDefaultAdjustments();

function pushHistory(
  historyMap: Record<string, PhotoHistory>,
  path: string,
  snapshot: AdjustmentState
): Record<string, PhotoHistory> {
  const prev = historyMap[path] ?? { past: [], future: [] };
  const past = [...prev.past, cloneAdjustments(snapshot)];
  if (past.length > MAX_HISTORY) past.shift();
  return {
    ...historyMap,
    [path]: { past, future: [] },
  };
}

export const useEditStore = create<EditStoreState>((set, get) => ({
  byPath: {},
  historyByPath: {},
  clipboard: null,
  dragSnapshot: null,

  beforeAfterMode: "none",
  splitPos: 0.5,
  showHighlightClip: false,
  showShadowClip: false,
  showCropMode: false,
  cropAspect: null,
  activeImageAspect: 1.5,
  pendingPasteTargets: null,

  getAdjustments: (path) => {
    if (!path) return DEFAULT_ADJ;
    return get().byPath[path] ?? DEFAULT_ADJ;
  },

  beginDrag: (path) => {
    const current = get().byPath[path] ?? createDefaultAdjustments();
    set({ dragSnapshot: cloneAdjustments(current) });
  },

  endDrag: (path) => {
    const { dragSnapshot, byPath, historyByPath } = get();
    if (!dragSnapshot) return;
    const current = byPath[path] ?? DEFAULT_ADJ;
    const changed = JSON.stringify(dragSnapshot) !== JSON.stringify(current);
    set({
      dragSnapshot: null,
      historyByPath: changed
        ? pushHistory(historyByPath, path, dragSnapshot)
        : historyByPath,
    });
  },

  updateAdjustments: (path, updater, recordHistory = false) => {
    const { byPath, historyByPath } = get();
    const prev = byPath[path] ?? createDefaultAdjustments();
    const next = updater(cloneAdjustments(prev));
    set({
      byPath: { ...byPath, [path]: next },
      historyByPath: recordHistory
        ? pushHistory(historyByPath, path, prev)
        : historyByPath,
    });
  },

  updateManyAdjustments: (paths, updater, recordHistory = false) => {
    if (paths.length === 0) return;
    if (paths.length === 1) {
      get().updateAdjustments(paths[0], updater, recordHistory);
      return;
    }
    const { byPath, historyByPath } = get();
    const nextByPath = { ...byPath };
    let nextHist = historyByPath;
    for (const p of paths) {
      const prev = byPath[p] ?? createDefaultAdjustments();
      nextByPath[p] = updater(cloneAdjustments(prev));
      if (recordHistory) {
        nextHist = pushHistory(nextHist, p, prev);
      }
    }
    set({
      byPath: nextByPath,
      historyByPath: nextHist,
    });
  },

  resetSection: (path, section) => {
    const { byPath, historyByPath } = get();
    const prev = byPath[path] ?? createDefaultAdjustments();
    const next = resetAdjustmentSection(prev, section);
    set({
      byPath: { ...byPath, [path]: next },
      historyByPath: pushHistory(historyByPath, path, prev),
    });
  },

  resetAll: (path) => {
    const { byPath, historyByPath } = get();
    const prev = byPath[path] ?? createDefaultAdjustments();
    set({
      byPath: { ...byPath, [path]: createDefaultAdjustments() },
      historyByPath: pushHistory(historyByPath, path, prev),
    });
  },

  undo: (path) => {
    const { byPath, historyByPath } = get();
    const hist = historyByPath[path];
    if (!hist || hist.past.length === 0) return;
    const prev = byPath[path] ?? createDefaultAdjustments();
    const past = [...hist.past];
    const target = past.pop()!;
    set({
      byPath: { ...byPath, [path]: target },
      historyByPath: {
        ...historyByPath,
        [path]: { past, future: [cloneAdjustments(prev), ...hist.future].slice(0, MAX_HISTORY) },
      },
    });
  },

  redo: (path) => {
    const { byPath, historyByPath } = get();
    const hist = historyByPath[path];
    if (!hist || hist.future.length === 0) return;
    const prev = byPath[path] ?? createDefaultAdjustments();
    const future = [...hist.future];
    const target = future.shift()!;
    set({
      byPath: { ...byPath, [path]: target },
      historyByPath: {
        ...historyByPath,
        [path]: { past: [...hist.past, cloneAdjustments(prev)].slice(-MAX_HISTORY), future },
      },
    });
  },

  copySettings: (path) => {
    const current = get().byPath[path] ?? createDefaultAdjustments();
    set({ clipboard: cloneAdjustments(current) });
  },

  pasteSettings: (paths, options) => {
    const { clipboard, byPath, historyByPath } = get();
    if (!clipboard || paths.length === 0) return;
    const includeColor = options?.includeColor ?? true;
    const includeTransform = options?.includeTransform ?? true;
    if (!includeColor && !includeTransform) {
      set({ pendingPasteTargets: null });
      return;
    }

    const nextByPath = { ...byPath };
    let nextHist = historyByPath;
    for (const p of paths) {
      const prev = byPath[p] ?? createDefaultAdjustments();
      nextHist = pushHistory(nextHist, p, prev);

      if (includeColor && includeTransform) {
        nextByPath[p] = cloneAdjustments(clipboard);
      } else if (includeColor && !includeTransform) {
        const merged = cloneAdjustments(clipboard);
        merged.transform = cloneAdjustments(prev).transform;
        nextByPath[p] = merged;
      } else {
        const merged = cloneAdjustments(prev);
        merged.transform = cloneAdjustments(clipboard).transform;
        nextByPath[p] = merged;
      }
    }
    set({ byPath: nextByPath, historyByPath: nextHist, pendingPasteTargets: null });
  },

  requestPaste: (paths) => {
    const { clipboard } = get();
    if (!clipboard || paths.length === 0) return "empty";
    if (paths.length > 4) {
      set({ pendingPasteTargets: [...paths] });
      return "modal";
    }
    get().pasteSettings(paths, { includeColor: true, includeTransform: true });
    return "immediate";
  },

  cancelPendingPaste: () => set({ pendingPasteTargets: null }),

  setBeforeAfterMode: (mode) => set({ beforeAfterMode: mode }),
  setSplitPos: (pos) => set({ splitPos: Math.max(0.02, Math.min(0.98, pos)) }),
  toggleHighlightClip: () => set((s) => ({ showHighlightClip: !s.showHighlightClip })),
  toggleShadowClip: () => set((s) => ({ showShadowClip: !s.showShadowClip })),
  setShowCropMode: (show) => set({ showCropMode: show }),
  setCropAspect: (aspect) => set({ cropAspect: aspect }),
  setActiveImageAspect: (aspect) =>
    set({ activeImageAspect: aspect > 0.01 ? aspect : 1.5 }),

  applyAspectCrop: (path, ratio) => {
    const { byPath, historyByPath, activeImageAspect } = get();
    if (ratio === null) {
      set({ cropAspect: null, showCropMode: true });
      return;
    }

    const prev = byPath[path] ?? createDefaultAdjustments();
    const next = cloneAdjustments(prev);
    const swapped = Math.abs(Math.round(prev.transform.rotateDeg) % 180) === 90;
    const orientedAspect = swapped
      ? 1 / Math.max(0.01, activeImageAspect)
      : Math.max(0.01, activeImageAspect);

    // True pixel aspect lock: (w * imgW) / (h * imgH) = ratio  =>  w / h = ratio / orientedAspect
    const normRatio = ratio / orientedAspect;
    const cur = prev.transform.crop;
    const curW = Math.max(0.12, cur.right - cur.left);
    const curH = Math.max(0.12, cur.bottom - cur.top);
    let cx = (cur.left + cur.right) * 0.5;
    let cy = (cur.top + cur.bottom) * 0.5;

    // Fit cleanly inside current crop area (or 92% of full frame if uncropped) without jumping outside [0..1]
    const isFull = curW > 0.98 && curH > 0.98;
    const maxBoxW = isFull ? 0.92 : Math.min(0.96, Math.max(curW, 0.35));
    const maxBoxH = isFull ? 0.92 : Math.min(0.96, Math.max(curH, 0.35));

    let w = maxBoxW;
    let h = w / normRatio;
    if (h > maxBoxH) {
      h = maxBoxH;
      w = h * normRatio;
    }
    if (w > 1) {
      w = 1;
      h = w / normRatio;
    }
    if (h > 1) {
      h = 1;
      w = h * normRatio;
    }

    cx = Math.max(w * 0.5, Math.min(1 - w * 0.5, cx));
    cy = Math.max(h * 0.5, Math.min(1 - h * 0.5, cy));

    next.transform.crop = {
      left: Math.max(0, cx - w * 0.5),
      top: Math.max(0, cy - h * 0.5),
      right: Math.min(1, cx + w * 0.5),
      bottom: Math.min(1, cy + h * 0.5),
    };

    // Single atomic state update: opens crop mode + locks aspect + sets exact crop box in 1 render!
    set({
      showCropMode: true,
      cropAspect: ratio,
      byPath: { ...byPath, [path]: next },
      historyByPath: pushHistory(historyByPath, path, prev),
    });
  },
}));

import { create } from "zustand";
import type { PhotoEntry } from "../types/photo";
import { openFolder } from "../lib/ipc";
import { clearPreviewCaches } from "../lib/previewCache";

const RATINGS_KEY = "lumalite_photo_ratings_v1";

function loadRatings(): Record<string, number> {
  try {
    const raw = localStorage.getItem(RATINGS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveRatings(map: Record<string, number>) {
  try {
    localStorage.setItem(RATINGS_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

interface PhotoState {
  folderPath: string | null;
  photos: PhotoEntry[];
  activePath: string | null;
  selectedPaths: string[];
  ratings: Record<string, number>;
  ratingFilter: number | null;
  loadingFolder: boolean;
  error: string | null;
  loadFolder: (folderPath: string) => Promise<void>;
  selectPhoto: (path: string, mode?: "single" | "toggle" | "range") => void;
  stepPhoto: (delta: number, extend?: boolean) => void;
  jumpToPhoto: (position: "first" | "last") => void;
  selectAll: () => void;
  setRating: (paths: string[], rating: number) => void;
  setRatingFilter: (filter: number | null) => void;
  removePhotosFromApp: (paths: string[]) => void;
  clearError: () => void;
}

export const usePhotoStore = create<PhotoState>((set, get) => ({
  folderPath: null,
  photos: [],
  activePath: null,
  selectedPaths: [],
  ratings: loadRatings(),
  ratingFilter: null,
  loadingFolder: false,
  error: null,

  loadFolder: async (folderPath) => {
    clearPreviewCaches();
    set({ loadingFolder: true, error: null });
    try {
      const photos = await openFolder(folderPath);
      const firstPath = photos[0]?.path ?? null;
      set({
        folderPath,
        photos,
        activePath: firstPath,
        selectedPaths: firstPath ? [firstPath] : [],
        loadingFolder: false,
      });
    } catch (err) {
      set({
        loadingFolder: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  },

  selectPhoto: (path, mode = "single") => {
    const { photos, activePath, selectedPaths } = get();
    if (mode === "single") {
      set({ activePath: path, selectedPaths: [path] });
      return;
    }

    if (mode === "toggle") {
      const exists = selectedPaths.includes(path);
      const next = exists
        ? selectedPaths.filter((p) => p !== path)
        : [...selectedPaths, path];
      set({
        activePath: path,
        selectedPaths: next.length > 0 ? next : [path],
      });
      return;
    }

    // range select
    const anchor = activePath ?? path;
    const i1 = photos.findIndex((p) => p.path === anchor);
    const i2 = photos.findIndex((p) => p.path === path);
    if (i1 === -1 || i2 === -1) {
      set({ activePath: path, selectedPaths: [path] });
      return;
    }
    const [start, end] = i1 <= i2 ? [i1, i2] : [i2, i1];
    const rangePaths = photos.slice(start, end + 1).map((p) => p.path);
    set({ activePath: path, selectedPaths: rangePaths });
  },

  stepPhoto: (delta, extend = false) => {
    const { photos, activePath, selectedPaths } = get();
    if (photos.length === 0) return;

    const currentIdx = activePath
      ? photos.findIndex((p) => p.path === activePath)
      : 0;
    const baseIdx = currentIdx === -1 ? 0 : currentIdx;
    const nextIdx = Math.max(0, Math.min(photos.length - 1, baseIdx + delta));
    const nextPath = photos[nextIdx]?.path;
    if (!nextPath || nextPath === activePath) return;

    if (extend) {
      const nextSelected = selectedPaths.includes(nextPath)
        ? selectedPaths
        : [...selectedPaths, nextPath];
      set({ activePath: nextPath, selectedPaths: nextSelected });
    } else {
      set({ activePath: nextPath, selectedPaths: [nextPath] });
    }
  },

  jumpToPhoto: (position) => {
    const { photos } = get();
    if (photos.length === 0) return;
    const target = position === "first" ? photos[0] : photos[photos.length - 1];
    if (target) {
      set({ activePath: target.path, selectedPaths: [target.path] });
    }
  },

  selectAll: () => {
    const { photos, activePath } = get();
    if (photos.length === 0) return;
    set({
      activePath: activePath ?? photos[0]?.path ?? null,
      selectedPaths: photos.map((p) => p.path),
    });
  },

  removePhotosFromApp: (paths) => {
    if (paths.length === 0) return;
    const removeSet = new Set(paths);
    const { photos, activePath } = get();
    const activeIdx = activePath ? photos.findIndex((p) => p.path === activePath) : -1;
    const remaining = photos.filter((p) => !removeSet.has(p.path));

    let nextActive: string | null = activePath;
    if (!activePath || removeSet.has(activePath)) {
      if (remaining.length === 0) {
        nextActive = null;
      } else {
        const clamped = Math.min(Math.max(0, activeIdx), remaining.length - 1);
        nextActive = remaining[clamped]?.path ?? remaining[0].path;
      }
    }

    set({
      photos: remaining,
      activePath: nextActive,
      selectedPaths: nextActive ? [nextActive] : [],
    });
  },

  setRating: (paths, rating) => {
    if (paths.length === 0) return;
    const clamped = Math.max(0, Math.min(5, Math.round(rating)));
    set((s) => {
      const next = { ...s.ratings };
      for (const p of paths) {
        if (clamped === 0) {
          delete next[p];
        } else {
          next[p] = clamped;
        }
      }
      saveRatings(next);
      return { ratings: next };
    });
  },

  setRatingFilter: (filter) => set({ ratingFilter: filter }),

  clearError: () => set({ error: null }),
}));

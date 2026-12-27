import { loadProxyUrl, loadThumbnailUrl } from "./ipc";

const MAX_PROXY_CACHE = 20;
const MAX_THUMB_CACHE = 250;
const MAX_ACTIVE_THUMBS = 3;
const RADIAL_RADIUS = 20;
const IDLE_DELAY_MS = 20_000; // 20 seconds idle before background sequential scan

class ObjectUrlLru {
  private map = new Map<string, string>();
  private inFlight = new Map<string, Promise<string>>();

  constructor(private readonly maxEntries: number) {}

  get(key: string): string | null {
    const val = this.map.get(key);
    if (!val) return null;
    this.map.delete(key);
    this.map.set(key, val);
    return val;
  }

  has(key: string): boolean {
    return this.map.has(key);
  }

  getInFlight(key: string): Promise<string> | undefined {
    return this.inFlight.get(key);
  }

  setInFlight(key: string, promise: Promise<string>) {
    this.inFlight.set(key, promise);
  }

  clearInFlight(key: string) {
    this.inFlight.delete(key);
  }

  set(key: string, url: string) {
    if (this.map.has(key)) {
      const old = this.map.get(key)!;
      if (old !== url) URL.revokeObjectURL(old);
      this.map.delete(key);
    }
    this.map.set(key, url);

    while (this.map.size > this.maxEntries) {
      const oldestKey = this.map.keys().next().value;
      if (!oldestKey) break;
      const oldUrl = this.map.get(oldestKey);
      this.map.delete(oldestKey);
      if (oldUrl) URL.revokeObjectURL(oldUrl);
    }
  }

  clear() {
    for (const url of this.map.values()) {
      URL.revokeObjectURL(url);
    }
    this.map.clear();
    this.inFlight.clear();
  }
}

export const proxyCache = new ObjectUrlLru(MAX_PROXY_CACHE);
export const thumbCache = new ObjectUrlLru(MAX_THUMB_CACHE);

// Tracks thumbnails already built (even if evicted from RAM LRU, they sit in disk cache)
const knownThumbBuilt = new Set<string>();
const thumbListeners = new Map<string, Set<(url: string) => void>>();

export function subscribeThumb(path: string, cb: (url: string) => void): () => void {
  let set = thumbListeners.get(path);
  if (!set) {
    set = new Set();
    thumbListeners.set(path, set);
  }
  set.add(cb);
  return () => {
    set!.delete(cb);
    if (set!.size === 0) thumbListeners.delete(path);
  };
}

function notifyThumb(path: string, url: string) {
  const set = thumbListeners.get(path);
  if (!set) return;
  for (const cb of set) cb(url);
}

// ---------- Priority Queue for Thumbnails (Tier 1: visible & radial, Tier 2: idle scan) ----------
interface ThumbJob {
  path: string;
  index: number;
  priority: number; // smaller = higher priority
  resolve: (url: string) => void;
  reject: (err: unknown) => void;
}

let allPaths: string[] = [];
let currentActiveIndex = 0;
let activeWorkers = 0;
let jobs: ThumbJob[] = [];
let jobByPath = new Map<string, ThumbJob>();

// Idle background scanner state (resumes from idleCursor after 20s idle)
let idleTimer: number | null = null;
let idleRunning = false;
let idleCursor = 0;
let idleGeneration = 0;

function calcPriority(index: number): number {
  return Math.abs(index - currentActiveIndex);
}

function pumpQueue() {
  if (jobs.length === 0) return;
  while (activeWorkers < MAX_ACTIVE_THUMBS && jobs.length > 0) {
    // Always pick the job closest to currentActiveIndex
    jobs.sort((a, b) => a.priority - b.priority);
    const job = jobs.shift()!;
    jobByPath.delete(job.path);

    const cached = thumbCache.get(job.path);
    if (cached) {
      job.resolve(cached);
      continue;
    }

    activeWorkers += 1;
    const promise = loadThumbnailUrl(job.path)
      .then((url) => {
        thumbCache.set(job.path, url);
        knownThumbBuilt.add(job.path);
        notifyThumb(job.path, url);
        job.resolve(url);
        return url;
      })
      .catch((err) => {
        job.reject(err);
        throw err;
      })
      .finally(() => {
        thumbCache.clearInFlight(job.path);
        activeWorkers -= 1;
        pumpQueue();
      });

    thumbCache.setInFlight(job.path, promise);
  }
}

export function getThumbnail(path: string, indexHint?: number): Promise<string> {
  const cached = thumbCache.get(path);
  if (cached) return Promise.resolve(cached);

  const inFlight = thumbCache.getInFlight(path);
  if (inFlight) return inFlight;

  const existing = jobByPath.get(path);
  if (existing) {
    return new Promise<string>((resolve, reject) => {
      const prevRes = existing.resolve;
      const prevRej = existing.reject;
      existing.resolve = (u) => {
        prevRes(u);
        resolve(u);
      };
      existing.reject = (e) => {
        prevRej(e);
        reject(e);
      };
    });
  }

  const idx = indexHint ?? allPaths.indexOf(path);
  const priority = idx >= 0 ? calcPriority(idx) : 1000;

  return new Promise<string>((resolve, reject) => {
    const job: ThumbJob = { path, index: idx, priority, resolve, reject };
    jobs.push(job);
    jobByPath.set(path, job);
    pumpQueue();
  });
}

// ---------- Tier 0: Active Proxy + Neighbor Prefetch ----------
let prefetchToken = 0;

export function getProxy(path: string): Promise<string> {
  const cached = proxyCache.get(path);
  if (cached) return Promise.resolve(cached);

  const inFlight = proxyCache.getInFlight(path);
  if (inFlight) return inFlight;

  const promise = loadProxyUrl(path)
    .then((url) => {
      proxyCache.set(path, url);
      return url;
    })
    .finally(() => {
      proxyCache.clearInFlight(path);
    });

  proxyCache.setInFlight(path, promise);
  return promise;
}

export function prefetchNeighbors(paths: string[], activeIndex: number) {
  allPaths = paths;
  currentActiveIndex = activeIndex;

  // Pause idle scan immediately on user navigation, reset 20s timer
  pauseIdleScan();
  scheduleIdleScan();

  // Reprioritize existing queued thumbnail jobs around new activeIndex
  for (const job of jobs) {
    if (job.index >= 0) job.priority = calcPriority(job.index);
  }

  // Tier 0b: Prefetch proxy for immediate neighbors (+1, -1, +2)
  const token = ++prefetchToken;
  const proxyOffsets = [1, -1, 2];
  const proxyTargets = proxyOffsets
    .map((off) => paths[activeIndex + off])
    .filter((p): p is string => Boolean(p) && !proxyCache.has(p));

  (async () => {
    for (const p of proxyTargets) {
      if (token !== prefetchToken) return;
      try {
        await getProxy(p);
      } catch {
        // Ignore background prefetch error
      }
    }

    // Tier 1: Radial thumbnail scan (+1, -1, +2, -2, ... ±RADIAL_RADIUS)
    if (token !== prefetchToken) return;
    for (let step = 1; step <= RADIAL_RADIUS; step++) {
      if (token !== prefetchToken) return;
      for (const idx of [activeIndex + step, activeIndex - step]) {
        const p = paths[idx];
        if (!p || thumbCache.has(p) || knownThumbBuilt.has(p)) continue;
        getThumbnail(p, idx).catch(() => {});
      }
    }
  })();
}

// ---------- Tier 2: Idle Sequential Background Scan (resumes where paused) ----------
function pauseIdleScan() {
  idleRunning = false;
  idleGeneration += 1;
  if (idleTimer !== null) {
    window.clearTimeout(idleTimer);
    idleTimer = null;
  }
}

function scheduleIdleScan() {
  if (allPaths.length === 0) return;
  if (idleTimer !== null) window.clearTimeout(idleTimer);
  idleTimer = window.setTimeout(() => {
    idleTimer = null;
    startIdleScan();
  }, IDLE_DELAY_MS);
}

async function startIdleScan() {
  if (idleRunning || allPaths.length === 0) return;
  idleRunning = true;
  const gen = ++idleGeneration;

  // Single-threaded gentle scan so CPU/RAM stay calm on 8GB machines
  while (idleRunning && gen === idleGeneration && idleCursor < allPaths.length) {
    const idx = idleCursor++;
    const p = allPaths[idx];
    if (!p || thumbCache.has(p) || knownThumbBuilt.has(p)) continue;
    try {
      await getThumbnail(p, idx);
    } catch {
      // Skip unreadable file and keep going
    }
    // Brief yield to UI thread between files
    await new Promise((r) => window.setTimeout(r, 40));
  }

  if (gen === idleGeneration) {
    idleRunning = false;
  }
}

export function clearPreviewCaches() {
  pauseIdleScan();
  prefetchToken += 1;
  jobs = [];
  jobByPath.clear();
  knownThumbBuilt.clear();
  idleCursor = 0;
  allPaths = [];
  currentActiveIndex = 0;
  proxyCache.clear();
  thumbCache.clear();
}

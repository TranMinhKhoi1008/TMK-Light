import { useEffect, useRef, useState } from "react";
import { clamp } from "../../lib/colorMath";
import { useEditStore } from "../../state/editStore";
import type { CropRect } from "../../types/adjustments";

type HandleType = "move" | "nw" | "ne" | "sw" | "se" | "n" | "s" | "w" | "e";

const MIN_SIZE = 0.06;

interface CropOverlayProps {
  path: string;
  crop: CropRect;
  imageAspect: number; // width / height of photo (after 90° rotation)
}

export function CropOverlay({ path, crop, imageAspect }: CropOverlayProps) {
  const updateAdjustments = useEditStore((s) => s.updateAdjustments);
  const beginDrag = useEditStore((s) => s.beginDrag);
  const endDrag = useEditStore((s) => s.endDrag);
  const setShowCropMode = useEditStore((s) => s.setShowCropMode);
  const cropAspect = useEditStore((s) => s.cropAspect);

  const overlayRef = useRef<HTMLDivElement | null>(null);
  // Local draft crop while actively dragging so pointer moves run at pure 120fps CSS speed
  // without thrashing Zustand, Inspector panels, or WebGL shaders on every mouse pixel!
  const [draftCrop, setDraftCrop] = useState<CropRect | null>(null);
  const draftCropRef = useRef<CropRect | null>(null);
  const dragRef = useRef<{
    handle: HandleType;
    startX: number;
    startY: number;
    startCrop: CropRect;
  } | null>(null);

  useEffect(() => {
    if (!dragRef.current) {
      draftCropRef.current = null;
      setDraftCrop(null);
    }
  }, [path, crop.left, crop.top, crop.right, crop.bottom]);

  const commitCrop = (next: CropRect, recordHistory = false) => {
    updateAdjustments(
      path,
      (p) => {
        p.transform.crop = next;
        return p;
      },
      recordHistory
    );
  };

  const setLocalDraft = (next: CropRect) => {
    draftCropRef.current = next;
    setDraftCrop(next);
  };

  const startDrag = (handle: HandleType, e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    beginDrag(path);
    const base = draftCropRef.current ?? crop;
    dragRef.current = {
      handle,
      startX: e.clientX,
      startY: e.clientY,
      startCrop: { ...base },
    };
    draftCropRef.current = { ...base };
    setDraftCrop({ ...base });
    overlayRef.current?.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    const el = overlayRef.current;
    if (!drag || !el) return;

    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dx = (e.clientX - drag.startX) / rect.width;
    const dy = (e.clientY - drag.startY) / rect.height;
    let { left, top, right, bottom } = drag.startCrop;

    if (drag.handle === "move") {
      const w = right - left;
      const h = bottom - top;
      left = clamp(left + dx, 0, 1 - w);
      top = clamp(top + dy, 0, 1 - h);
      right = left + w;
      bottom = top + h;
      setLocalDraft({ left, top, right, bottom });
      return;
    }

    if (drag.handle.includes("w")) left = clamp(left + dx, 0, right - MIN_SIZE);
    if (drag.handle.includes("e")) right = clamp(right + dx, left + MIN_SIZE, 1);
    if (drag.handle.includes("n")) top = clamp(top + dy, 0, bottom - MIN_SIZE);
    if (drag.handle.includes("s")) bottom = clamp(bottom + dy, top + MIN_SIZE, 1);

    // Optional aspect ratio lock in true image pixel space
    if (cropAspect && imageAspect > 0) {
      // Normalized ratio: (cropW * imgW) / (cropH * imgH) = cropAspect
      // => cropH = cropW * (imageAspect / cropAspect)
      const k = imageAspect / cropAspect;
      let w = right - left;
      let h = w * k;

      if (h > bottom - top && (drag.handle === "n" || drag.handle === "s")) {
        h = bottom - top;
        w = h / k;
      }

      if (drag.handle.includes("w")) left = clamp(right - w, 0, right - MIN_SIZE);
      else right = clamp(left + w, left + MIN_SIZE, 1);

      w = right - left;
      h = w * k;

      if (drag.handle.includes("n")) top = clamp(bottom - h, 0, bottom - MIN_SIZE);
      else bottom = clamp(top + h, top + MIN_SIZE, 1);

      // Final clamp if vertical hit edge
      h = bottom - top;
      if (Math.abs(w * k - h) > 0.002) {
        const fitW = h / k;
        if (drag.handle.includes("w")) left = clamp(right - fitW, 0, right - MIN_SIZE);
        else right = clamp(left + fitW, left + MIN_SIZE, 1);
      }
    }

    setLocalDraft({ left, top, right, bottom });
  };

  const handlePointerUp = () => {
    if (!dragRef.current) return;
    dragRef.current = null;
    const finalCrop = draftCropRef.current;
    draftCropRef.current = null;
    setDraftCrop(null);
    if (finalCrop) {
      commitCrop(finalCrop, false);
    }
    endDrag(path);
  };

  const activeBox = draftCrop ?? crop;
  const leftPct = activeBox.left * 100;
  const topPct = activeBox.top * 100;
  const widthPct = (activeBox.right - activeBox.left) * 100;
  const heightPct = (activeBox.bottom - activeBox.top) * 100;

  return (
    <div
      ref={overlayRef}
      className="crop-overlay"
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Dimmed masks outside crop frame */}
      <div className="crop-mask" style={{ left: 0, top: 0, right: 0, height: `${topPct}%` }} />
      <div className="crop-mask" style={{ left: 0, top: `${activeBox.bottom * 100}%`, right: 0, bottom: 0 }} />
      <div
        className="crop-mask"
        style={{ left: 0, top: `${topPct}%`, width: `${leftPct}%`, height: `${heightPct}%` }}
      />
      <div
        className="crop-mask"
        style={{
          left: `${activeBox.right * 100}%`,
          top: `${topPct}%`,
          right: 0,
          height: `${heightPct}%`,
        }}
      />

      {/* Interactive crop box */}
      <div
        className="crop-box"
        style={{
          left: `${leftPct}%`,
          top: `${topPct}%`,
          width: `${widthPct}%`,
          height: `${heightPct}%`,
        }}
        onPointerDown={(e) => startDrag("move", e)}
        onDoubleClick={(e) => {
          e.stopPropagation();
          setShowCropMode(false);
        }}
      >
        {/* Rule of thirds grid */}
        <div className="crop-grid-v" style={{ left: "33.33%" }} />
        <div className="crop-grid-v" style={{ left: "66.66%" }} />
        <div className="crop-grid-h" style={{ top: "33.33%" }} />
        <div className="crop-grid-h" style={{ top: "66.66%" }} />

        {/* 4 Corner handles */}
        <div className="crop-handle is-nw" onPointerDown={(e) => startDrag("nw", e)} />
        <div className="crop-handle is-ne" onPointerDown={(e) => startDrag("ne", e)} />
        <div className="crop-handle is-sw" onPointerDown={(e) => startDrag("sw", e)} />
        <div className="crop-handle is-se" onPointerDown={(e) => startDrag("se", e)} />

        {/* 4 Edge handles */}
        <div className="crop-handle is-n" onPointerDown={(e) => startDrag("n", e)} />
        <div className="crop-handle is-s" onPointerDown={(e) => startDrag("s", e)} />
        <div className="crop-handle is-w" onPointerDown={(e) => startDrag("w", e)} />
        <div className="crop-handle is-e" onPointerDown={(e) => startDrag("e", e)} />
      </div>

      {/* Floating action pills */}
      <div className="crop-actions" onPointerDown={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="chip-btn"
          onClick={() => commitCrop({ left: 0, top: 0, right: 1, bottom: 1 }, true)}
        >
          Đặt lại khung
        </button>
        <button
          type="button"
          className="btn-primary"
          onClick={() => setShowCropMode(false)}
        >
          Xong (Enter)
        </button>
      </div>
    </div>
  );
}

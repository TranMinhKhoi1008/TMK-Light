import { useEffect, useRef, useState } from "react";
import { Download, Star } from "lucide-react";
import { getThumbnail, subscribeThumb, thumbCache } from "../../lib/previewCache";
import { usePhotoStore } from "../../state/photoStore";
import type { PhotoEntry } from "../../types/photo";

const ITEM_WIDTH = 112;
const ITEM_GAP = 8;
const ITEM_STRIDE = ITEM_WIDTH + ITEM_GAP;
const OVERSCAN = 6;

function ThumbItem({
  photo,
  index,
  left,
  isActive,
  isSelected,
  rating,
  onClick,
}: {
  photo: PhotoEntry;
  index: number;
  left: number;
  isActive: boolean;
  isSelected: boolean;
  rating: number;
  onClick: (e: React.MouseEvent) => void;
}) {
  const [url, setUrl] = useState<string | null>(() => thumbCache.get(photo.path));
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const cached = thumbCache.get(photo.path);
    if (cached) {
      setUrl(cached);
      setFailed(false);
    } else {
      setUrl(null);
      setFailed(false);
    }

    const unsub = subscribeThumb(photo.path, (newUrl) => {
      setUrl(newUrl);
      setFailed(false);
    });

    let cancelled = false;
    if (!cached) {
      getThumbnail(photo.path, index)
        .then((u) => {
          if (!cancelled) setUrl(u);
        })
        .catch(() => {
          if (!cancelled) setFailed(true);
        });
    }

    return () => {
      cancelled = true;
      unsub();
    };
  }, [photo.path, index]);

  const cls = [
    "thumb-item",
    isSelected ? "is-selected" : "",
    isActive ? "is-active" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      className={cls}
      style={{ position: "absolute", left: `${left}px`, top: "50%", transform: "translateY(-50%)" }}
      onClick={onClick}
      title={photo.fileName}
      type="button"
    >
      {url ? (
        <img src={url} alt={photo.fileName} draggable={false} />
      ) : (
        <span className="thumb-fallback">{failed ? "Lỗi" : photo.extension.toUpperCase()}</span>
      )}
      {rating > 0 && (
        <span className="thumb-stars" title={`Đánh giá ${rating} sao`}>
          {"★".repeat(rating)}
        </span>
      )}
      {photo.isRaw && <span className="thumb-raw">RAW</span>}
      <span className="thumb-name">{photo.fileName}</span>
    </button>
  );
}

interface FilmstripProps {
  onNotify: (msg: string) => void;
  onQuickExportStar: (star: number) => void;
}

export function Filmstrip({ onNotify, onQuickExportStar }: FilmstripProps) {
  const photos = usePhotoStore((s) => s.photos);
  const activePath = usePhotoStore((s) => s.activePath);
  const selectedPaths = usePhotoStore((s) => s.selectedPaths);
  const ratings = usePhotoStore((s) => s.ratings);
  const ratingFilter = usePhotoStore((s) => s.ratingFilter);
  const setRating = usePhotoStore((s) => s.setRating);
  const setRatingFilter = usePhotoStore((s) => s.setRatingFilter);
  const selectPhoto = usePhotoStore((s) => s.selectPhoto);
  const loadingFolder = usePhotoStore((s) => s.loadingFolder);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(1200);

  const filteredPhotos =
    ratingFilter === null
      ? photos
      : photos.filter((p) => (ratings[p.path] ?? 0) === ratingFilter);

  const starCounts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const p of photos) {
    const r = ratings[p.path] ?? 0;
    if (r >= 1 && r <= 5) starCounts[r] += 1;
  }

  const activeRating = activePath ? (ratings[activePath] ?? 0) : 0;
  const rateTargets = selectedPaths.length > 0 ? selectedPaths : activePath ? [activePath] : [];

  const handleSetStar = (star: number) => {
    if (rateTargets.length === 0) return;
    setRating(rateTargets, star);
    onNotify(
      star === 0
        ? `Đã bỏ sao (${rateTargets.length} ảnh)`
        : `Đã đánh dấu ${star}★ cho ${rateTargets.length} ảnh`
    );
  };

  // Track container width for horizontal virtualization
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateWidth = () => setViewportWidth(el.clientWidth || 1200);
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Auto-scroll active photo into view when stepping with arrow keys
  const activeIndex = activePath ? filteredPhotos.findIndex((p) => p.path === activePath) : -1;
  useEffect(() => {
    const el = containerRef.current;
    if (!el || activeIndex < 0) return;
    const itemStart = activeIndex * ITEM_STRIDE;
    const itemEnd = itemStart + ITEM_WIDTH;
    const viewStart = el.scrollLeft;
    const viewEnd = viewStart + el.clientWidth;

    if (itemStart < viewStart) {
      el.scrollTo({ left: Math.max(0, itemStart - 16), behavior: "smooth" });
    } else if (itemEnd > viewEnd) {
      el.scrollTo({ left: itemEnd - el.clientWidth + 16, behavior: "smooth" });
    }
  }, [activeIndex]);

  const totalWidth = filteredPhotos.length * ITEM_STRIDE;
  const startIdx = Math.max(0, Math.floor(scrollLeft / ITEM_STRIDE) - OVERSCAN);
  const endIdx = Math.min(
    filteredPhotos.length - 1,
    Math.ceil((scrollLeft + viewportWidth) / ITEM_STRIDE) + OVERSCAN
  );

  const visibleItems: Array<{ photo: PhotoEntry; index: number }> = [];
  for (let i = startIdx; i <= endIdx; i++) {
    const photo = filteredPhotos[i];
    if (photo) visibleItems.push({ photo, index: i });
  }

  return (
    <footer className="filmstrip-shell">
      <div className="filmstrip-rating-bar">
        <div className="rating-group">
          <span className="rating-label">Đánh giá (phím 0–5):</span>
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              className={`rating-star-btn ${activeRating >= star ? "is-filled" : ""}`}
              disabled={rateTargets.length === 0}
              title={`Đánh dấu ${star}★ cho ${rateTargets.length || 1} ảnh đang chọn`}
              onClick={() => handleSetStar(activeRating === star && rateTargets.length === 1 ? 0 : star)}
            >
              <Star size={12} fill={activeRating >= star ? "currentColor" : "none"} />
            </button>
          ))}
          {activeRating > 0 && (
            <button
              type="button"
              className="rating-clear-btn"
              title="Xóa đánh giá sao (phím 0)"
              onClick={() => handleSetStar(0)}
            >
              0
            </button>
          )}
        </div>

        <div className="rating-group">
          <button
            type="button"
            className={`rating-pill ${ratingFilter === null ? "is-active" : ""}`}
            onClick={() => setRatingFilter(null)}
          >
            Tất cả ({photos.length})
          </button>
          {[5, 4, 3, 2, 1].map((star) => (
            <button
              key={`f-${star}`}
              type="button"
              className={`rating-pill ${ratingFilter === star ? "is-active" : ""}`}
              onClick={() => setRatingFilter(ratingFilter === star ? null : star)}
              title={`Lọc ảnh gắn đúng ${star}★`}
            >
              {star}★ ({starCounts[star]})
            </button>
          ))}
          {ratingFilter !== null && (
            <button
              type="button"
              className="rating-export-btn"
              disabled={starCounts[ratingFilter] === 0}
              onClick={() => onQuickExportStar(ratingFilter)}
              title={`Mở xuất nhanh toàn bộ ảnh gắn ${ratingFilter}★`}
            >
              <Download size={11} />
              <span>Xuất {ratingFilter}★ ({starCounts[ratingFilter]})</span>
            </button>
          )}
        </div>
      </div>

      <div
        ref={containerRef}
        className="filmstrip"
        onScroll={(e) => setScrollLeft(e.currentTarget.scrollLeft)}
        onWheel={(e) => {
          const el = containerRef.current;
          if (!el) return;
          // Translate standard vertical mouse-wheel scrolling into smooth horizontal Filmstrip travel
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && e.deltaY !== 0) {
            e.preventDefault();
            const step = e.deltaMode === 1 ? e.deltaY * 36 : e.deltaY;
            el.scrollLeft += step;
          }
        }}
      >
        {loadingFolder && <span className="filmstrip-empty">Đang quét thư mục...</span>}
        {!loadingFolder && photos.length === 0 && (
          <span className="filmstrip-empty">Chưa có ảnh trong Filmstrip</span>
        )}
        {!loadingFolder && photos.length > 0 && filteredPhotos.length === 0 && (
          <span className="filmstrip-empty">
            Không có ảnh nào gắn {ratingFilter}★.
          </span>
        )}
        {!loadingFolder && filteredPhotos.length > 0 && (
          <div
            className="filmstrip-track-virtual"
            style={{ width: `${totalWidth}px` }}
          >
            {visibleItems.map(({ photo, index }) => (
              <ThumbItem
                key={photo.path}
                photo={photo}
                index={index}
                left={index * ITEM_STRIDE}
                isActive={photo.path === activePath}
                isSelected={selectedPaths.includes(photo.path)}
                rating={ratings[photo.path] ?? 0}
                onClick={(e) => {
                  const mode = e.shiftKey
                    ? "range"
                    : e.ctrlKey || e.metaKey
                    ? "toggle"
                    : "single";
                  selectPhoto(photo.path, mode);
                  (e.currentTarget as HTMLElement).blur();
                }}
              />
            ))}
          </div>
        )}
      </div>
    </footer>
  );
}

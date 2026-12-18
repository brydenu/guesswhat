import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Check, Move, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useAnimatedPresence } from '../hooks/useAnimatedPresence';
import {
  computeSquareCropRect,
  DEFAULT_SQUARE_CROP,
  type SquareCropParams,
} from '../lib/validation';

interface ImageCropModalProps {
  open: boolean;
  file: File | null;
  label: string;
  initialCrop: SquareCropParams;
  onClose: () => void;
  onApply: (crop: SquareCropParams) => void;
}

const PREVIEW_CANVAS_SIZE = 320;

export default function ImageCropModal({
  open,
  file,
  label,
  initialCrop,
  onClose,
  onApply,
}: ImageCropModalProps) {
  const { mounted, state } = useAnimatedPresence(open, 160);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bitmapRef = useRef<ImageBitmap | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startOffsetX: number;
    startOffsetY: number;
  } | null>(null);

  const [crop, setCrop] = useState<SquareCropParams>(initialCrop);
  const [imgDims, setImgDims] = useState<{ width: number; height: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  // Reset crop state whenever modal opens for a file
  useEffect(() => {
    if (open) {
      setCrop(initialCrop);
    }
  }, [open, file, initialCrop]);

  // Decode file into ImageBitmap for crisp, lag-free canvas rendering
  useEffect(() => {
    if (!open || !file) return;
    let cancelled = false;

    createImageBitmap(file)
      .then((bmp) => {
        if (cancelled) {
          bmp.close();
          return;
        }
        bitmapRef.current?.close();
        bitmapRef.current = bmp;
        setImgDims({ width: bmp.width, height: bmp.height });
      })
      .catch(() => {
        if (!cancelled) setImgDims(null);
      });

    return () => {
      cancelled = true;
      bitmapRef.current?.close();
      bitmapRef.current = null;
    };
  }, [open, file]);

  // Redraw canvas whenever bitmap or crop parameters change
  useEffect(() => {
    const canvas = canvasRef.current;
    const bmp = bitmapRef.current;
    if (!canvas || !bmp || !imgDims) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetPx = PREVIEW_CANVAS_SIZE * dpr;
    if (canvas.width !== targetPx || canvas.height !== targetPx) {
      canvas.width = targetPx;
      canvas.height = targetPx;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { sx, sy, side } = computeSquareCropRect(bmp.width, bmp.height, crop);
    ctx.clearRect(0, 0, targetPx, targetPx);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, sx, sy, side, side, 0, 0, targetPx, targetPx);
  }, [crop, imgDims]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!mounted) return null;

  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!imgDims) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startOffsetX: crop.offsetX,
      startOffsetY: crop.offsetY,
    };
  };

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    const canvas = canvasRef.current;
    if (!drag || !canvas || !imgDims) return;

    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const { side, maxPanX, maxPanY } = computeSquareCropRect(imgDims.width, imgDims.height, crop);
    const dxDisplay = e.clientX - drag.startX;
    const dyDisplay = e.clientY - drag.startY;

    // Dragging photo right means shifting the crop window left (-dx)
    const dxSource = -(dxDisplay / rect.width) * side;
    const dySource = -(dyDisplay / rect.height) * side;

    const nextOffsetX =
      maxPanX > 0
        ? Math.min(1, Math.max(-1, drag.startOffsetX + dxSource / maxPanX))
        : 0;
    const nextOffsetY =
      maxPanY > 0
        ? Math.min(1, Math.max(-1, drag.startOffsetY + dySource / maxPanY))
        : 0;

    setCrop((prev) => ({
      ...prev,
      offsetX: nextOffsetX,
      offsetY: nextOffsetY,
    }));
  };

  const handlePointerUp = (e: PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current?.pointerId === e.pointerId) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      dragRef.current = null;
      setDragging(false);
    }
  };

  const adjustZoom = (nextZoom: number) => {
    const clamped = Math.round(Math.min(2.5, Math.max(1, nextZoom)) * 100) / 100;
    setCrop((prev) => ({ ...prev, zoom: clamped }));
  };

  return (
    <div
      data-state={state}
      onClick={onClose}
      className="wg-backdrop fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
    >
      <div
        role="dialog"
        aria-label={`Adjust crop for ${label || 'card photo'}`}
        data-state={state}
        onClick={(e) => e.stopPropagation()}
        className="wg-surface wg-modal w-full max-w-md overflow-hidden shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border-warm px-5 py-3.5">
          <div className="min-w-0">
            <h3 className="truncate font-display text-base font-bold text-ink">
              Adjust Crop{label ? `: ${label}` : ''}
            </h3>
            <p className="text-[11px] text-ink-muted">
              Drag to center the face and zoom in or out.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cropper"
            className="rounded-lg p-1.5 text-ink-muted hover:bg-tabletop hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Interactive Square Canvas */}
        <div className="flex flex-col items-center gap-4 p-5">
          <div className="relative aspect-square w-full max-w-[320px] overflow-hidden rounded-sm border-2 border-black bg-tabletop shadow-md">
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className={`h-full w-full touch-none select-none ${
                dragging ? 'cursor-grabbing' : 'cursor-grab'
              }`}
            />

            {/* Subtle Rule-of-Thirds Overlay */}
            <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3 opacity-35">
              <div className="border-b border-r border-white/80" />
              <div className="border-b border-r border-white/80" />
              <div className="border-b border-white/80" />
              <div className="border-b border-r border-white/80" />
              <div className="border-b border-r border-white/80" />
              <div className="border-b border-white/80" />
              <div className="border-r border-white/80" />
              <div className="border-r border-white/80" />
              <div />
            </div>

            <div className="pointer-events-none absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-sm bg-black/70 px-2 py-0.5 text-[10px] font-bold text-white">
              <Move className="h-3 w-3" />
              Drag to reposition
            </div>
          </div>

          {/* Zoom Slider */}
          <div className="flex w-full max-w-[320px] items-center gap-2.5">
            <button
              type="button"
              onClick={() => adjustZoom(crop.zoom - 0.15)}
              disabled={crop.zoom <= 1}
              aria-label="Zoom out"
              className="rounded-lg border border-border-warm bg-tabletop p-1.5 text-ink-muted hover:text-ink disabled:opacity-40"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <input
              type="range"
              min={1}
              max={2.5}
              step={0.05}
              value={crop.zoom}
              onChange={(e) => adjustZoom(Number(e.target.value))}
              aria-label="Zoom level"
              className="flex-1 accent-cobalt"
            />
            <button
              type="button"
              onClick={() => adjustZoom(crop.zoom + 0.15)}
              disabled={crop.zoom >= 2.5}
              aria-label="Zoom in"
              className="rounded-lg border border-border-warm bg-tabletop p-1.5 text-ink-muted hover:text-ink disabled:opacity-40"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <span className="w-10 text-right font-mono text-xs font-bold text-ink">
              {crop.zoom.toFixed(1)}×
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-border-warm bg-tabletop px-5 py-3">
          <button
            type="button"
            onClick={() => setCrop(DEFAULT_SQUARE_CROP)}
            className="inline-flex items-center gap-1 rounded-lg border border-border-warm bg-card-paper px-3 py-1.5 text-xs font-bold text-ink-muted hover:text-ink"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-border-warm bg-card-paper px-3.5 py-1.5 text-xs font-bold text-ink hover:bg-tabletop-deep"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onApply(crop)}
              className="wg-btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-bold"
            >
              <Check className="h-3.5 w-3.5" />
              Apply Crop
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
